import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SettingsDraft, SETTINGS_SECTIONS} from '../scripts/settings-model.mjs';

function fixture(gm=true){
 const registry=new Map([
 ['enabled',{type:Boolean,scope:'world',default:true}],
 ['blockTimeout',{type:Number,scope:'world',default:15,range:{min:1,max:300,step:1}}],
 ['debugLogging',{type:Boolean,scope:'client',default:false}],
 ['defaultPreset',{type:String,scope:'world',default:'auto',choices:{auto:'Auto',custom:'Custom'}}],
 ['shieldTemplates',{type:Array,scope:'world',default:[]}],
 ['blacklist',{type:Array,scope:'world',default:[]}],
 ['blacklistDisplay',{type:Object,scope:'world',default:{}}]
 ]);
 const values=Object.fromEntries([...registry].map(([k,v])=>[k,structuredClone(v.default)]));
 const writes=[];const adapter={isGM:()=>gm,get:k=>values[k],set:async(k,v)=>{writes.push(k);values[k]=structuredClone(v)}};
 return {registry,values,writes,adapter,draft:new SettingsDraft(registry,adapter),demote:()=>gm=false};
}
test('draft is isolated; reverting changes restores the clean state',()=>{
 const f=fixture();f.draft.set('enabled',false);assert.equal(f.values.enabled,true);assert.equal(f.draft.changes.length,1);
 f.draft.set('enabled',true);assert.equal(f.draft.changes.length,0);
 f.draft.set('blacklist',['Magic Missile']);assert.deepEqual(f.values.blacklist,[]);
});
test('section reset cannot erase templates or blacklist, or reset another section',()=>{
 const f=fixture();f.draft.set('shieldTemplates',[{id:'one'}]);f.draft.set('blacklist',['Magic Missile']);f.draft.set('enabled',false);f.draft.set('blockTimeout',27);
 f.draft.reset('main');assert.equal(f.draft.values.enabled,true);assert.equal(f.draft.values.blockTimeout,27);
 f.draft.reset('shields');f.draft.reset('blacklist');assert.equal(f.draft.values.shieldTemplates.length,1);assert.equal(f.draft.values.blacklist.length,1);
});
test('players only see and write client settings; permissions are rechecked on save',async()=>{
 const f=fixture(false);assert.deepEqual(Object.keys(f.draft.values),['debugLogging']);assert.throws(()=>f.draft.set('enabled',false));
 f.draft.set('debugLogging',true);await f.draft.save();assert.deepEqual(f.writes,['debugLogging']);
 const g=fixture();g.draft.set('enabled',false);g.demote();await assert.rejects(g.draft.save());assert.equal(g.writes.length,0);
});
test('save validates all changes before writing, including empty and out-of-range numbers',async()=>{
 for(const value of ['',0,301,1.5,NaN]) {const f=fixture();f.draft.set('enabled',false);f.draft.set('blockTimeout',value);await assert.rejects(f.draft.save());assert.equal(f.writes.length,0);}
 const f=fixture();f.draft.set('blockTimeout',25);await f.draft.save();assert.deepEqual(f.writes,['blockTimeout']);assert.equal(f.draft.changes.length,0);
});
test('save preserves other GM edits and rejects conflicts',async()=>{
 const f=fixture();f.draft.set('enabled',false);f.values.blockTimeout=40;await f.draft.save();assert.equal(f.values.blockTimeout,40);
 const g=fixture();g.draft.set('blockTimeout',25);g.values.blockTimeout=30;await assert.rejects(g.draft.save(),/Conflict/);assert.equal(g.writes.length,0);
});
test('failed save retains unsaved values and can retry without rewriting successful keys',async()=>{
 const f=fixture();const set=f.adapter.set;f.adapter.set=async(k,v)=>{if(k==='blockTimeout')throw Error('offline');return set(k,v)};
 f.draft.set('enabled',false);f.draft.set('blockTimeout',20);await assert.rejects(f.draft.save(),/offline/);
 assert.deepEqual(f.draft.changes,['blockTimeout']);f.adapter.set=set;await f.draft.save();assert.deepEqual(f.writes,['enabled','blockTimeout']);
});
test('new custom template is accepted as default profile in the same save',async()=>{
 const f=fixture();f.draft.set('shieldTemplates',[{id:'one',name:'One'}]);f.draft.set('defaultPreset','template:one');await f.draft.save();assert.equal(f.values.defaultPreset,'template:one');
 f.draft.set('defaultPreset','template:missing');await assert.rejects(f.draft.save());
});
test('all sections have distinct keys and exclude collections from reset',()=>{
 assert.equal(SETTINGS_SECTIONS.length,8);const keys=SETTINGS_SECTIONS.flatMap(s=>s.groups.flatMap(g=>g.keys));assert.equal(keys.length,new Set(keys).size);
 for(const k of ['blacklist','blacklistDisplay','shieldTemplates'])assert.ok(!keys.includes(k));
});
test('default profile cannot select a template removed by another GM',async()=>{
 const f=fixture();f.values.shieldTemplates=[{id:'one',name:'One'}];
 const draft=new SettingsDraft(f.registry,f.adapter);draft.set('defaultPreset','template:one');
 f.values.shieldTemplates=[];await assert.rejects(draft.save());assert.equal(f.writes.length,0);
});
test('deleting a template cannot invalidate another GM default-profile change',async()=>{
 const f=fixture();f.values.shieldTemplates=[{id:'one',name:'One'}];
 const draft=new SettingsDraft(f.registry,f.adapter);draft.set('shieldTemplates',[]);f.values.defaultPreset='template:one';
 await assert.rejects(draft.save(),/Conflict/);assert.equal(f.writes.length,0);
});

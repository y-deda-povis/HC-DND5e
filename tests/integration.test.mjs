import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const id = 'hc-dnd5e';
const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('scripts/shield-mechanic.mjs', root), 'utf8');

test('magical-only spell blocking is enforced in native, Midi and manual paths', async () => {
  for(const magical of [false,true]) for(const kind of ['msak','rsak','spell','mwak']) for(const path of ['native','midi','manual']) {
    const f=fixture(); f.settings.set('requireMagicalShield',true);
    f.shield.system.properties=new Set(magical?['mgc']:[]);
    await f.shield.setFlag(id,'config',{blockSpellAttacks:true});
    const allowed=magical || kind==='mwak';
    const context={activity:{actionType:kind==='spell'?'save':kind,item:{type:kind==='mwak'?'weapon':'spell'}}};
    if(path==='native') await f.actor.applyDamage(12,context);
    if(path==='midi') { const d=f.packet(); await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,...context}); await f.apply(d); }
    if(path==='manual') { f.response({damage:12,kind}); await f.game.pf2eShieldAction.requestBlock(f.actor,f.shield); }
    const label=JSON.stringify({magical,kind,path});
    assert.equal(f.hp(),allowed?23:path==='manual'?30:18,label);
    assert.equal(f.shieldHP(),allowed?13:20,label);
  }
});

test('magic defaults respect saved choices and evaluate current mgc properties', async () => {
  const f=fixture(); const data=()=>f.game.pf2eShieldAction.getShieldData(f.shield);
  assert.equal(f.settings.get('requireMagicalShield'),false); assert.equal(f.settings.get('defaultMagicalSpellBlock'),true);
  f.settings.set('requireMagicalShield',true); f.settings.set('defaultBlockSpellAttacks',false);
  f.shield.name='Magical legendary shield'; f.shield.system.rarity='legendary';
  assert.equal(data().blockSpellAttacks,false); assert.equal(data().spellBlockLocked,true);
  f.shield.system.properties=['mgc']; assert.equal(data().blockSpellAttacks,true);
  f.settings.set('defaultMagicalSpellBlock',false); assert.equal(data().blockSpellAttacks,false);
  await f.shield.setFlag(id,'config',{blockSpellAttacks:true}); assert.equal(data().blockSpellAttacks,true);
  f.shield.system.properties=new Set(); assert.equal(data().blockSpellAttacks,false);
  f.shield.system.properties=new Set(['mgc']); assert.equal(data().blockSpellAttacks,true);
  await f.shield.setFlag(id,'config',{blockSpellAttacks:false});
  f.settings.set('defaultMagicalSpellBlock',true); assert.equal(data().blockSpellAttacks,false);
  f.settings.set('requireMagicalShield',false); await f.shield.setFlag(id,'config',{});
  assert.equal(data().blockSpellAttacks,false); // Обычный default снова действует.
});

test('nonmagical shield control is disabled without persisting a forced false preference', async () => {
  const f=fixture(); f.settings.set('requireMagicalShield',true);
  const config={preset:'steel',enabled:true,hardness:5,maxHP:20,brokenThreshold:10,acBonus:2,blockRanged:true,meleeOnly:false,blockSpellAttacks:false};
  f.response(config); await f.game.pf2eShieldAction.configureShield(f.shield);
  const {document}=parseHTML(f.prompts[0].content);
  const checkbox=document.querySelector('[name="blockSpellAttacks"]');
  assert.equal(checkbox.hasAttribute('disabled'),true); assert.equal(checkbox.hasAttribute('checked'),false);
  assert.equal(f.shield.getFlag(id,'config').blockSpellAttacks,undefined);
  f.shield.system.properties=new Set(['mgc']); assert.equal(f.game.pf2eShieldAction.getShieldData(f.shield).blockSpellAttacks,true);
  f.shield.system.properties=new Set(); await f.shield.setFlag(id,'config',{...config,blockSpellAttacks:true});
  await f.game.pf2eShieldAction.configureShield(f.shield);
  assert.equal(f.shield.getFlag(id,'config').blockSpellAttacks,true);
  assert.equal(f.game.pf2eShieldAction.getShieldData(f.shield).blockSpellAttacks,false);
});

test('templates cannot bypass magic requirement and removing magic during a prompt cancels block', async () => {
  const f=fixture(); f.settings.set('requireMagicalShield',true);
  f.settings.set('shieldTemplates',[{id:'magic',name:'Magic',hardness:5,maxHP:20,brokenThreshold:10,acBonus:2,blockSpellAttacks:true}]);
  await f.shield.setFlag(id,'config',{preset:'template:magic'});
  assert.equal(f.game.pf2eShieldAction.getShieldData(f.shield).blockSpellAttacks,false);
  f.shield.system.properties=new Set(['mgc']);
  let answer; f.response(()=>new Promise(resolve=>{answer=resolve;}));
  const d=f.packet(); const pending=f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,activity:{actionType:'save',item:{type:'spell'}}});
  await new Promise(resolve=>setImmediate(resolve));
  f.shield.system.properties.delete('mgc'); answer('block'); await pending; await f.apply(d);
  assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20); assert.equal(d.damageDetail.length,1);
  const g=fixture(); g.settings.set('requireMagicalShield',true);
  const packet=g.packet(); packet.calcDamageOptions.midi.itemType='spell';
  await g.apply(packet); assert.equal(g.prompts.length,0); assert.equal(g.hp(),18);
});

test('fully absorbed blocks create one card and consume reaction even with no-op update optimization', async () => {
  for(const path of ['native','midi','fallback']) for(const amount of [4,5]) {
    const f=fixture({combat:true}); f.actor.noopOptimization=true;
    f.settings.set('createChatCards',true); const cards=[]; f.context.ChatMessage.create=async data=>cards.push(data);
    if(path==='native') await f.actor.applyDamage(amount);
    else { const d=f.packet(amount); if(path==='midi') await f.prepare(d); await f.apply(d); if(path==='midi') await f.apply(d); }
    assert.equal(cards.length,1,path); assert.equal(f.hp(),30); assert.equal(f.shieldHP(),20);
    assert.equal(f.actor.usedMidiReaction,true); assert.match(cards[0].content,/<strong>0<\/strong>/);
  }
  const f=fixture(); f.actor.rejectUpdate=true; f.settings.set('createChatCards',true);
  let cards=0; f.context.ChatMessage.create=async()=>cards++;
  const d=f.packet(4); await f.prepare(d); await f.apply(d); assert.equal(cards,0);
});

test('blacklist matches IDs, UUID provenance and exact bracketed original names before prompting', async () => {
  const item={id:'1234567890ABCDEF',uuid:'Actor.a.Item.1234567890ABCDEF',name:'Волшебная стрела [Magic Missile]',_stats:{compendiumSource:'Compendium.spells.Item.magicMissile1234'}};
  for(const entry of [item.id,item.uuid,item._stats.compendiumSource,'[Magic Missile]','magic missile']) {
    for(const path of ['native','midi']) {
      const f=fixture(); f.settings.set('blacklist',[entry]);
      const context={item,activity:{item,actionType:'damage'}};
      if(path==='native') await f.actor.applyDamage(12,context);
      else { const d=f.packet(); await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,...context}); await f.apply(d); }
      assert.equal(f.prompts.length,0,entry); assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20);
    }
  }
  const f=fixture(); f.settings.set('blacklist',['Magic']);
  await f.actor.applyDamage(12,{item}); assert.equal(f.prompts.length,1);
});

test('blacklist source snapshot is usable by deferred cards and manual block enforces supplied source', async () => {
  const f=fixture(); const d=f.packet(); const item={name:'Волшебная стрела [Magic Missile]',type:'spell'};
  f.settings.set('promptMode','manual');
  await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,item});
  f.settings.set('promptMode','ask'); f.settings.set('blacklist',['[Magic Missile]']);
  await f.apply(JSON.parse(JSON.stringify(d))); assert.equal(f.prompts.length,0);
  f.response({damage:12,kind:'spell',source:'Magic Missile'});
  await f.game.pf2eShieldAction.requestBlock(f.actor,f.shield); assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20);
});

test('blacklist drop retains original names and provenance and rejects non-GM mutations', async () => {
  const f=fixture(); f.context.CONFIG.Item={documentClass:{fromDropData:async()=>({name:'Волшебная стрела [Magic Missile]',_stats:{compendiumSource:'Compendium.spells.Item.abc'},uuid:'Actor.a.Item.copy'})}};
  const entries=[]; f.context.addDrop=entry=>entries.push(entry);
  f.context.dropEvent={preventDefault(){},dataTransfer:{getData:()=>JSON.stringify({type:'Item',uuid:'Actor.a.Item.copy'})}};
  await vm.runInContext('dropBlacklistItem(dropEvent,addDrop)',f.context);
  assert.equal(entries[0].value,'Compendium.spells.Item.abc'); assert.equal(entries[0].name,'Волшебная стрела [Magic Missile]');
  f.game.user.isGM=false;
  await vm.runInContext('dropBlacklistItem(dropEvent,addDrop)',f.context); assert.equal(entries.length,1);
});

test('block prompt includes escaped attack name and timeout declines late replies', async () => {
  const f=fixture(); f.game.i18n.format=(_key,data)=>JSON.stringify(data);
  let expired,answer,delay,cleared=false;
  f.context.setTimeout=(fn,ms)=>{expired=fn;delay=ms;return 9;}; f.context.clearTimeout=id=>{cleared=id===9;};
  f.response(()=>new Promise(resolve=>{answer=resolve;}));
  const pending=f.actor.applyDamage(12,{item:{name:'Claw <script>'}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(f.prompts[0].content,/Claw &lt;script&gt;/); assert.match(f.prompts[0].content,/data-shield-seconds/);
  assert.equal(delay,15000); expired(); await pending;
  assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20); assert.equal(cleared,true);
  answer('block'); await new Promise(resolve=>setImmediate(resolve)); assert.equal(f.shieldHP(),20);
});

test('rendered countdown closes at deadline and removes interval on user close', async () => {
  const f=fixture(); let now=1000,tick,cleared=0,closed=0,onClose;
  f.context.Date={now:()=>now}; f.context.setInterval=fn=>{tick=fn;return 1;}; f.context.clearInterval=()=>cleared++;
  const counter={textContent:''},button={disabled:false};
  f.context.timerApp={element:{querySelector:s=>s==='[data-shield-seconds]'?counter:{dataset:{shieldDeadline:'16000'}},querySelectorAll:()=>[button]},
    close:()=>{closed++;onClose?.();},addEventListener:(_name,fn)=>{onClose=fn;}};
  vm.runInContext('startBlockTimer(timerApp)',f.context); assert.equal(counter.textContent,'15');
  now=11000; tick(); assert.equal(counter.textContent,'5');
  now=16000; tick(); assert.equal(counter.textContent,'0'); assert.equal(button.disabled,true); assert.equal(closed,1); assert.ok(cleared);
});

test('remote prompts honor the configured deadline without spending shield resources', async () => {
  const f=fixture(); f.game.users.unshift({id:'player',active:true,isGM:false}); f.settings.set('blockTimeout',30);
  let expire,delay; f.context.setTimeout=(fn,ms)=>{expire=fn;delay=ms;return 1;}; f.context.clearTimeout=()=>{};
  f.response(()=>new Promise(()=>{})); const d=f.packet(); const pending=f.prepare(d);
  await new Promise(resolve=>setImmediate(resolve)); assert.equal(delay,30000);
  assert.equal(typeof f.prompts[0].render,'undefined'); assert.doesNotThrow(()=>JSON.stringify(f.prompts[0]));
  expire(); await pending; await f.apply(d);
  assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20); assert.equal(d.damageDetail.length,1);
});

function blacklistMenuFixture(f) {
  let menu;
  f.context.foundry.applications.api.DialogV2=class { constructor(config){this.config=config;this.events=new Map();} addEventListener(name,fn){this.events.set(name,fn);} };
  f.game.settings.registerMenu=(_id,_key,value)=>{menu=value;};
  f.game.settings.set=async(_id,key,value)=>f.settings.set(key,value);
  vm.runInContext('registerBlacklistMenu()',f.context); assert.equal(menu.restricted,true);
  const app=new menu.type();
  const {document,window}=parseHTML(`<main>${app.config.content}</main>`); app.element=document.querySelector('main');
  app.events.get('render')();
  return {app,document,window};
}

test('blacklist table edits stay in draft until save and guard GM-only writes', async () => {
  const f=fixture(); const {app,window}=blacklistMenuFixture(f);
  app.addEntry({value:'[Magic Missile]',kind:'name',name:'[Magic Missile]',img:''});
  app.addEntry({value:'Item.abc',kind:'uuid',name:'Щит [Shield]',img:''});
  app.addEntry({value:'Item.abc',kind:'uuid',name:'Щит [Shield]',img:''});
  assert.equal(app.draft.length,2); assert.equal(f.settings.get('blacklist').length,0);
  assert.match(app.element.textContent,/Щит \[Shield\]/);
  const search=app.element.querySelector('[name="blacklistSearch"]'); search.value='missile'; search.dispatchEvent(new window.Event('input'));
  assert.equal(app.element.querySelectorAll('[data-blacklist-remove]').length,1);
  await app.config.buttons[0].callback();
  assert.deepEqual(Array.from(f.settings.get('blacklist')),['[Magic Missile]','Item.abc']);
  const button=app.element.querySelector('[data-blacklist-remove]'); button.click();
  assert.equal(app.draft.length,1); assert.equal(f.settings.get('blacklist').length,2);
  f.game.user.isGM=false;
  await app.config.buttons[0].callback();
  assert.equal(f.settings.get('blacklist').length,2);
});

test('name-only blacklist rows never resolve documents and legacy UUID rows keep their rules', async () => {
  const f=fixture(); let lookups=0;
  f.settings.set('blacklist',['Magic Missile','Item.abc','Item.missing']);
  f.context.fromUuid=async uuid=>{lookups++;return uuid==='Item.abc'?{documentName:'Item',name:'Щит',img:'shield.webp',flags:{babele:{originalName:'Shield'}}}:null;};
  const {app}=blacklistMenuFixture(f); await Promise.all(app.pending);
  assert.equal(lookups,2); assert.equal(app.draft[0].kind,'name'); assert.equal(app.draft[0].img,'');
  assert.equal(app.draft[1].name,'Щит [Shield]'); assert.equal(app.draft[2].value,'Item.missing');
  assert.match(app.element.innerHTML,/fa-font/); assert.match(app.element.textContent,/Щит \[Shield\]/);
  await app.saveDraft();
  assert.deepEqual(Array.from(f.settings.get('blacklist')),['Magic Missile','Item.abc','Item.missing']);
  assert.equal(f.settings.get('blacklistDisplay')['Item.abc'].name,'Щит [Shield]');
});

test('blacklist editor adds by Enter, escapes names, filters originals and keeps cancel isolated', async () => {
  const f=fixture(); const {app,window}=blacklistMenuFixture(f);
  const input=app.element.querySelector('[name="blacklistValue"]');
  input.value=' <script> [Magic Missile] ';
  const event=new window.Event('keydown',{bubbles:true}); event.key='Enter'; input.dispatchEvent(event);
  assert.equal(app.draft.length,1); assert.equal(app.element.querySelectorAll('script').length,0);
  assert.equal(input.value,''); assert.equal(f.settings.get('blacklist').length,0);
  const search=app.element.querySelector('[name="blacklistSearch"]'); search.value='no match'; search.dispatchEvent(new window.Event('input'));
  assert.equal(app.element.querySelectorAll('[data-blacklist-remove]').length,0);
  search.value='magic missile'; search.dispatchEvent(new window.Event('input'));
  assert.equal(app.element.querySelectorAll('[data-blacklist-remove]').length,1);
  const {app:reopened}=blacklistMenuFixture(f); assert.equal(reopened.draft.length,0);
});

test('saving the blacklist waits for pending drops and retains the full item label on reopen', async () => {
  const f=fixture(); let resolveDrop;
  f.context.CONFIG.Item={documentClass:{fromDropData:()=>new Promise(resolve=>{resolveDrop=resolve;})}};
  const {app,window}=blacklistMenuFixture(f);
  const event=new window.Event('drop',{bubbles:true,cancelable:true});
  event.dataTransfer={getData:()=>JSON.stringify({type:'Item',uuid:'Item.local'})};
  app.element.querySelector('.blacklist-drop').dispatchEvent(event);
  const saving=app.saveDraft(); assert.equal(f.settings.get('blacklist').length,0);
  resolveDrop({documentName:'Item',uuid:'Item.local',name:'Волшебная стрела [Magic Missile]',img:'spell.webp',_stats:{compendiumSource:'Compendium.spells.Item.magic'}});
  await saving;
  assert.deepEqual(Array.from(f.settings.get('blacklist')),['Compendium.spells.Item.magic']);
  const {app:reopened}=blacklistMenuFixture(f);
  assert.equal(reopened.draft[0].name,'Волшебная стрела [Magic Missile]');
  assert.equal(reopened.draft[0].img,'spell.webp');
});

test('custom default profiles refresh choices and template bash values are snapshotted', async () => {
  const f=fixture();
  const template={id:'custom',name:'Custom',hardness:7,maxHP:30,brokenThreshold:15,acBonus:2,bashAttackBonus:3,bashDamage:'2d6',bashDamageType:'fire',bashProficient:false};
  f.settings.set('shieldTemplates',[template]);
  f.game.settings.settings.get(`${id}.shieldTemplates`).onChange();
  assert.equal(f.game.settings.settings.get(`${id}.defaultPreset`).choices['template:custom'],'Custom');
  f.settings.set('defaultPreset','template:custom'); f.shield.name='Unrecognized';
  assert.equal(f.game.pf2eShieldAction.getShieldData(f.shield).bashDamage,'2d6');
  f.context.templateInput=template;
  const validated=vm.runInContext('validateShieldTemplate(templateInput)',f.context);
  assert.equal(validated.bashAttackBonus,3); assert.equal(validated.bashProficient,false);
  f.shield.name='Steel Shield'; f.response({preset:'template:custom',enabled:true});
  await f.game.pf2eShieldAction.configureShield(f.shield);
  f.settings.set('shieldTemplates',[]); const data=f.game.pf2eShieldAction.getShieldData(f.shield);
  assert.equal(data.bashDamage,'2d6'); assert.equal(data.bashDamageType,'fire'); assert.equal(data.bashProficient,false);
});

test('Burning Hands save damage is not blocked when spell blocking is disabled', async () => {
  const f=fixture(); await f.shield.setFlag(id,'config',{blockSpellAttacks:false});
  const item={name:'Burning Hands',type:'spell'};
  const workflow={item,activity:{actionType:'save',item}};
  const d=f.packet();
  await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,workflow,item});
  assert.equal(f.prompts.length,0,'Spell save damage incorrectly offers Shield Block');
  await f.apply(d);
  assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20);
});

test('all attack restriction combinations agree across native and Midi damage paths', async () => {
  for (const blockRanged of [true,false]) for (const blockSpellAttacks of [true,false]) for (const meleeOnly of [false,true]) {
    for (const kind of ['mwak','rwak','msak','rsak','spell','other','unknown']) {
      const allowed = kind==='unknown' ? blockRanged && blockSpellAttacks && !meleeOnly
        : (!meleeOnly || ['mwak','msak'].includes(kind)) && (blockRanged || !['rwak','rsak'].includes(kind))
          && (blockSpellAttacks || !['msak','rsak','spell'].includes(kind));
      for (const path of ['native','midi','automatic']) {
        const f=fixture(); await f.shield.setFlag(id,'config',{blockRanged,blockSpellAttacks,meleeOnly});
        const context = kind==='unknown' ? {} : kind==='spell' ? {activity:{actionType:'save',item:{type:'spell'}}}
          : {activity:{actionType:kind==='other'?'save':kind}};
        if(path==='native') await f.actor.applyDamage(12,context);
        else {
          if(path==='automatic') f.settings.set('promptMode','automatic');
          const d=f.packet();
          await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,...context});
          await f.apply(d);
        }
        const label=JSON.stringify({path,kind,blockRanged,blockSpellAttacks,meleeOnly});
        assert.equal(f.hp(),allowed?23:18,label); assert.equal(f.shieldHP(),allowed?13:20,label);
        assert.equal(f.prompts.length,allowed && path!=='automatic'?1:0,label);
      }
    }
  }
});

test('attack classification handles dnd5e activities, thrown attacks and originating cards', async () => {
  const f=fixture(); await f.shield.setFlag(id,'config',{blockRanged:false});
  const activity={attack:{type:{value:'melee',classification:'weapon'}}};
  const d=f.packet(); const workflow={activity,attackMode:'thrown'};
  await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,workflow});
  assert.equal(d.calcDamageOptions.midi[id].attackKind,'rwak');
  await f.apply(d); assert.equal(f.hp(),18); assert.equal(f.prompts.length,0);
  await f.actor.applyDamage(12,{originatingMessage:{getAssociatedActivity:()=>activity,rolls:[{options:{attackMode:'thrown-offhand'}}]}});
  assert.equal(f.prompts.length,0);
  const g=fixture(); await g.shield.setFlag(id,'config',{blockSpellAttacks:false});
  await g.actor.applyDamage(12,{activity:{attack:{type:{value:'melee',classification:'spell'}}}});
  assert.equal(g.prompts.length,0);
  await g.actor.applyDamage(12,{activity:{getActionType: mode=>mode==='ranged'?'rwak':'mwak'},attackMode:'ranged'});
  assert.equal(g.prompts.length,1);
});

test('restricted attacks bypass deferred Midi display and saved card decisions stay rejected', async () => {
  const f=fixture(); await f.shield.setFlag(id,'config',{meleeOnly:true});
  const w=new f.context.MidiQOL.Workflow(); w.activity={actionType:'rsak'};
  await w.displayDamageRolls(); assert.equal(f.events.includes('publish-damage'),true);
  const d=f.packet(); await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,workflow:w});
  assert.equal(d.calcDamageOptions.midi[id].midiHandled,true);
  await f.apply(JSON.parse(JSON.stringify(d))); assert.equal(f.prompts.length,0);
  assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20);
});

test('world defaults fill legacy data; saved shield and template restrictions remain independent', async () => {
  const f=fixture(); const data=()=>f.game.pf2eShieldAction.getShieldData(f.shield);
  assert.equal(data().blockRanged,true); assert.equal(data().blockSpellAttacks,true); assert.equal(data().meleeOnly,false);
  f.settings.set('defaultBlockRanged',false); f.settings.set('defaultMeleeOnly',true);
  assert.equal(data().blockRanged,false); assert.equal(data().meleeOnly,true);
  f.settings.set('shieldTemplates',[{id:'test',name:'Test',hardness:5,maxHP:20,brokenThreshold:10,acBonus:2,blockRanged:true,blockSpellAttacks:false,meleeOnly:false}]);
  f.response({preset:'template:test',enabled:true});
  await f.game.pf2eShieldAction.configureShield(f.shield);
  assert.equal(data().blockRanged,true); assert.equal(data().blockSpellAttacks,false); assert.equal(data().meleeOnly,false);
  f.settings.set('shieldTemplates',[]); f.settings.set('defaultBlockSpellAttacks',true);
  assert.equal(data().blockRanged,true); assert.equal(data().blockSpellAttacks,false); assert.equal(data().meleeOnly,false);
});

test('configuration and template forms render, autofill and save restriction checkboxes', async () => {
  const f=fixture(); f.settings.set('defaultBlockRanged',false);
  f.settings.set('shieldTemplates',[{id:'test',name:'Test',hardness:5,maxHP:20,brokenThreshold:10,acBonus:2,blockRanged:true,blockSpellAttacks:false,meleeOnly:true}]);
  f.response(config=> {
    for(const key of ['blockRanged','blockSpellAttacks','meleeOnly']) assert.ok(config.content.includes(`name="${key}"`));
    const elements=Object.fromEntries(['hardness','maxHP','brokenThreshold','acBonus','blockRanged','blockSpellAttacks','meleeOnly'].map(key=>[key,{}]));
    const form={elements,dataset:{}}; let change;
    const select={value:'template:test',form,addEventListener:(_name,fn)=>{change=fn;}};
    config.render(null,{element:{querySelector:()=>select}}); change();
    assert.equal(elements.blockRanged.checked,true); assert.equal(elements.blockSpellAttacks.checked,false); assert.equal(elements.meleeOnly.checked,true);
    Object.assign(elements,{preset:{value:'template:test'},enabled:{checked:true},bashAttackBonus:{value:0},bashDamage:{value:'1d4'},bashDamageType:{value:'bludgeoning'},bashProficient:{checked:true},syncAC:{checked:false}});
    elements.meleeOnly.checked=false;
    return config.buttons[0].callback(null,{form});
  });
  await f.game.pf2eShieldAction.configureShield(f.shield);
  const data=f.game.pf2eShieldAction.getShieldData(f.shield);
  assert.equal(data.blockRanged,true); assert.equal(data.blockSpellAttacks,false); assert.equal(data.meleeOnly,false);
  f.game.settings.set=async(_id,key,value)=>f.settings.set(key,value);
  f.response(config=>config.buttons[0].callback(null,{form:{elements:{name:{value:'Custom'},hardness:{value:5},maxHP:{value:20},brokenThreshold:{value:10},acBonus:{value:2},blockRanged:{checked:false},blockSpellAttacks:{checked:true},meleeOnly:{checked:true}}}}));
  await vm.runInContext('editShieldTemplate()',f.context);
  const template=f.settings.get('shieldTemplates').at(-1);
  assert.equal(template.blockRanged,false); assert.equal(template.blockSpellAttacks,true); assert.equal(template.meleeOnly,true);
});

test('manual blocks require an eligible declared attack when restrictions are enabled', async () => {
  for(const kind of ['rwak','unknown','msak','spell','mwak']) {
    const f=fixture(); await f.shield.setFlag(id,'config',{meleeOnly:true,blockSpellAttacks:false});
    f.response({damage:12,kind}); await f.game.pf2eShieldAction.requestBlock(f.actor,f.shield);
    assert.equal(f.hp(),kind==='mwak'?23:30); assert.equal(f.shieldHP(),kind==='mwak'?13:20);
  }
});

test('spell source is retained through native, legacy and deferred Midi cards', async () => {
  for(const path of ['native','card','midi','legacy']) {
    const f=fixture(); await f.shield.setFlag(id,'config',{blockSpellAttacks:false});
    const item={type:'spell'};
    if(path==='native') await f.actor.applyDamage(12,{activity:{actionType:'damage',item}});
    else if(path==='card') await f.actor.applyDamage(12,{originatingMessage:{getAssociatedActivity:()=>({actionType:'save'}),getAssociatedItem:()=>item}});
    else {
      const d=f.packet(); d.calcDamageOptions.midi.itemType='spell';
      if(path==='legacy') d.calcDamageOptions.midi[id]={attackKind:'other'};
      await f.apply(JSON.parse(JSON.stringify(d)));
    }
    assert.equal(f.prompts.length,0,path); assert.equal(f.hp(),18,path); assert.equal(f.shieldHP(),20,path);
  }
  const f=fixture(); const d=f.packet();
  await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,workflow:{item:{type:'spell'},activity:{actionType:'save'}}});
  assert.equal(d.calcDamageOptions.midi[id].attackKind,'spell');
  await f.apply(JSON.parse(JSON.stringify(d)));
  assert.equal(f.prompts.length,1); assert.equal(f.hp(),23); assert.equal(f.shieldHP(),13);
});

test('template target collections do not change spell restrictions or delay rejected damage cards', async () => {
  for(const documents of [false,true]) {
    const f=fixture(); await f.shield.setFlag(id,'config',{blockSpellAttacks:false});
    const w=new f.context.MidiQOL.Workflow();
    w.item={type:'spell'}; w.activity={actionType:'save',item:w.item,target:{template:{type:'cone'}}};
    w.targets=documents?{documents:[{actor:f.actor}]}:new Set([{actor:f.actor}]);
    await w.displayDamageRolls(); assert.equal(f.events.includes('publish-damage'),true);
    const d=f.packet(); await f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,workflow:w});
    await f.apply(d); assert.equal(f.prompts.length,0); assert.equal(f.hp(),18);
  }
});

function fixture({ midi = true, lib = true, combat = false } = {}) {
  const hooks = new Map(), settings = new Map(), prompts = [], registrations = [], events = [];
  const call = (name, ...args) => {
    for (const fn of hooks.get(name) ?? []) if (fn(...args) === false) return false;
    return true;
  };
  const callAsync = async (name, ...args) => { for (const fn of hooks.get(name) ?? []) await fn(...args); };
  const get = (obj, path) => path.split('.').reduce((v, key) => v?.[key], obj);
  const set = (obj, path, value) => {
    const parts = path.split('.');
    const last = parts.pop();
    parts.reduce((v, key) => v[key] ??= {}, obj)[last] = value;
  };
  class Document {
    flags = {};
    getFlag(ns, key) { return get(this.flags[ns], key); }
    async setFlag(ns, key, value) { this.flags[ns] ??= {}; set(this.flags[ns], key, value); return this; }
  }
  class Actor extends Document {
    id = 'a'; uuid = 'Actor.a'; name = 'Guard'; type = 'npc'; isOwner = true; effects = [];
    system = { attributes: { hp: { value: 30, temp: 0, tempmax: 0, damage: 0 } }, _source: { attributes: { hp: { tempmax: 0 } } } };
    testUserPermission() { return true; }
    calculateDamage(damages) {
      if (!Array.isArray(damages)) damages = [{value: damages}];
      return { amount: damages.reduce((sum, d) => sum + d.value, 0), temp: 0, tempMax: 0 };
    }
    async update(updates, options = {}) {
      if (this.rejectUpdate) return undefined;
      if (this.noopOptimization && Object.entries(updates).every(([key,value]) => get(this,key) === value)) return undefined;
      events.push('update');
      this.lastOptions = options;
      for (const [key, value] of Object.entries(updates)) set(this, key, value);
      this.system.attributes.hp.damage = 30 - this.system.attributes.hp.value;
      return this;
    }
    async applyDamage(damages, options = {}) {
      const {amount, temp, tempMax} = this.calculateDamage(damages, options);
      const hp = this.system.attributes.hp;
      const tempLoss = amount > 0 ? Math.min(hp.temp, amount) : 0;
      const updates = { 'system.attributes.hp.value': Math.max(0, Math.min(30, hp.value - amount + tempLoss)),
        'system.attributes.hp.temp': Math.max(hp.temp - tempLoss, temp), 'system.attributes.hp.tempmax': hp.tempmax - tempMax };
      if (call('dnd5e.preApplyDamage', this, amount, updates, options) === false) return this;
      if (call('modifyTokenAttribute', {}, updates) === false) return this;
      // dnd5e 6.0.6 не переносит options applyDamage в update.
      await this.update(updates, {});
      call('dnd5e.applyDamage', this, amount, options);
      return this;
    }
    async createEmbeddedDocuments(type, data) { this.createdEffects = data; return data; }
  }
  const actor = new Actor();
  const shield = Object.assign(new Document(), {
    uuid: 'Actor.a.Item.s', name: 'Steel Shield', type: 'equipment', actor, isOwner: true,
    system: {type: {value: 'shield'}, equipped: true, armor: {value: 2}},
    async update(updates) { for (const [key, value] of Object.entries(updates)) set(this, key, value); return this; }
  });
  actor.items = [shield];
  const modules = new Map([[id, {}], ['midi-qol', {active: midi}]]);
  const game = { system: {id: 'dnd5e'}, modules, user: {id: 'gm', isGM: true}, users: [],
    settings: { settings: new Map(), get: (_id, key) => settings.get(key), register: (_id, key, value) => { settings.set(key, value.default); game.settings.settings.set(`${_id}.${key}`,value); } },
    i18n: {localize: key => key, format: key => key}, combat: combat ? {id:'c', started: true, round:1, turn:0, turns:[{actor}]} : null };
  game.users = [game.user]; game.users.activeGM = game.user;
  let response = 'block', random = 0;
  const DialogV2 = { wait: async config => { prompts.push(config); events.push('prompt'); return typeof response === 'function' ? response(config) : response; },
    query: async (user, method, config) => { assert.equal(typeof config.close, 'undefined'); return DialogV2.wait(config); } };
  const midiApi = {
    Workflow: class {
      constructor() { this.targets = new Set([{actor}]); this.hitTargets = this.targets; }
      attackRoll = {total: 24};
      damageRolls = [{total:12}];
      otherDamageRolls = [{total:3}];
      bonusDamageRolls = [{total:1}];
      get chatRolls() { return [this.attackRoll, ...this.damageRolls, ...this.otherDamageRolls, ...this.bonusDamageRolls]; }
      async displayDamageRolls() { events.push('publish-damage'); }
    },
    hasUsedReaction: a => Boolean(a.usedMidiReaction),
    async setReactionUsed(a) { a.usedMidiReaction = true; },
    modifyDamageBy({damageItem, value}) {
      damageItem.damageDetail.push({value, type:'none'});
      damageItem.totalDamage = damageItem.damageDetail.reduce((sum,d) => sum+d.value,0);
    }
  };
  const context = vm.createContext({console, setTimeout, clearTimeout, setInterval, clearInterval, game, CONFIG: {Actor: {documentClass: Actor}}, MidiQOL: midiApi,
    foundry: {applications: {api: {DialogV2}}, utils: {randomID: () => `block${++random}`}},
    CONST: {DOCUMENT_OWNERSHIP_LEVELS: {OWNER:3}, ACTIVE_EFFECT_MODES: {ADD:2}},
    ui: {notifications: {warn(){}, info(){}}},
    ChatMessage: {getSpeaker: () => ({}), create: async () => {}},
    Hooks: {on: (name, fn) => hooks.set(name, [...hooks.get(name) ?? [], fn]),
      off: (name, fn) => hooks.set(name, (hooks.get(name) ?? []).filter(h => h !== fn)),
      once: (name, fn) => hooks.set(name, [...hooks.get(name) ?? [], fn])}
  });
  if (lib) context.libWrapper = { register: (_id, path, fn, type) => {
    registrations.push({path,type});
    const name = path.split('.').at(-1), proto = path.startsWith('MidiQOL.') ? midiApi.Workflow.prototype : Actor.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (descriptor?.get) Object.defineProperty(proto, name, {...descriptor, get() { return fn.call(this, descriptor.get.bind(this)); }});
    else {
      const original = proto[name];
      proto[name] = function (...args) { return fn.call(this, original.bind(this), ...args); };
    }
  }};
  vm.runInContext('Number.isNumeric = v => typeof v === "number" && Number.isFinite(v);', context);
  vm.runInContext(source, context);
  call('init'); call('ready'); settings.set('createChatCards', false);
  const packet = (amount = 12) => ({actorUuid:actor.uuid, wasHit:true, damageDetail:[{value:amount,type:'slashing'}], details:[], calcDamageOptions:{midi:{}}});
  const prepare = d => callAsync('midi-qol.preTargetDamageApplication', {actor}, {damageItem:d});
  const apply = async d => {
    const options = JSON.parse(JSON.stringify(d.calcDamageOptions));
    const amount = d.damageDetail.filter(x => !['temphp','maximum','vitality','midi-none'].includes(x.type)).reduce((s,x)=>s+x.value,0);
    const hp = actor.system.attributes.hp;
    const updates = {'system.attributes.hp.value':Math.max(0,hp.value-Math.max(0,amount-hp.temp)), 'system.attributes.hp.temp':Math.max(0,hp.temp-amount)};
    if (call('dnd5e.preApplyDamage', actor, amount, updates, options) !== false) await actor.update(updates, options);
  };
  return {actor, shield, game, settings, context, events, prompts, registrations, call, callAsync, packet, prepare, apply,
    response: value => {response=value;}, hp: () => actor.system.attributes.hp.value, shieldHP: () => game.pf2eShieldAction.getShieldData(shield).hp};
}

test('native damage waits for a decision and commits durability only after HP update', async () => {
  const f = fixture(); let answer;
  f.response(() => new Promise(resolve => {answer=resolve;}));
  const pending = f.actor.applyDamage(12);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.hp(),30); assert.equal(f.shieldHP(),20);
  answer('block'); await pending;
  assert.equal(f.hp(),23); assert.equal(f.shieldHP(),13);
  assert.deepEqual(f.events.slice(0,2), ['prompt','update']);
  assert.equal(f.registrations.filter(r => r.path.startsWith('CONFIG.Actor.')).length,2);
});

test('native hook cancellation never spends shield HP or a reaction', async () => {
  for (const hook of ['dnd5e.preApplyDamage','modifyTokenAttribute']) {
    const f = fixture({combat:true}); f.context.Hooks.on(hook, () => false);
    await f.actor.applyDamage(12);
    assert.equal(f.hp(),30); assert.equal(f.shieldHP(),20); assert.equal(f.actor.usedMidiReaction,undefined);
  }
});

test('native pass, healing, broken shields, manual mode and inactive module bypass blocking', async () => {
  for (const mode of ['pass','manual','disabled','broken','healing']) {
    const f=fixture();
    if(mode==='pass') f.response('pass');
    if(mode==='manual') f.settings.set('promptMode','manual');
    if(mode==='disabled') f.settings.set('enabled',false);
    if(mode==='broken') await f.shield.setFlag(id,'state',{hp:5});
    await f.actor.applyDamage(mode==='healing' ? -5 : 12);
    assert.equal(f.shieldHP(),mode==='broken'?5:20);
    assert.equal(f.hp(),mode==='healing'?30:18);
  }
});

test('Midi awaits a serializable remote prompt; damage is modified once before application', async () => {
  const f=fixture(); f.game.users.unshift({id:'player',active:true,isGM:false});
  let answer; f.response(() => new Promise(resolve => {answer=resolve;}));
  const d=f.packet(); const pending=f.prepare(d);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(d.damageDetail.length,1); assert.equal(f.hp(),30);
  answer('block'); await pending; await f.prepare(d);
  assert.equal(f.prompts.length,1); assert.equal(d.damageDetail.length,2);
  assert.equal(f.shieldHP(),20);
  await f.apply(d);
  assert.equal(f.hp(),23); assert.equal(f.shieldHP(),13);
  await f.apply(d); assert.equal(f.shieldHP(),13);
});

test('Midi refusal never opens a second prompt at actor.update', async () => {
  const f=fixture(); f.response('pass'); const d=f.packet();
  await f.prepare(d); await f.apply(d);
  assert.equal(f.prompts.length,1); assert.equal(f.hp(),18); assert.equal(f.shieldHP(),20);
});

test('Midi cancellation before update and rejected update preserve shield state', async () => {
  for (const reject of ['hook','update']) {
    const f=fixture(); const d=f.packet(); await f.prepare(d);
    if(reject==='hook') f.context.Hooks.on('dnd5e.preApplyDamage',()=>false);
    else f.actor.rejectUpdate=true;
    await f.apply(d); assert.equal(f.shieldHP(),20); assert.equal(f.hp(),30);
  }
});

test('Midi damage cards without workflow still prompt before the update', async () => {
  const f=fixture(); await f.apply(f.packet());
  assert.equal(f.hp(),23); assert.equal(f.shieldHP(),13); assert.equal(f.prompts.length,1);
  assert.equal(f.actor.lastOptions.midi.amount,7);
});

test('temporary HP absorb remaining damage and overkill still damages the shield in full', async () => {
  const f=fixture(); f.actor.system.attributes.hp.temp=4;
  await f.actor.applyDamage(12); assert.equal(f.hp(),27); assert.equal(f.actor.system.attributes.hp.temp,0);
  const g=fixture(); await g.actor.applyDamage(60);
  assert.equal(g.hp(),0); assert.equal(g.shieldHP(),0); assert.equal(g.shield.system.equipped,false);
});

test('a fully absorbed hit spends the shared reaction, not shield HP', async () => {
  const f=fixture({combat:true}); const d=f.packet(3); await f.prepare(d); await f.apply(d);
  assert.equal(f.hp(),30); assert.equal(f.shieldHP(),20); assert.equal(f.actor.usedMidiReaction,true);
  const d2=f.packet(); await f.prepare(d2); await f.apply(d2);
  assert.equal(f.prompts.length,1); assert.equal(f.hp(),18);
});

test('used Midi reactions prevent blocks; unlimited mode intentionally allows them', async () => {
  const f=fixture({combat:true}); f.actor.usedMidiReaction=true;
  await f.actor.applyDamage(12); assert.equal(f.prompts.length,0);
  f.settings.set('blockLimit','unlimited'); await f.actor.applyDamage(12);
  assert.equal(f.prompts.length,1); assert.equal(f.shieldHP(),13);
});

test('module also works without Midi-QOL or libWrapper', async () => {
  const f=fixture({midi:false,lib:false}); await f.actor.applyDamage(12);
  assert.equal(f.hp(),23); assert.equal(f.shieldHP(),13);
});

test('CAT damage modifiers execute before the shield decision after catReady', async () => {
  const f=fixture();
  f.context.Hooks.on('midi-qol.preTargetDamageApplication',(_target,{damageItem})=>{
    damageItem.damageDetail[0].value=8;
  });
  f.call('catReady'); f.call('catReady');
  const d=f.packet(12); await f.prepare(d); await f.apply(d);
  assert.equal(f.hp(),27); assert.equal(f.shieldHP(),17); assert.equal(f.prompts.length,1);
});

test('metadata survives Midi card persistence and missing workflow context', async () => {
  const f=fixture(); const d=f.packet(); await f.prepare(d);
  // Midi 14.6.8 сохраняет midi scope, отбрасывая посторонние scopes options.
  d.calcDamageOptions = JSON.parse(JSON.stringify({midi:d.calcDamageOptions.midi}));
  await f.apply(d); assert.equal(f.hp(),23); assert.equal(f.shieldHP(),13);
});

test('undoing a prepared but unapplied Midi packet does not consume the shield', async () => {
  const f=fixture(); const d=f.packet(); await f.prepare(d);
  const updates={'system.attributes.hp.value':30};
  f.call('dnd5e.preApplyDamage',f.actor,-7,updates,d.calcDamageOptions);
  await f.actor.update(updates,d.calcDamageOptions);
  assert.equal(f.shieldHP(),20);
});

test('a manual Midi card losing only temporary HP still offers a block', async () => {
  const f=fixture(); f.actor.system.attributes.hp.temp=15;
  const updates={'system.attributes.hp.value':30,'system.attributes.hp.temp':3};
  const options={midi:{}};
  f.call('dnd5e.preApplyDamage',f.actor,0,updates,options);
  await f.actor.update(updates,options);
  assert.equal(f.hp(),30); assert.equal(f.actor.system.attributes.hp.temp,8);
  assert.equal(f.shieldHP(),13); assert.equal(f.prompts.length,1);
});

test('simultaneous native damage requests serialize reaction decisions', async () => {
  const f=fixture({combat:true});
  await Promise.all([f.actor.applyDamage(12),f.actor.applyDamage(12)]);
  assert.equal(f.prompts.length,1); assert.equal(f.hp(),11); assert.equal(f.shieldHP(),13);
});

test('new temporary HP and unrelated effect updates survive a native block', async () => {
  const f=fixture();
  f.context.Hooks.on('dnd5e.preApplyDamage', (_actor,_amount,updates)=>{
    updates['system.attributes.hp.temp']=8;
    updates['flags.dae.example']=true;
  });
  await f.actor.applyDamage(12);
  assert.equal(f.hp(),23); assert.equal(f.actor.system.attributes.hp.temp,8);
  assert.equal(f.actor.getFlag('dae','example'),true);
});

test('tower cover uses dnd5e 6 system.changes and touches only module-owned effects', async () => {
  const f=fixture(); await f.shield.setFlag(id,'config',{preset:'tower'});
  await f.game.pf2eShieldAction.takeCoverWithTowerShield(f.actor,f.shield);
  const effect=f.actor.createdEffects[0];
  assert.equal(effect.type,'base'); assert.equal(effect.changes,undefined);
  assert.equal(effect.system.changes[0].key,'system.attributes.ac.bonus');
  assert.equal(effect.flags[id].towerCover.shieldUuid,f.shield.uuid);
});

test('manifest, bilingual localization and debug defaults meet release requirements', () => {
  const manifest=JSON.parse(readFileSync(new URL('module.json',root),'utf8'));
  const packageJson=JSON.parse(readFileSync(new URL('package.json',root),'utf8'));
  const packageLock=JSON.parse(readFileSync(new URL('package-lock.json',root),'utf8'));
  assert.equal(manifest.id,'hc-dnd5e');
  assert.equal(manifest.version,'1.6.3');
  assert.equal(packageJson.version,manifest.version);
  assert.equal(packageLock.version,manifest.version);
  assert.equal(packageLock.packages[''].version,manifest.version);
  assert.equal(manifest.url,'https://github.com/y-deda-povis/HC-DND5e');
  assert.equal(manifest.manifest,'https://github.com/y-deda-povis/HC-DND5e/releases/latest/download/module.json');
  assert.equal(manifest.download,'https://github.com/y-deda-povis/HC-DND5e/releases/latest/download/hc-dnd5e.zip');
  assert.equal(manifest.authors[0].name,'y_deda_povis');
  assert.doesNotMatch(JSON.stringify(manifest),/"maximum"/);
  const keys = obj => Object.entries(obj).flatMap(([key,value])=>typeof value==='object'?keys(value).map(k=>`${key}.${k}`):[key]).sort();
  const ru=JSON.parse(readFileSync(new URL('lang/ru.json',root),'utf8'));
  const en=JSON.parse(readFileSync(new URL('lang/en.json',root),'utf8'));
  assert.deepEqual(keys(ru),keys(en));
  assert.equal(fixture().settings.get('debugLogging'),false);
});

test('shield bash uses a persisted improvised attack and Midi workflow, reusing the linked item', async () => {
  const f=fixture(); let created=0, used=0, weapon;
  f.actor.createEmbeddedDocuments=async (type, [data])=>{
    assert.equal(type,'Item'); created++;
    const prepare=d=>({activities:new Map(Object.entries(d.system.activities).map(([id,a])=>[id,{...a,use:async()=>{used++;}}]))});
    weapon={...data, system:prepare(data), getFlag:(ns,key)=>weapon.flags[ns]?.[key],
      async update(d){weapon.system=prepare(d);weapon.flags=d.flags;weapon.source=d;}};
    weapon.source=data;f.actor.items.push(weapon);return [weapon];
  };
  f.context.MidiQOL.completeActivityUse=async activity=>{used++;assert.equal(activity.type,'attack');return 'workflow';};
  assert.equal(await f.game.pf2eShieldAction.rollShieldBash(f.actor,f.shield),'workflow');
  assert.equal(weapon.source.system.type.value,'improv');
  const activity=Object.values(weapon.source.system.activities)[0];
  assert.equal(activity.damage.includeBase,false);
  assert.equal(activity.damage.parts[0].custom.formula,'1d4 + @abilities.str.mod');
  await f.shield.setFlag(id,'config',{bashAttackBonus:3,bashDamage:'1d6',bashDamageType:'piercing',bashProficient:false});
  await f.game.pf2eShieldAction.rollShieldBash(f.actor,f.shield);
  assert.equal(created,1);assert.equal(used,2);assert.equal(weapon.source.system.proficient,0);
  assert.equal(Object.values(weapon.source.system.activities)[0].attack.bonus,'3');
  f.game.modules.get('midi-qol').active=false;
  await f.game.pf2eShieldAction.rollShieldBash(f.actor,f.shield);assert.equal(used,3);
  f.shield.system.equipped=false;
  await f.game.pf2eShieldAction.rollShieldBash(f.actor,f.shield);assert.equal(used,3);
});

test('player configuration lock protects dialog and nested/dotted updates while allowing shield damage', async () => {
  const f=fixture(); f.settings.set('allowPlayerConfiguration',false); f.game.user.isGM=false;
  await f.game.pf2eShieldAction.configureShield(f.shield); assert.equal(f.prompts.length,0);
  for(const changes of [{[`flags.${id}.config.hardness`]:99},{flags:{[id]:{config:{hardness:99}}}},{[`flags.${id}.-=config`]:null}]) {
    assert.equal(f.call('preUpdateItem',f.shield,changes,{},f.game.user.id),false);
  }
  assert.equal(f.call('preUpdateItem',f.shield,{[`flags.${id}.state.hp`]:12},{},f.game.user.id),true);
  f.game.user.isGM=true;
  assert.equal(f.call('preUpdateItem',f.shield,{[`flags.${id}.config.hardness`]:9},{},f.game.user.id),true);
});

test('hidden incoming damage is removed from player prompt, while GM and opt-in prompts retain it', async()=>{
  for(const [gm,reveal] of [[false,false],[false,true],[true,false]]) {
    const f=fixture(); f.game.user.isGM=gm; f.settings.set('showIncomingDamage',reveal);
    f.settings.set('promptRecipient','applying'); f.response('pass');
    await f.actor.applyDamage(37);
    const content=f.prompts[0].content;
    assert.equal(content.includes('Block.IncomingDamage'),gm||reveal);
    assert.equal(content.includes('Block.Remaining'),gm||reveal);
    assert.equal(content.includes('Block.HiddenDamage'),!gm&&!reveal);
  }
});

test('custom template selection snapshots values and survives subsequent deletion', async()=>{
  const f=fixture();
  f.settings.set('shieldTemplates',[{id:'oak',name:'Oak <b>shield</b>',hardness:8,maxHP:40,brokenThreshold:20,acBonus:3}]);
  f.response({preset:'template:oak',enabled:true,hardness:5,maxHP:20,brokenThreshold:10,acBonus:2,bashAttackBonus:0,bashDamage:'1d4',bashDamageType:'bludgeoning',bashProficient:false});
  await f.game.pf2eShieldAction.configureShield(f.shield);
  assert.match(f.prompts[0].content,/Oak &lt;b&gt;shield&lt;\/b&gt;/);
  assert.equal(f.game.pf2eShieldAction.getShieldData(f.shield).hardness,8);
  assert.equal(f.shieldHP(),40);
  f.settings.set('shieldTemplates',[]);
  assert.equal(f.game.pf2eShieldAction.getShieldData(f.shield).hardness,8);
  assert.equal(f.shieldHP(),40);
});

test('template validation rejects invalid numbers and accepts independent named templates',()=>{
  const f=fixture();
  f.context.input={name:'Custom',hardness:5,maxHP:30,brokenThreshold:15,acBonus:2};
  const result=vm.runInContext('validateShieldTemplate(input)',f.context);
  assert.equal(result.name,'Custom');assert.equal(result.maxHP,30);
  for(const changes of [{name:' '},{maxHP:0},{hardness:-1},{brokenThreshold:31},{maxHP:'oops'},{acBonus:1.5}]) {
    f.context.input={...result,...changes};assert.throws(()=>vm.runInContext('validateShieldTemplate(input)',f.context));
  }
});

test('shield audio broadcasts only on HP loss and prioritizes breaking over damage', async()=>{
  const f=fixture(); const played=[];
  f.context.foundry.audio={AudioHelper:{play:async(data,broadcast)=>played.push({data,broadcast})}};
  for(const kind of ['damage','break']) {f.settings.set(kind+'SoundEnabled',true);f.settings.set(kind+'Sound',kind+'.ogg');f.settings.set(kind+'SoundVolume',0.35);}
  await f.actor.applyDamage(3);assert.equal(played.length,0);
  await f.actor.applyDamage(12);assert.equal(played[0].data.src,'damage.ogg');
  await f.actor.applyDamage(12);assert.equal(played[1].data.src,'break.ogg');
  assert.equal(played.length,2);assert.equal(played[1].data.volume,0.35);assert.equal(played[1].broadcast,true);
  f.context.foundry.audio.AudioHelper.play=async()=>{throw new Error('Missing audio');};
  f.shield.system.equipped=true;f.settings.set('allowBrokenBlock',true);
  await f.actor.applyDamage(30);assert.equal(f.shieldHP(),0);
});

test('a GM sending a block prompt to a player does not reveal damage', async()=>{
  const f=fixture();f.game.users.unshift({id:'player',active:true,isGM:false});f.response('pass');
  await f.actor.applyDamage(37);
  assert.match(f.prompts[0].content,/Block.HiddenDamage/);
  assert.doesNotMatch(f.prompts[0].content,/Block.IncomingDamage|Block.Remaining/);
});

test('GM template editor creates and updates templates; players cannot open it', async()=>{
  const f=fixture();f.game.settings.set=async(_id,key,value)=>f.settings.set(key,value);
  f.response({name:'Custom',hardness:'7',maxHP:'24',brokenThreshold:'12',acBonus:'2'});
  await vm.runInContext('editShieldTemplate()',f.context);
  assert.equal(f.settings.get('shieldTemplates').length,1);
  const template=f.settings.get('shieldTemplates')[0];f.context.templateId=template.id;
  f.response({name:'Updated',hardness:'8',maxHP:'24',brokenThreshold:'12',acBonus:'2'});
  await vm.runInContext('editShieldTemplate(templateId)',f.context);
  assert.equal(f.settings.get('shieldTemplates').length,1);
  assert.equal(f.settings.get('shieldTemplates')[0].name,'Updated');
  f.game.user.isGM=false;const before=f.prompts.length;
  await vm.runInContext('editShieldTemplate()',f.context);assert.equal(f.prompts.length,before);
});

test('Midi does not publish damage before the target shield decision', async()=>{
  const f=fixture(); const workflow=new f.context.MidiQOL.Workflow();
  await workflow.displayDamageRolls();
  assert.equal(f.events.includes('publish-damage'),false,'Damage was published before Shield Block');
  let answer; f.response(()=>new Promise(resolve=>{answer=resolve;}));
  const pending=f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:f.packet(),workflow});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.events.includes('publish-damage'),false);
  answer('pass');await pending;
  await f.callAsync('midi-qol.RollComplete',workflow);
  assert.equal(f.events.filter(e=>e==='publish-damage').length,1);
});

test('Midi hides all damage rolls in intermediate card writes but retains attack and calculation rolls', async () => {
  for (const lib of [true, false]) {
    const f=fixture({lib}); const w=new f.context.MidiQOL.Workflow();
    const originals=[...w.damageRolls,...w.otherDamageRolls,...w.bonusDamageRolls];
    assert.deepEqual(Array.from(w.chatRolls),[w.attackRoll]);
    assert.deepEqual([...w.damageRolls,...w.otherDamageRolls,...w.bonusDamageRolls],originals);
    await w.displayDamageRolls(); await w.displayDamageRolls();
    f.call('catReady'); // Повторная установка не должна дублировать обёртки.
    for (const answer of ['block','pass']) {
      let resolve; f.response(()=>new Promise(r=>{resolve=r;}));
      const d=f.packet();
      const pending=f.callAsync('midi-qol.preTargetDamageApplication',{actor:f.actor},{damageItem:d,workflow:w});
      await new Promise(r=>setImmediate(r));
      assert.deepEqual(Array.from(w.chatRolls),[w.attackRoll]);
      assert.equal(f.events.includes('publish-damage'),false);
      resolve(answer); await pending;
      assert.equal(d.damageDetail.reduce((s,p)=>s+p.value,0),answer==='block'?7:12);
      // Даже после первого ответа следующая цель ещё может выбирать блок.
      await w.displayDamageRolls();
      assert.equal(f.events.includes('publish-damage'),false);
    }
    await f.callAsync('midi-qol.RollComplete',w);
    await f.callAsync('midi-qol.RollComplete',w);
    assert.equal(f.events.filter(e=>e==='publish-damage').length,1);
    assert.deepEqual(Array.from(w.chatRolls),[w.attackRoll,...originals]);
  }
});

test('Midi unaffected workflows publish immediately; TokenDocumentSet targets also defer', async () => {
  for (const mode of ['disabled','integration-off','manual','automatic','no-shield','broken','readOnly','no-targets']) {
    const f=fixture(); const w=new f.context.MidiQOL.Workflow();
    if(mode==='disabled') f.settings.set('enabled',false);
    if(mode==='integration-off') f.settings.set('midiIntegration',false);
    if(['manual','automatic'].includes(mode)) f.settings.set('promptMode',mode);
    if(mode==='no-shield') f.shield.system.equipped=false;
    if(mode==='broken') await f.shield.setFlag(id,'state',{hp:5});
    if(mode==='readOnly') w.readOnly=true;
    if(mode==='no-targets') w.targets=new Set();
    assert.equal(w.chatRolls.length,4,mode);
    await w.displayDamageRolls();
    assert.deepEqual(f.events,['publish-damage'],mode);
    await f.callAsync('midi-qol.RollComplete',w);
    assert.equal(f.events.length,1,mode);
  }
  const f=fixture(); const w=new f.context.MidiQOL.Workflow();
  w.targets={documents:[{actor:f.actor}]};
  await w.displayDamageRolls(); assert.equal(f.events.length,0);
  await f.callAsync('midi-qol.RollComplete',w);
  assert.deepEqual(f.events,['publish-damage']);
});

test('Midi cancellation never publishes deferred damage and a new damage roll defers again', async () => {
  const f=fixture(); const cancelled=new f.context.MidiQOL.Workflow();
  await cancelled.displayDamageRolls(); cancelled.aborted=true;
  await f.callAsync('midi-qol.RollComplete',cancelled);
  assert.equal(f.events.length,0);
  const w=new f.context.MidiQOL.Workflow();
  await w.displayDamageRolls(); await f.callAsync('midi-qol.RollComplete',w);
  assert.equal(f.events.length,1);
  f.call('midi-qol.preDamageRoll',w);
  await w.displayDamageRolls(); assert.equal(f.events.length,1);
  await f.callAsync('midi-qol.RollComplete',w); assert.equal(f.events.length,2);
});

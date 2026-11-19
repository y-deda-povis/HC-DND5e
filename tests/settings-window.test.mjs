import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerSettingsWindow} from '../scripts/settings-window.mjs';
import {SETTING_KEYS} from '../scripts/settings-model.mjs';
import {fixture} from './helpers/settings-fixture.mjs';
const ID='pf2e-shield-action-mechanic-from-dnd';

test('all settings are covered; registration leaves one menu and preserves existing values',()=>{
 const f=fixture();f.values.blockTimeout=41;registerSettingsWindow();
 assert.deepEqual([...f.menus.keys()],[`${ID}.settingsWindow`]);assert.equal(f.values.blockTimeout,41);
 for(const [full,d] of f.registry){assert.ok(SETTING_KEYS.includes(full.slice(ID.length+1)),full);assert.equal(d.config,false);}
});
test('search crosses sections and retains changed input through tabs and re-render',async()=>{
 const f=fixture();await f.app.render();const input=f.app.element.querySelector('[data-setting=blockTimeout]');input.value='29';f.app.readInput(input);
 await f.app.onButton(Object.assign(f.document.createElement('button'),{}));
 f.app.active='rules';f.app.query='29';f.app.filter();assert.equal(f.app.draft.values.blockTimeout,29);
 f.app.query='громкость';f.app.filter();assert.equal(f.app.element.querySelector('[data-section-panel=sound]').hidden,false);assert.equal(f.app.element.querySelector('[data-section-panel=main]').hidden,true);
 f.app.query='НЕСУЩЕСТВУЮЩЕЕ';f.app.filter();assert.equal(f.app.element.querySelector('[data-no-results]').hidden,false);
 await f.app.render();assert.equal(f.app.element.querySelector('[data-setting=blockTimeout]').value,'29');assert.equal(f.writes.length,0);
 f.app.query='';await f.app.saveDraft();assert.equal(f.values.blockTimeout,29);assert.equal(f.app.draft.changes.length,0);
});
test('cancel confirmation preserves or discards drafts without writes',async()=>{
 const f=fixture();await f.app.render();f.app.draft.set('enabled',false);f.confirm(false);await f.app.close();assert.equal(f.app.closed,false);
 f.confirm(true);await f.app.close();assert.equal(f.app.closed,true);assert.equal(f.writes.length,0);assert.equal(f.values.enabled,true);
});
test('blacklist is draft-only, escapes labels, and saves with settings',async()=>{
 const f=fixture();await f.app.render();
 f.app.addEntry({value:'Magic Missile',kind:'name',name:'<img src=x onerror=evil()> [Magic Missile]',img:''});
 assert.equal(f.values.blacklist.length,0);assert.equal(f.app.element.querySelector('[data-blacklist-rows] img'),null);
 assert.match(f.app.element.querySelector('[data-blacklist-rows]').textContent,/Magic Missile/);
 f.app.draft.reset('blacklist');assert.equal(f.app.draft.values.blacklist.length,1);
 await f.app.saveDraft();assert.equal(f.values.blacklist[0],'Magic Missile');
});
test('template editor stages new templates, updates default choices and deletion fallback',async()=>{
 const f=fixture();await f.app.render();f.dialog({name:'Тест [Test]',hardness:5,maxHP:20,brokenThreshold:10,acBonus:2,blockRanged:true});
 await f.app.editTemplate();assert.equal(f.values.shieldTemplates.length,0);assert.equal(f.app.draft.values.shieldTemplates.length,1);
 assert.ok(f.app.fieldContext('defaultPreset').options.some(o=>o.value==='template:newTemplate'));
 f.app.draft.set('defaultPreset','template:newTemplate');await f.app.deleteTemplate('newTemplate');assert.equal(f.app.draft.values.defaultPreset,'custom');assert.equal(f.values.defaultPreset,'auto');
});
test('file picker stages audio path, players only see device diagnostics',async()=>{
 const f=fixture();await f.app.render();await f.app.pickFile('damageSound');assert.equal(f.picker().type,'audio');f.picker().callback('sounds/hit.ogg');assert.equal(f.values.damageSound,'');assert.equal(f.app.draft.values.damageSound,'sounds/hit.ogg');
 const p=fixture({gm:false});await p.app.render();assert.deepEqual([...p.app.element.querySelectorAll('[data-setting]')].map(e=>e.dataset.setting),['debugLogging']);assert.equal(p.app.element.querySelector('[data-blacklist-panel]'),null);
});
test('both languages render without untranslated UI keys or missing input labels',async()=>{
 for(const language of ['ru','en']){const f=fixture({language});await f.app.render();
 assert.ok(!f.app.element.textContent.includes(`${ID}.`));
 for(const el of f.app.element.querySelectorAll('[data-setting]'))assert.ok(f.app.element.querySelector(`label[for="${el.id}"]`));
 const picker=f.app.element.querySelector('[data-file]');assert.ok(picker.getAttribute('aria-label'));
 }
});
test('invalid number in hidden section shows error and reveals the field',async()=>{
 const f=fixture();await f.app.render();f.app.element.reportValidity=()=>false;
 f.app.draft.set('blockTimeout','');f.app.active='main';f.app.filter();
 await f.app.saveDraft();assert.equal(f.writes.length,0);assert.equal(f.notifications.length,1);
 assert.equal(f.app.active,'prompt');assert.equal(f.app.element.noValidate,true);
});
test('template deletion confirmation prevents closing or saving a stale window',async()=>{
 const f=fixture();await f.app.render();f.app.draft.set('shieldTemplates',[{id:'one',name:'One'}]);
 let answer;f.confirm(new Promise(resolve=>answer=resolve));const deleting=f.app.deleteTemplate('one');
 assert.equal(f.app.busy,true);await f.app.close();assert.equal(f.app.closed,false);
 answer(true);await deleting;assert.equal(f.app.busy,false);assert.equal(f.app.draft.values.shieldTemplates.length,0);assert.equal(f.writes.length,0);
});
test('old blacklist UUIDs resolve display names without making the draft dirty',async()=>{
 const f=fixture();const uuid='Item.example';f.app.entries=[{value:uuid,kind:'uuid',name:uuid,img:''}];
 f.context.fromUuid=async()=>({documentName:'Item',name:'Волшебная стрела [Magic Missile]',img:''});
 await f.app.render();await new Promise(resolve=>setImmediate(resolve));
 assert.match(f.app.element.querySelector('[data-blacklist-rows]').textContent,/Волшебная стрела/);assert.equal(f.app.draft.changes.length,0);assert.equal(f.writes.length,0);
});
test('dropdowns translate keys registered before localization is ready in both languages',async()=>{
 for(const language of ['ru','en']){
  const f=fixture({language,deferredLocalization:true});
  assert.equal(f.registry.get(`${ID}.promptMode`).choices.ask,`${ID}.Settings.promptMode.Ask`);
  await f.app.render();
  for(const key of ['promptMode','promptRecipient','blockLimit','acIntegration','defaultPreset']){
   const select=f.app.element.querySelector(`[data-setting="${key}"]`);
   assert.ok(!select.textContent.includes(`${ID}.`),`${language}: ${key}`);
   for(const option of select.querySelectorAll('option'))assert.equal(option.textContent,f.game.i18n.localize(f.registry.get(`${ID}.${key}`).choices[option.value]));
  }
  assert.equal(f.app.draft.values.promptMode,'ask');assert.equal(f.app.draft.values.acIntegration,'dnd');assert.equal(f.writes.length,0);
 }
});
test('custom template names remain literal even when they look like localization keys',async()=>{
 const f=fixture({deferredLocalization:true});const name=`${ID}.Settings.promptMode.Ask`;
 f.app.draft.set('shieldTemplates',[{id:'literal',name}]);await f.app.render();
 assert.equal(f.app.element.querySelector('[data-setting="defaultPreset"] option[value="template:literal"]').textContent,name);
});

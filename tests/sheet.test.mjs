import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import Handlebars from 'handlebars';

const base = new URL('../', import.meta.url);
const id = 'pf2e-shield-action-mechanic-from-dnd';
const source = readFileSync(new URL('scripts/shield-mechanic.mjs', base), 'utf8');
const template = Handlebars.compile(readFileSync(new URL('templates/shield-tab.hbs', base), 'utf8'));
const messages = JSON.parse(readFileSync(new URL('lang/ru.json', base), 'utf8'));

function fixture({shield = true, owner = true, native = true} = {}) {
  const hooks = new Map();
  const call = (name, ...args) => { for (const fn of hooks.get(name) ?? []) fn(...args); };
  const defaults = new Map();
  const localize = key => key.split('.').reduce((v, k) => v?.[k], messages) ?? key;
  const actor = { documentName: 'Actor', id: 'actor1', uuid: 'Actor.actor1', flags: {}, effects: [],
    getFlag: (_id, key) => actor.flags[key] };
  const item = { documentName: 'Item', type: 'equipment', name: 'Стальной щит',
    uuid: 'Actor.actor1.Item.shield1', actor, isOwner: owner, flags: {},
    system: {type: {value: shield ? 'shield' : 'light'}, equipped: true, armor: {value: 2}},
    getFlag: (_id, key) => item.flags[key] };
  class Sheet {
    static TABS = [{tab: 'description', label: 'Описание'}, {tab: 'details', label: 'Подробности'}];
    static PARTS = {description: {}, details: {}};
  }
  const game = {system: {id: 'dnd5e'}, user: {isGM: owner}, combat: null,
    settings: {get: (_id, key) => defaults.get(key)?.value,
      register: (_id, key, config) => defaults.set(key, {...config, value: config.default})},
    i18n: {localize, format: (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k])}};
  const context = vm.createContext({console, game, dnd5e: {applications: {item: {ItemSheet5e: Sheet}}},
    Hooks: {on: (name, fn) => hooks.set(name, [...hooks.get(name) ?? [], fn]),
      once: (name, fn) => hooks.set(name, [...hooks.get(name) ?? [], fn])}});
  vm.runInContext(source, context);
  call('init'); call('setup');
  const {document} = parseHTML('<html><body></body></html>');
  const app = {document: item, item, rendered: true, element: document.createElement('form'),
    tabGroups: {primary: 'description'}, changeTab(tab, group) {
      this.tabGroups[group] = tab;
      this.element.querySelectorAll('[data-tab]').forEach(el => el.classList.toggle('active', el.dataset.tab === tab));
    }};
  document.body.append(app.element);
  const render = () => {
    const tabs = Sheet.TABS.filter(t => !t.condition || t.condition(item));
    const contexts = tabs.map(tab => {
      const ctx = {tab: {id: tab.tab, group: 'primary', cssClass: app.tabGroups.primary === tab.tab ? 'active' : ''}};
      call('dnd5e.prepareSheetContext', app, tab.tab, ctx);
      return {tab, ctx};
    });
    app.element.innerHTML = `<div class="window-content"><nav class="tabs" data-group="primary">${contexts
      .filter(({tab}) => native || tab.tab !== 'povisShield')
      .map(({tab, ctx}) => `<a data-action="tab" data-group="primary" data-tab="${tab.tab}" class="${ctx.tab.cssClass}">${localize(tab.label)}</a>`).join('')}</nav>${contexts
      .filter(({tab}) => native || tab.tab !== 'povisShield')
      .map(({tab, ctx}) => tab.tab === 'povisShield' ? template(ctx)
        : `<section class="tab ${ctx.tab.cssClass}" data-tab="${tab.tab}" data-group="primary"><input name="system.description.value" value="unsaved text"></section>`).join('')}</div>`;
    call('renderItemSheet5e', app, app.element);
    call('renderApplicationV2', app, app.element);
  };
  render();
  return {call, app, item, actor, game, defaults, Sheet, render, context,
    panel: () => app.element.querySelector(`[data-${id}-status]`),
    overview: () => app.element.querySelector(`[data-${id}-overview]`)};
}

test('statistics render directly in description without adding a tab', () => {
 const f=fixture();
 assert.equal(f.Sheet.TABS.some(t=>t.tab==='povisShield'),false);
 assert.ok(f.panel().closest('[data-tab="description"]'));
 assert.match(f.panel().textContent,/20 \/ 20/);
 assert.equal(fixture({shield:false}).panel(),null);
});

test('item updates replace values even when existing tab DOM is retained', () => {
  const f = fixture();
  f.item.flags.state = {hp: 7};
  f.call('updateItem', f.item);
  assert.match(f.panel().textContent, /7 \/ 20/);
  assert.match(f.panel().querySelector('.status').textContent, /Сломан/);
  assert.equal(f.panel().querySelector('[role="meter"]').getAttribute('aria-valuenow'), '7');
  assert.equal(f.app.element.querySelector('input').value, 'unsaved text');
  f.item.flags.state.hp = 18;
  f.call('updateItem', f.item);
  assert.match(f.panel().textContent, /18 \/ 20/);
  assert.match(f.panel().querySelector('.status').textContent, /Исправен/);
  f.item.flags.state.hp = 0;
  f.call('renderItemSheet5e', f.app, f.app.element);
  assert.match(f.panel().querySelector('.block').textContent, /Уничтожен/);
});

test('description panel survives re-renders without duplication', () => {
 const f=fixture();f.render();f.render();
 assert.equal(f.app.element.querySelectorAll('[data-' + id + '-status]').length,1);
 assert.ok(f.panel().closest('[data-tab="description"]'));
});

test('actor reaction, combat turn, and world-setting updates refresh availability', () => {
  const f = fixture();
  f.game.combat = {id:'combat1', started:true, round:1, turn:0, turns:[{}, {}], combatant:{actor:f.actor}};
  f.actor.flags.reaction = {combatId:'combat1', availableAt:3};
  f.call('updateActor', f.actor);
  assert.match(f.panel().querySelector('.block').textContent, /реакция недоступна/);
  f.game.combat.turn = 1;
  f.call('updateCombat', f.game.combat, {turn:1});
  assert.match(f.panel().querySelector('.block').textContent, /доступен/);
  f.defaults.get('enabled').value = false;
  f.defaults.get('enabled').onChange(false);
  assert.match(f.panel().querySelector('.block').textContent, /выключен в настройках мира/);
});

test('configuration updates and escaped formulas appear without leaking HTML', () => {
  const f = fixture();
  f.item.flags.config = {preset:'custom', hardness:9, maxHP:40, brokenThreshold:17,
    acBonus:3, bashDamage:'1d6 + <img src=x onerror=alert(1)>', bashAttackBonus:2};
  f.item.system.armor.value = 4;
  f.call('updateItem', f.item);
  assert.match(f.panel().textContent, /40 \/ 40/);
  assert.match(f.panel().textContent, /1d6 \+ <img/);
  assert.equal(f.panel().querySelector('img'), null);
  assert.match(f.panel().textContent, /\+4/);
});

test('read-only and locked compendium items expose statistics without edit controls', () => {
  const f = fixture({owner:false});
  assert.ok(f.panel());
  assert.equal(f.panel().querySelector('button'), null);
  f.item.isOwner = true; f.item.compendium = {locked:true};
  f.call('updateItem', f.item);
  assert.equal(f.panel().querySelector('button'), null);
});

test('fallback adds live statistics inside the existing description of custom sheets', () => {
  const f = fixture({native:false});
  assert.ok(f.panel().closest('[data-tab="description"]'));
  f.item.flags.state = {hp:12};
  f.call('updateItem', f.item);
  assert.match(f.panel().textContent, /12 \/ 20/);
  assert.equal(f.app.element.querySelectorAll(`[data-${id}-status]`).length, 1);
});

test('other item updates do not change the sheet; a closed sheet stops receiving updates', () => {
  const f = fixture();
  f.item.flags.state = {hp:1};
  f.call('updateItem', {documentName:'Item', uuid:'other'});
  assert.match(f.panel().textContent, /20 \/ 20/);
  f.call('closeApplicationV2', f.app);
  f.call('updateItem', f.item);
  assert.match(f.panel().textContent, /20 \/ 20/);
});

test('one header action exists only for a shield item, never its actor or other owned items', async () => {
  const f = fixture();
  f.actor.items = [f.item];
  f.app.actor = f.actor;
  f.app.element.insertAdjacentHTML('afterbegin', '<header class="window-header"></header>');
  const buttons = () => f.app.element.querySelectorAll(`[data-${id}-menu], [data-${id}-config]`);
  f.call('renderApplicationV2', f.app, f.app.element);
  f.call('renderApplicationV2', f.app, f.app.element);
  assert.equal(buttons().length, 1);
  const other = {...f.item, name:'Other shield', uuid:'Actor.actor1.Item.other'};
  f.actor.items = [other, f.item];
  let title;
  f.context.foundry = {applications:{api:{DialogV2:{wait: async config => {title=config.window.title; return null;}}}}};
  buttons()[0].click();
  assert.match(title, /Стальной щит/);
  assert.doesNotMatch(title, /Other shield/);
  f.item.system.type.value = 'light';
  f.call('renderApplicationV2', f.app, f.app.element);
  assert.equal(buttons().length, 0);
  f.app.document = f.actor; delete f.app.item;
  f.call('renderActorSheet', f.app, f.app.element);
  assert.equal(buttons().length, 0);
});

test('Tidy registers an item-only tab, renders inside its managed container and refreshes HP', () => {
  const f=fixture(); let tab, options, count=0;
  const api={models:{HtmlContent:class {constructor(data){Object.assign(this,data);}}},
    registerItemContent(value, opts){tab=value;options=opts;count++;}};
  f.call('tidy5e-sheet.ready',api); f.call('tidy5e-sheet.ready',api);
  assert.equal(count,1); assert.deepEqual(Array.from(options.types),['equipment']);
  assert.equal(tab.enabled({item:f.item}),true);
  assert.equal(tab.enabled({item:{type:'weapon'}}),false);
  f.app.element.classList.add('tidy5e-sheet');
  f.app.element.innerHTML=`<section data-tab-contents-for="description">${tab.html}</section>`;
  tab.onRender({app:f.app,element:f.app.element});
  assert.ok(f.panel().closest('[data-tab-contents-for="description"]'));
  assert.match(f.panel().textContent,/20 \/ 20/);
  f.item.flags.state={hp:7}; f.call('updateItem',f.item);
  assert.match(f.panel().textContent,/7 \/ 20/);
  assert.equal(f.app.element.querySelectorAll(`[data-${id}-status]`).length,1);
});

test('mechanics state uses localized ON/OFF text and color classes',()=>{
 const f=fixture();
 assert.equal(f.panel().querySelector('.mechanics-state').textContent,'ВКЛ');
 assert.ok(f.panel().querySelector('.mechanics-state.ready'));
 f.item.flags.config={enabled:false}; f.call('updateItem',f.item);
 assert.equal(f.panel().querySelector('.mechanics-state').textContent,'ВЫКЛ');
 assert.ok(f.panel().querySelector('.mechanics-state.destroyed'));
});
test('inventory summary wrapper preserves source description and adds statistics only to shields', async()=>{
 const f=fixture();
 class Item {async getChatData(){return {description:'Original text'};}}
 f.context.CONFIG={Item:{documentClass:Item}};
 vm.runInContext('installShieldSummary()',f.context);
 const shield=Object.assign(new Item(),f.item);
 const result=await shield.getChatData();
 assert.match(result.description,/data-shield-summary-uuid/);
 assert.match(result.description,/20 \/ 20/);
 assert.ok(result.description.endsWith('Original text'));
 assert.doesNotMatch(result.description,/<button/);
 const other=new Item();other.type='weapon';assert.equal((await other.getChatData()).description,'Original text');
});

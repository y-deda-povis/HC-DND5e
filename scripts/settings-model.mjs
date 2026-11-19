// Секции содержат только обычные параметры: коллекции никогда не сбрасываются вместе с ними.
export const SETTINGS_SECTIONS = [
  {id:'main',icon:'fa-sliders',groups:[{id:'general',keys:['enabled','promptMode','promptRecipient','allowPlayerConfiguration','blockLimit']}]},
  {id:'rules',icon:'fa-shield-halved',groups:[
    {id:'attacks',keys:['defaultBlockRanged','defaultBlockSpellAttacks','defaultMeleeOnly']},
    {id:'magic',keys:['requireMagicalShield','defaultMagicalSpellBlock']}]},
  {id:'prompt',icon:'fa-comment-dots',groups:[{id:'prompt',keys:['blockTimeout','showIncomingDamage','createChatCards']}]},
  {id:'shields',icon:'fa-layer-group',groups:[{id:'defaults',keys:['defaultPreset','defaultHardness','defaultHP','defaultBTPercent']}]},
  {id:'durability',icon:'fa-hammer',groups:[
    {id:'durability',keys:['allowBrokenBlock','autoUnequipBroken','reequipAfterRepair','repairDestroyed']},
    {id:'armor',keys:['acIntegration','towerCoverEnabled','towerCoverBonus']}]},
  {id:'blacklist',icon:'fa-ban',groups:[]},
  {id:'sound',icon:'fa-volume-high',groups:[
    {id:'damage',keys:['damageSoundEnabled','damageSound','damageSoundVolume']},
    {id:'break',keys:['breakSoundEnabled','breakSound','breakSoundVolume']}]},
  {id:'integrations',icon:'fa-puzzle-piece',groups:[{id:'integrations',keys:['midiIntegration','syncMidiReaction','debugLogging']}]}
];
export const COLLECTION_KEYS = ['shieldTemplates','blacklistDisplay','blacklist'];
export const SETTING_KEYS = [...SETTINGS_SECTIONS.flatMap(s=>s.groups.flatMap(g=>g.keys)),...COLLECTION_KEYS];
const copy = value => structuredClone(value);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export class SettingsDraft {
  constructor(registry,adapter) {
    this.registry=registry;this.adapter=adapter;this.baseline={};this.values={};this.saving=false;
    for(const key of SETTING_KEYS) {
      const definition=registry.get(key);
      if(definition && this.canEdit(key))this.values[key]=copy(this.baseline[key]=copy(adapter.get(key)));
    }
  }
  canEdit(key) {const d=this.registry.get(key);return Boolean(d && (d.scope==='client'||this.adapter.isGM()));}
  get changes(){return Object.keys(this.values).filter(key=>!same(this.values[key],this.baseline[key]));}
  set(key,value){
    if(!(key in this.values)||!this.canEdit(key))throw this.error('Permission',key);
    if(this.saving)throw this.error('Busy',key);
    this.values[key]=copy(value);
  }
  reset(section){
    for(const key of SETTINGS_SECTIONS.find(s=>s.id===section)?.groups.flatMap(g=>g.keys)??[])
      if(key in this.values)this.set(key,this.registry.get(key).default);
  }
  error(code,key){return Object.assign(new Error(`${code}: ${key}`),{code,key});}
  validate(key){
    if(!this.canEdit(key))throw this.error('Permission',key);
    const d=this.registry.get(key),v=this.values[key],type=d.type.name;
    if(type==='Boolean'&&typeof v!=='boolean')throw this.error('Invalid',key);
    if(type==='String'&&typeof v!=='string')throw this.error('Invalid',key);
    if(type==='Array'&&!Array.isArray(v))throw this.error('Invalid',key);
    if(type==='Object'&&(!v||typeof v!=='object'||Array.isArray(v)))throw this.error('Invalid',key);
    if(type==='Number'){
      const r=d.range;
      if(typeof v!=='number'||!Number.isFinite(v)||(r&&(v<r.min||v>r.max||Math.abs((v-r.min)/r.step-Math.round((v-r.min)/r.step))>1e-7)))throw this.error('Invalid',key);
    }
    if(d.choices){
      const choices=typeof d.choices==='function'?d.choices():d.choices;
      const templates=same(this.values.shieldTemplates,this.baseline.shieldTemplates)
        ? this.adapter.get('shieldTemplates') : this.values.shieldTemplates;
      const valid=key==='defaultPreset'&&String(v).startsWith('template:')
        ? templates?.some(t=>`template:${t.id}`===v) : Object.hasOwn(choices,v);
      if(!valid)throw this.error('Invalid',key);
    }
    if(key==='shieldTemplates'){
      const preset=same(this.values.defaultPreset,this.baseline.defaultPreset)?this.adapter.get('defaultPreset'):this.values.defaultPreset;
      if(String(preset).startsWith('template:')&&!v.some(t=>`template:${t.id}`===preset))throw this.error('Conflict','defaultPreset');
    }
  }
  async save(){
    if(this.saving)throw this.error('Busy','');
    this.saving=true;
    try {
      const changes=this.changes;
      // Проверяем всю пачку до первой записи; чужие несвязанные настройки не перезаписываем.
      for(const key of changes){this.validate(key);const live=this.adapter.get(key);
        if(!same(live,this.baseline[key])&&!same(live,this.values[key]))throw this.error('Conflict',key);}
      const priority=key=>key==='shieldTemplates'?-2:key==='blacklistDisplay'?-1:0;
      changes.sort((a,b)=>priority(a)-priority(b));
      for(const key of changes){
        this.validate(key);
        const live=this.adapter.get(key);
        if(!same(live,this.baseline[key])&&!same(live,this.values[key]))throw this.error('Conflict',key);
        if(!same(live,this.values[key]))await this.adapter.set(key,copy(this.values[key]));
        // При ошибке последующей записи уже записанные параметры не считаем несохранёнными.
        this.baseline[key]=copy(this.values[key]);
      }
    } finally {this.saving=false;}
  }
}

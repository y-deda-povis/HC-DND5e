// Коллекции отображаются в группах, но не входят в список сбрасываемых параметров.
export const SETTINGS_SECTIONS = [
  {id:'main',icon:'fa-shield',groups:[
    {id:'preset',keys:['settingsPreset']},
    {id:'general',keys:['enabled','defaultShieldBlockPlayersOnly','blockResource']},
    {id:'prompt',keys:['promptMode','promptRecipient','blockTimeout','showIncomingDamage','hardnessRollMode']}]},
  {id:'rules',icon:'fa-shield-halved',groups:[
    {id:'attacks',keys:['defaultBlockRanged','defaultBlockSpellAttacks','defaultMeleeOnly','requireMagicalShield','defaultMagicalSpellBlock']},
    {id:'blacklist',collection:'blacklist',keys:[]}]},
  {id:'shields',icon:'fa-layer-group',groups:[
    {id:'defaults',keys:['defaultPreset','defaultHardness','defaultHP','defaultBTPercent']},
    {id:'templates',collection:'templates',keys:[]},
    {id:'durability',keys:['allowBrokenBlock','autoUnequipBroken','autoUnequipDestroyed']},
    {id:'repair',keys:['repairDestroyed','reequipAfterRepair','reequipAfterDestroyedRepair']},
    {id:'armor',keys:['acIntegration','shieldACDegradation']},
    {id:'access',keys:['allowPlayerConfiguration']}]},
  {id:'cover',icon:'fa-person-shelter',groups:[
    {id:'coverRules',keys:['towerCoverEnabled','coverActionCost','towerCoverCancelOnMove']},
    {id:'coverBonuses',keys:['towerCoverBonus','towerCoverDexSaveBonus']}]},
  {id:'chat',icon:'fa-comment-dots',groups:[{id:'chat',keys:['createChatCards','chatCardLayout','chatCardTheme']}]},
  {id:'sound',icon:'fa-volume-high',groups:[
    {id:'damage',keys:['damageSoundEnabled','damageSound','damageSoundVolume']},
    {id:'break',keys:['breakSoundEnabled','breakSound','breakSoundVolume']},
    {id:'destroy',keys:['destroySoundEnabled','destroySound','destroySoundVolume']}]},
  {id:'integrations',icon:'fa-puzzle-piece',groups:[
    {id:'midi',keys:['midiIntegration','syncMidiReaction']},
    {id:'diagnostics',keys:['debugLogging']}]}
];
export const COLLECTION_KEYS = ['shieldTemplates','blacklistDisplay','blacklist'];
export const SETTING_KEYS = [...SETTINGS_SECTIONS.flatMap(s=>s.groups.flatMap(g=>g.keys)),...COLLECTION_KEYS];
const copy = value => structuredClone(value);
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const PRESET_KEY = 'settingsPreset';
// Значения согласованного шаблона независимы от исходных настроек мира.
const INTENDED_SETTINGS = {
  enabled: true,
  defaultShieldBlockPlayersOnly: true,
  promptMode: 'ask',
  promptRecipient: 'owner',
  allowPlayerConfiguration: false,
  blockResource: 'reaction',
  defaultBlockRanged: true,
  defaultBlockSpellAttacks: true,
  defaultMeleeOnly: false,
  requireMagicalShield: true,
  defaultMagicalSpellBlock: true,
  blockTimeout: 15,
  showIncomingDamage: false,
  createChatCards: true,
  chatCardLayout: 'l',
  chatCardTheme: 'dark',
  defaultPreset: 'auto',
  defaultHardness: 5,
  defaultHP: 20,
  defaultBTPercent: 50,
  hardnessRollMode: 'chat',
  allowBrokenBlock: true,
  autoUnequipBroken: false,
  autoUnequipDestroyed: true,
  reequipAfterRepair: true,
  repairDestroyed: true,
  reequipAfterDestroyedRepair: true,
  acIntegration: 'sync',
  shieldACDegradation: 'off',
  towerCoverEnabled: true,
  towerCoverCancelOnMove: true,
  towerCoverBonus: 2,
  towerCoverDexSaveBonus: 2,
  coverActionCost: 'action',
  damageSoundEnabled: false,
  damageSound: '',
  damageSoundVolume: 0.5,
  breakSoundEnabled: false,
  breakSound: '',
  breakSoundVolume: 0.5,
  destroySoundEnabled: false,
  destroySound: '',
  destroySoundVolume: 0.5,
  midiIntegration: true,
  syncMidiReaction: true
};
export class SettingsDraft {
  constructor(registry,adapter) {
    this.registry=registry;this.adapter=adapter;this.baseline={};this.values={};this.saving=false;
    for(const key of SETTING_KEYS) {
      const definition=registry.get(key);
      if(definition && this.canEdit(key))this.values[key]=copy(this.baseline[key]=copy(adapter.get(key)));
    }
    if(this.values[PRESET_KEY]==='intended'&&this.presetKeys.some(key=>!same(this.values[key],INTENDED_SETTINGS[key])))
      this.values[PRESET_KEY]='custom';
  }
  canEdit(key) {const d=this.registry.get(key);return Boolean(d && (d.scope==='client'||this.adapter.isGM()));}
  get changes(){return Object.keys(this.values).filter(key=>!same(this.values[key],this.baseline[key]));}
  get presetKeys(){
    return Object.keys(INTENDED_SETTINGS).filter(key=>Object.hasOwn(this.values,key)&&this.registry.get(key).scope==='world');
  }
  set(key,value){
    if(!(key in this.values)||!this.canEdit(key))throw this.error('Permission',key);
    if(this.saving)throw this.error('Busy',key);
    if(same(value,this.values[key]))return;
    this.values[key]=copy(value);
    if(key===PRESET_KEY&&value==='intended'){
      for(const setting of this.presetKeys)this.values[setting]=INTENDED_SETTINGS[setting];
    }else if(this.values[PRESET_KEY]==='intended'&&this.presetKeys.includes(key)){
      this.values[PRESET_KEY]='custom';
    }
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
      const priority=key=>key==='shieldTemplates'?-2:key==='blacklistDisplay'?-1:key===PRESET_KEY?1:0;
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

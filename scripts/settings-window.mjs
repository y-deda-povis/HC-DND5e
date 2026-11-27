import {SettingsDraft, SETTINGS_SECTIONS, SETTING_KEYS} from './settings-model.mjs';

const ID='hc-dnd5e';
const text=(key,data)=>data?game.i18n.format(`${ID}.${key}`,data):game.i18n.localize(`${ID}.${key}`);
const normalize=value=>String(value??'').toLocaleLowerCase().replaceAll('ё','е').trim();

export function createSettingsWindowClass({TemplateEditor,BlacklistEditor}) {
  const {ApplicationV2,HandlebarsApplicationMixin,DialogV2}=foundry.applications.api;
  return class ShieldSettings extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS={
      id:`${ID}-settings`,tag:'form',classes:[`${ID}-settings`],
      window:{title:`${ID}.SettingsUI.Title`,resizable:true,icon:'fa-solid fa-shield-halved'},
      position:{width:870,height:690},form:{closeOnSubmit:false,submitOnChange:false,handler:async function(){await this.saveDraft();}}
    };
    static PARTS={body:{template:`modules/${ID}/templates/settings-window.hbs`,scrollable:['.shield-settings-main']}};
    constructor(options={}) {
      super(options);
      const registry=new Map(SETTING_KEYS.map(k=>[k,game.settings.settings.get(`${ID}.${k}`)]).filter(([,d])=>d));
      this.draft=new SettingsDraft(registry,{isGM:()=>game.user.isGM,get:k=>game.settings.get(ID,k),set:(k,v)=>game.settings.set(ID,k,v)});
      this.active=game.user.isGM?'main':'integrations';this.query='';this.blacklistQuery='';this.pending=new Set();this.busy=false;this.discard=false;this.closed=false;
      this.entries=(this.draft.values.blacklist??[]).map(value=>BlacklistEditor.createEntry(value,this.draft.values.blacklistDisplay?.[value]));
    }
    async _prepareContext(options) {
      const context=await super._prepareContext(options);
      const sections=SETTINGS_SECTIONS.map(section=>({...section,label:text(`SettingsUI.Sections.${section.id}`),
        description:text(`SettingsUI.Descriptions.${section.id}`),
        groups:section.groups.map(group=>({...group,label:text(`SettingsUI.Groups.${group.id}`),
          templates:group.collection==='templates'&&game.user.isGM,
          blacklist:group.collection==='blacklist'&&game.user.isGM,
          fields:group.keys.filter(key=>key in this.draft.values).map(key=>this.fieldContext(key))
        })).filter(group=>group.fields.length||group.templates||group.blacklist)
      })).filter(section=>section.groups.length);
      for(const section of sections)section.resettable=section.groups.some(group=>group.fields.length);
      return {...context,sections,gm:game.user.isGM,prefix:ID,ui:Object.fromEntries([
        'Search','ScopeWorld','ScopeClient','SaveHint','Save','Cancel','Reset','Clean','NoResults','TemplatesHint','NewTemplate',
        'EmptyTemplates','Edit','Delete','DraftHint','BlacklistHint','File','Device','Count','Results'
      ].map(key=>[key,text(`SettingsUI.${key}`)])),
        blacklist:Object.fromEntries(['Search','Method','ByName','ByReference','AddPlaceholder','Add','DropHere','Name','Delete','Help','Hint'].map(key=>[key,text(`Blacklist.${key}`)]))};
    }
    fieldContext(key) {
      const d=this.draft.registry.get(key),value=this.draft.values[key];
      let choices=typeof d.choices==='function'?d.choices():d.choices;
      if(key==='defaultPreset')choices={...Object.fromEntries(Object.entries(choices).filter(([k])=>!k.startsWith('template:'))),
        ...Object.fromEntries((this.draft.values.shieldTemplates??[]).map(t=>[`template:${t.id}`,t.name]))};
      // Недоступный профиль показываем без подмены: до осознанного выбора он сохраняется.
      if(choices&&!Object.hasOwn(choices,value))choices={...choices,[value]:`${text('SettingsUI.Unavailable')} (${value})`};
      return {key,id:`${ID}-setting-${key}`,name:game.i18n.localize(d.name),hint:game.i18n.localize(d.hint),value,
        boolean:d.type.name==='Boolean',number:d.type.name==='Number',file:Boolean(d.filePicker),client:d.scope==='client',
        // init может зарегистрировать ключи до загрузки переводов; переводим при показе окна.
        // Пользовательское имя шаблона остаётся буквальным текстом, даже если похоже на ключ.
        range:d.range,options:choices?Object.entries(choices).map(([v,label])=>({value:v,
          label:key==='defaultPreset'&&v.startsWith('template:')?label:game.i18n.localize(label),selected:v===value})):null};
    }
    _onRender(context,options) {
      super._onRender(context,options);
      // Валидация модели может раскрыть скрытую секцию; браузер не должен блокировать submit раньше неё.
      this.element.noValidate=true;
      const root=this.element.querySelector('.shield-settings-layout');
      if(!root)return;
      root.querySelector('[data-settings-search]').value=this.query;
      root.querySelector('[data-settings-search]').addEventListener('input',event=>{this.query=event.target.value;this.filter();});
      root.addEventListener('input',event=>{const input=event.target.closest('[data-setting]');if(input)this.readInput(input);});
      root.addEventListener('change',event=>{const input=event.target.closest('[data-setting]');if(input)this.readInput(input);});
      root.addEventListener('click',event=>{const button=event.target.closest('button');if(button)this.onButton(button).catch(error=>this.showError(error));});
      root.addEventListener('keydown',event=>{
        if(event.key==='Enter'&&event.target.matches('input:not([type=checkbox])')){
          event.preventDefault();if(event.target.matches('[name=blacklistValue]'))this.addTypedEntry();
        }
      });
      const blacklist=root.querySelector('[data-blacklist-panel]');
      if(blacklist){
        blacklist.querySelector('[name=blacklistSearch]').value=this.blacklistQuery;
        blacklist.querySelector('[name=blacklistSearch]').addEventListener('input',event=>{this.blacklistQuery=event.target.value;this.refreshBlacklist();});
        blacklist.addEventListener('dragover',event=>{event.preventDefault();blacklist.classList.add('drag-over');});
        blacklist.addEventListener('dragleave',()=>blacklist.classList.remove('drag-over'));
        blacklist.addEventListener('drop',event=>{blacklist.classList.remove('drag-over');if(!this.busy)this.track(BlacklistEditor.drop(event,entry=>this.addEntry(entry)));});
      }
      this.refreshTemplates();this.refreshBlacklist();this.filter();this.updateStatus();
      if(!this.metadataLoaded&&blacklist){
        this.metadataLoaded=true;
        // Подписи старых UUID загружаем только для показа, без автоматической записи настроек.
        this.track(Promise.all(this.entries.map(entry=>BlacklistEditor.resolveEntry(entry))).then(()=>{
          if(!this.closed){this.refreshBlacklist();this.filter();}
        }));
      }
    }
    readInput(input){
      if(this.busy)return;
      const value=input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?'':Number(input.value)):input.value;
      const key=input.dataset.setting;
      try{
        const previous=this.draft.values.settingsPreset;
        this.draft.set(key,value);
        if(key==='settingsPreset'&&value==='intended'&&previous!==value)void this.render({force:true}).catch(error=>this.showError(error));
        else this.updateStatus();
      }catch(error){this.showError(error);}
    }
    filter(){
      const root=this.element,q=normalize(this.query);let matches=0;
      root.querySelectorAll('[data-section-panel]').forEach(panel=>{
        let visibleRows=0;
        panel.querySelectorAll('[data-settings-card]').forEach(card=>{
          const rows=[...card.querySelectorAll('[data-setting-row]')];
          if(!rows.length){card.hidden=Boolean(q&&!normalize(card.textContent).includes(q));if(!card.hidden){visibleRows++;matches++;}return;}
          const headings=panel.querySelector('h2').textContent+' '+card.querySelector('h3').textContent;
          for(const row of rows){row.hidden=Boolean(q&&!normalize(headings+' '+row.textContent).includes(q));if(!row.hidden){visibleRows++;matches++;}}
          card.hidden=rows.every(row=>row.hidden);
        });
        panel.hidden=q?!visibleRows:panel.dataset.sectionPanel!==this.active;
        const reset=panel.querySelector('[data-reset]');if(reset)reset.hidden=Boolean(q);
      });
      root.querySelectorAll('[data-section]').forEach(button=>{const selected=!q&&button.dataset.section===this.active;button.classList.toggle('active',selected);button.setAttribute('aria-current',selected?'page':'false');});
      const visible=[...root.querySelectorAll('[data-section-panel]')].some(panel=>!panel.hidden);
      root.querySelector('[data-no-results]').hidden=visible;
      const count=root.querySelector('[data-search-count]');count.hidden=!q;count.textContent=text('SettingsUI.SearchCount',{count:matches});
    }
    async onButton(button){
      if(this.busy)return;
      if(button.dataset.section){this.active=button.dataset.section;this.query='';this.element.querySelector('[data-settings-search]').value='';this.filter();this.element.querySelector('.shield-settings-main').scrollTop=0;}
      if(button.dataset.reset){this.draft.reset(button.dataset.reset);await this.render({force:true});}
      if(button.hasAttribute('data-cancel'))await this.close();
      if(button.dataset.file)await this.pickFile(button.dataset.file);
      if(button.hasAttribute('data-template-new'))await this.editTemplate();
      if(button.dataset.templateEdit)await this.editTemplate(button.dataset.templateEdit);
      if(button.dataset.templateDelete)await this.deleteTemplate(button.dataset.templateDelete);
      if(button.hasAttribute('data-blacklist-add'))this.addTypedEntry();
      if(button.dataset.blacklistRemove){this.entries=this.entries.filter(e=>e.value!==button.dataset.blacklistRemove);this.syncBlacklist();}
    }
    updateStatus(){
      if(!this.element)return;
      // Две служебные записи блэклиста показываем как одно логическое изменение.
      const changes=this.draft.changes;const count=changes.filter(k=>k!=='blacklistDisplay').length+(changes.includes('blacklistDisplay')&&!changes.includes('blacklist')?1:0);
      const status=this.element.querySelector('[data-draft-status]');if(status)status.textContent=this.busy?text('SettingsUI.Working'):count?text('SettingsUI.Dirty',{count}):text('SettingsUI.Clean');
      const preset=this.element.querySelector('[data-setting="settingsPreset"]');
      if(preset&&preset.value!==this.draft.values.settingsPreset)
        Array.from(preset.options).find(option=>option.value===this.draft.values.settingsPreset).selected=true;
      this.element.querySelectorAll('input,select,button').forEach(el=>el.disabled=this.busy);
      const save=this.element.querySelector('[data-save]');if(save)save.disabled=this.busy||!count||this.pending.size>0;
    }
    async saveDraft(){
      if(this.busy||this.closed)return;
      this.busy=true;this.updateStatus();
      try{
        await Promise.all([...this.pending]);await this.draft.save();
        ui.notifications.info(text('SettingsUI.Saved'));
      }catch(error){this.showError(error);}
      finally{this.busy=false;this.updateStatus();}
    }
    showError(error){
      const key=error.key,name=this.draft.registry.get(key)?.name??key;
      const known=['Invalid','Permission','Conflict','Busy'].includes(error.code);
      ui.notifications.error(text(`SettingsUI.${known?error.code:'SaveError'}`,{name,message:error.message}));
      if(error.code==='Invalid'&&key){
        const section=SETTINGS_SECTIONS.find(s=>s.groups.some(g=>g.keys.includes(key)));
        if(section){this.active=section.id;this.query='';this.element.querySelector('[data-settings-search]').value='';this.filter();
          // После finally сохраняющего обработчика поля снова доступны для фокуса.
          setTimeout(()=>{const input=this.element?.querySelector(`[data-setting="${key}"]`);input?.focus();input?.scrollIntoView?.({block:'nearest'});},0);
        }
      }
    }
    async close(options={}){
      if(this.busy)return this;
      if(!this.discard&&(this.draft.changes.length||this.pending.size)){
        if(!await DialogV2.confirm({window:{title:text('SettingsUI.UnsavedTitle')},content:`<p>${text('SettingsUI.Unsaved')}</p>`,rejectClose:false}))return this;
      }
      this.closed=true;return super.close(options);
    }
    async pickFile(key){
      new foundry.applications.apps.FilePicker({type:'audio',current:String(this.draft.values[key]??''),callback:path=>{
        if(this.closed||this.busy)return;this.draft.set(key,path);const input=this.element.querySelector(`[data-setting="${key}"]`);if(input)input.value=path;this.updateStatus();
      }}).render({force:true});
    }
    async editTemplate(id){
      if(!game.user.isGM)return;
      this.busy=true;this.updateStatus();
      try{
        const template=await TemplateEditor.editDraft(id,structuredClone(this.draft.values.shieldTemplates),{
          blockRanged:this.draft.values.defaultBlockRanged,blockSpellAttacks:this.draft.values.defaultBlockSpellAttacks,meleeOnly:this.draft.values.defaultMeleeOnly
        });
        if(template&&!this.closed)this.draft.set('shieldTemplates',[...this.draft.values.shieldTemplates.filter(e=>e.id!==template.id),template]);
      }finally{this.busy=false;await this.render({force:true});}
    }
    async deleteTemplate(id){
      if(!game.user.isGM||this.busy||this.closed)return;
      this.busy=true;this.updateStatus();
      try{
        if(!await DialogV2.confirm({window:{title:text('Templates.Title')},content:`<p>${text('Templates.ConfirmDelete')}</p>`,rejectClose:false})||this.closed)return;
        this.draft.set('shieldTemplates',this.draft.values.shieldTemplates.filter(e=>e.id!==id));
        if(this.draft.values.defaultPreset===`template:${id}`)this.draft.set('defaultPreset','custom');
      }finally{this.busy=false;if(!this.closed)await this.render({force:true});}
    }
    refreshTemplates(){
      const list=this.element?.querySelector('[data-template-list]');if(!list)return;
      list.replaceChildren();
      for(const entry of this.draft.values.shieldTemplates??[]){
        const row=document.createElement('div');row.className='shield-template-row';
        const name=document.createElement('span');name.textContent=entry.name;row.append(name);
        for(const [key,label,icon] of [['templateEdit','Edit','fa-pen'],['templateDelete','Delete','fa-trash']]){
          const button=document.createElement('button');button.type='button';button.dataset[key]=entry.id;button.title=text(`SettingsUI.${label}`);button.setAttribute('aria-label',`${button.title}: ${entry.name}`);
          const i=document.createElement('i');i.className=`fa-solid ${icon}`;i.setAttribute('aria-hidden','true');button.append(i);row.append(button);
        }
        list.append(row);
      }
      if(!list.children.length){const p=document.createElement('p');p.className='shield-hint';p.textContent=text('SettingsUI.EmptyTemplates');list.append(p);}
    }
    track(promise){
      this.pending.add(promise);this.updateStatus();
      void promise.catch(error=>this.showError(error)).finally(()=>{this.pending.delete(promise);if(!this.closed)this.updateStatus();});
    }
    addEntry(entry){
      if(this.closed||!game.user.isGM)return;
      const duplicate=this.entries.find(e=>e.value===entry.value||(e.kind==='name'&&entry.kind==='name'&&normalize(e.value)===normalize(entry.value)));
      if(duplicate){if(entry.kind!=='name')Object.assign(duplicate,entry);}else this.entries.push(entry);
      this.syncBlacklist();
    }
    addTypedEntry(){
      if(this.busy||!game.user.isGM)return;
      const input=this.element.querySelector('[name=blacklistValue]'),value=input.value.trim();if(!value)return;
      const kind=this.element.querySelector('[name=blacklistKind]').value;
      const entry=BlacklistEditor.createEntry(value,{kind:kind==='name'?'name':value.includes('.')?'uuid':'id'});
      this.addEntry(entry);input.value='';
      this.track(BlacklistEditor.resolveEntry(entry).then(()=>{if(!this.closed){const current=this.entries.find(e=>e.value===entry.value);if(current)Object.assign(current,entry);this.syncBlacklist();}}));
    }
    syncBlacklist(){
      if(this.closed)return;
      this.draft.set('blacklist',this.entries.map(e=>e.value));
      this.draft.set('blacklistDisplay',Object.fromEntries(this.entries.map(({value,...display})=>[value,display])));
      this.refreshBlacklist();this.updateStatus();
    }
    refreshBlacklist(){
      const root=this.element?.querySelector('[data-blacklist-panel]');if(!root)return;
      const view=BlacklistEditor.rows(this.entries,this.blacklistQuery);root.querySelector('[data-blacklist-rows]').innerHTML=view.html;
      root.querySelector('[data-blacklist-count]').textContent=text('Blacklist.Count',{shown:view.count,total:this.entries.length});
    }
  };
}

export function registerSettingsWindow(){
  const menus=game.settings.menus;
  const TemplateEditor=menus.get(`${ID}.templateManager`)?.type,BlacklistEditor=menus.get(`${ID}.blacklistManager`)?.type;
  if(!TemplateEditor||!BlacklistEditor)return;
  const Type=createSettingsWindowClass({TemplateEditor,BlacklistEditor});
  game.settings.registerMenu(ID,'settingsWindow',{name:text('SettingsUI.Title'),label:text('SettingsUI.Open'),hint:text('SettingsUI.MenuHint'),icon:'fa-solid fa-shield-halved',type:Type,restricted:false});
  for(const key of SETTING_KEYS){const definition=game.settings.settings.get(`${ID}.${key}`);if(definition)definition.config=false;}
  menus.delete(`${ID}.templateManager`);menus.delete(`${ID}.blacklistManager`);
}
globalThis.Hooks?.once('setup',registerSettingsWindow);

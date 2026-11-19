import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import Handlebars from 'handlebars';
import {parseHTML} from 'linkedom';
import {createSettingsWindowClass,registerSettingsWindow} from '../../scripts/settings-window.mjs';
import {SETTING_KEYS} from '../../scripts/settings-model.mjs';
const ID='pf2e-shield-action-mechanic-from-dnd',base=new URL('../../',import.meta.url);
const main=readFileSync(new URL('scripts/shield-mechanic.mjs',base),'utf8');
Handlebars.registerHelper('checked',v=>v?'checked':'');
const template=Handlebars.compile(readFileSync(new URL('templates/settings-window.hbs',base),'utf8'));

export function fixture({gm=true,language='ru',deferredLocalization=false}={}){
 const {document,window}=parseHTML('<html><body></body></html>');
 const strings=JSON.parse(readFileSync(new URL(`lang/${language}.json`,base),'utf8'));
 let translationsReady=!deferredLocalization;
 const localize=key=>translationsReady?(key.split('.').reduce((v,k)=>v?.[k],strings)??key):key;
 const values={},registry=new Map(),menus=new Map(),hooks=new Map(),writes=[],notifications=[];
 const game={user:{isGM:gm},i18n:{localize,format:(key,data)=>localize(key).replace(/\{(\w+)\}/g,(_,k)=>data[k])},
  settings:{settings:registry,menus,register:(_id,k,d)=>{registry.set(`${ID}.${k}`,d);values[k]=structuredClone(d.default);},registerMenu:(_id,k,d)=>menus.set(`${ID}.${k}`,d),get:(_id,k)=>values[k],set:async(_id,k,v)=>{writes.push(k);values[k]=structuredClone(v);}}};
 let confirmation=true,dialogAnswer=null,picked=null;
 class Dialog {static confirm=async()=>confirmation;static wait=async()=>dialogAnswer;}
 class App {
  constructor(){this.element=document.createElement('form');this.element.className=`application ${ID}-settings`;this.element.reportValidity=()=>true;document.body.append(this.element);this.element.addEventListener('submit',e=>{e.preventDefault();this.saveDraft();});}
  async _prepareContext(){return {};}_onRender(){}
  async render(){this.element.innerHTML='<div class="window-content">'+template(await this._prepareContext({}))+'</div>';this._onRender({},{});return this;}
  async close(){this.element.remove();return this;}
 }
 const foundry={applications:{api:{ApplicationV2:App,HandlebarsApplicationMixin:x=>x,DialogV2:Dialog},apps:{FilePicker:class{constructor(options){picked=options;}render(){}}}},utils:{randomID:()=> 'newTemplate'}};
 const ui={notifications:{error:msg=>notifications.push(msg),info:msg=>notifications.push(msg),warn:msg=>notifications.push(msg)}};
 const context=vm.createContext({console,game,foundry,ui,Hooks:{once:(k,fn)=>hooks.set(k,fn),on:()=>{}},CONFIG:{Item:{documentClass:{fromDropData:async data=>data.item}}}});
 vm.runInContext(main,context);hooks.get('init')();
 translationsReady=true;
 Object.assign(globalThis,{game,foundry,ui,document});
 const Type=createSettingsWindowClass({TemplateEditor:menus.get(`${ID}.templateManager`).type,BlacklistEditor:menus.get(`${ID}.blacklistManager`).type});
 const app=new Type();
 return {app,values,writes,game,document,window,registry,menus,notifications,context,confirm:v=>confirmation=v,dialog:v=>dialogAnswer=v,picker:()=>picked,template};
}

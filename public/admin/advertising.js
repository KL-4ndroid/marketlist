import {createBannerEditor} from './banner-editor.js';
// Read the latest saved settings; never overwrite another administrator's changes.
export async function disableLatestAdvertising(request,api='/api/v1/admin/advertising'){
 const latest=await request(api);
 if(!latest||typeof latest.revision!=='string'||!/^\d+$/.test(latest.revision)||!latest.settings||typeof latest.settings.enabled!=='boolean')throw Error('廣告設定回應不完整');
 if(!latest.settings.enabled)return latest;
 return request(api,{method:'POST',body:{expectedRevision:latest.revision,settings:{...latest.settings,enabled:false}}});
}
// Confirm the actual parsed destination, not the advertiser's display name.
export function destinationConfirmation(settings){
 const rows=[...(settings.partners||[]).map(p=>({label:'合作',url:p.url})),...(settings.banners||[]).filter(b=>b.url).map(b=>({label:'圖片廣告',url:b.url}))];
 return rows.map(({label,url})=>{
  let u;try{u=new URL(url)}catch{throw Error('請確認公開 HTTPS 推廣網址')}
  if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('請確認公開 HTTPS 推廣網址（不得含帳密或非預設連接埠）');
  return label+'：'+u.hostname+'\n'+u.href;
 }).join('\n\n');
}
// Advertising form uses the existing memory-only administrator request and session.
export function createAdvertisingPanel({request,run}){
 const $=id=>document.getElementById(id);
 const form=$('adsForm'),list=$('adsPartners'),fields=$('adsFields');
 const toggles={enabled:'adsEnabled',googleEnabled:'adsGoogleEnabled',googleReady:'adsGoogleReady',cmpReady:'adsCmpReady',privacyReady:'adsPrivacyReady'};
 const texts={googleClient:'adsClient',homeSlot:'adsHomeSlot',marketsSlot:'adsMarketsSlot',operator:'adsOperator',contact:'adsContact'};
 const api='/api/v1/admin/advertising';
 let record=null,serial=0,dirty=false;
 const banners=createBannerEditor({request,run,onDirty:()=>{dirty=true}});
 const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
 const announce=s=>{$('adsStatus').textContent=s};
 const value=(s)=>typeof s==='string'?s:'';
 function sync(){ $('adsAdd').disabled=list.children.length>=12; }
 function row(p={}){
  const box=el('fieldset');box.className='ads-partner';
  const legend=el('legend','合作廣告');box.append(legend);
  function field(label,key,type,options){
   const wrap=el('label',label),input=el(options?'select':'input');
   if(options){for(const [v,t] of options){const opt=el('option',t);opt.value=v;input.append(opt)}}
   else input.type=type;
   input.dataset.field=key;
   if(type==='checkbox'){wrap.className='ads-check';input.checked=p[key]!==false;wrap.prepend(input)}
   else{input.value=value(p[key])||(options?options[0][0]:'');wrap.append(input)}
   if(key==='title')input.maxLength=80;
   if(key==='url')input.maxLength=2048;
   if(['title','url','until'].includes(key))input.required=true;
   box.append(wrap);
  }
  field('啟用此合作','enabled','checkbox');
  field('供應商','provider','', [['shopee','蝦皮'],['ichannels','iChannels 通路王'],['sponsor','品牌贊助']]);
  field('合作名稱','title','text');field('公開 HTTPS 推廣網址','url','url');
  field('顯示頁面','placement','',[['home','首頁'],['markets','找市集'],['detail','市集詳情'],['calendar','行事曆']]);
  field('開始日期（可留空）','from','date');field('結束日期（台灣時間）','until','date');
  const remove=el('button','移除此合作');remove.type='button';remove.className='secondary';
  remove.addEventListener('click',()=>{box.remove();dirty=true;sync();$('adsAdd').focus()});box.append(remove);
  list.append(box);sync();return box;
 }
 function paint(r){
  if(!r||typeof r.revision!=='string'||!r.settings)throw Error('廣告設定回應不完整');
  record=r;dirty=false;
  for(const [k,id] of Object.entries(toggles))$(id).checked=r.settings[k]===true;
  for(const [k,id] of Object.entries(texts))$(id).value=value(r.settings[k]);
  list.replaceChildren();for(const p of r.settings.partners||[])row(p);
  banners.paint(r.settings.banners,r.bannerAssetsReady);
  form.hidden=false;sync();
  $('adsGoogleSafety').hidden=false;
  const history=$('adsHistory');history.replaceChildren();for(const a of r.history||[]){const at=Date.parse(a.changedAt);history.append(el('p','版本 '+a.revision+' · '+(Number.isFinite(at)?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'}).format(new Date(at)):'時間未提供')+' · 全站 '+(a.enabled?'啟用':'停用')+' · AdSense 設定：'+(a.googleEnabled?'開啟':'關閉')+' · 合作 '+a.partnerCount+' 筆'))}if(!history.children.length)history.append(el('p','尚無修改紀錄。'));
  announce('設定版本 '+r.revision+' · '+(r.production?'正式環境':'非正式環境')+' · '+(r.indexEnabled?'索引已開放':'索引尚未開放')+' · '+(r.publicEnabled?'合作連結投放總開關條件已滿足，Google 投放仍受安全鎖限制':'公開廣告停用')+(r.updatedAt?' · 更新 '+r.updatedAt:''));
 }
 function clear(){
  serial++;record=null;dirty=false;banners.clear();form.reset();$('adsHistory').replaceChildren();$('adsHistory').append(el('p','尚未讀取。'));list.replaceChildren();form.hidden=true;fields.disabled=false;$('adsLoad').disabled=false;$('adsSave').disabled=false;$('adsDisable').disabled=false;announce('尚未讀取廣告設定。');
 }
 function collect(){
  const d={};for(const [k,id] of Object.entries(toggles))d[k]=$(id).checked;
  for(const [k,id] of Object.entries(texts))d[k]=$(id).value.trim();
  d.partners=[...list.children].map(box=>{const p={};for(const input of box.querySelectorAll('[data-field]')){const k=input.dataset.field;if(k==='from'&&!input.value)continue;p[k]=input.type==='checkbox'?input.checked:input.value.trim()}return p});
  d.banners=banners.collect();
  return d;
 }
 async function perform(action){
  const n=++serial;fields.disabled=true;$('adsLoad').disabled=true;$('adsSave').disabled=true;$('adsDisable').disabled=true;
  try{const result=await action();if(n===serial)paint(result)}
  catch(e){if(n===serial&&e.name!=='AbortError')announce('操作未確認：'+e.message+'。保留目前輸入，請先確認設定版本再重試。');if(e.name==='AbortError')throw e}
  finally{if(n===serial){fields.disabled=false;$('adsLoad').disabled=false;$('adsSave').disabled=false;$('adsDisable').disabled=false;sync()}}
 }
 $('adsLoad').addEventListener('click',()=>run(async()=>{if(dirty&&!confirm('重新讀取會捨棄尚未儲存的廣告修改，確定？'))return;await perform(()=>request(api))}));
 $('adsAdd').addEventListener('click',()=>{if(list.children.length>=12)return;dirty=true;row().querySelector('[data-field="provider"]').focus()});
 form.addEventListener('input',()=>{dirty=true});
 form.addEventListener('submit',e=>{e.preventDefault();run(async()=>{
  if(!record)return;let settings,destinations;try{settings=collect();destinations=destinationConfirmation(settings)}catch(e){announce(e.message);return}
  if(!confirm((settings.enabled?'確認儲存並允許符合條件的自營廣告與合作連結投放？':'確認儲存廣告設定（總開關關閉）？')+'\nGoogle 實際投放仍受安全鎖阻擋。'+(destinations?'\n\n請核對以下目的地網址（未驗證轉址或網站可信度）：\n'+destinations:'')))return;
  await perform(()=>request(api,{method:'POST',body:{expectedRevision:record.revision,settings}}));
 })});
 $('adsDisable').addEventListener('click',()=>run(async()=>{
  if(!record||!confirm('停用全部廣告？保留已儲存設定；尚未儲存的表單修改將捨棄。'))return;
  await perform(()=>disableLatestAdvertising(request,api));
 }));
 return {clear};
}

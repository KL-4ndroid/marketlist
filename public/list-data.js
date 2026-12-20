import {dailyMin,feeText,matchesSession,money} from './data.js';
export const FEE_OPTIONS=[['','不限'],['free','免費（每日）'],['0-500','NT$500 以下／日'],['500-1000','NT$500–1,000／日'],['1000-1500','NT$1,000–1,500／日'],['1500-2000','NT$1,500–2,000／日'],['2000-99999999','NT$2,000 以上／日'],['budget','自訂每日預算'],['unknown','攤費未公開'],['login','登入後查看']];
export const SORT_OPTIONS=[['date','活動日期近至遠'],['deadline','報名截止近至遠'],['feeAsc','每日攤費低至高'],['feeDesc','每日攤費高至低'],['checked','最近查核']];
export function matchingDates(event,params,now=new Date()){
 return [...new Set(event.sessions.filter(s=>matchesSession(event,s,params,now)).map(s=>s.date))].sort();
}
export function listingFee(event){
 const min=dailyMin(event),full=feeText(event);
 return {main:full,daily:min,comparison:min===null?'不納入每日攤費排序比較':'排序依據：'+money(min)+'／日'};
}
export function filterRows(params,labels,statusLabels){
 const keys={q:'關鍵字',region:'地區',city:'縣市',category:'活動類型',eligible:'可報名品類',status:'狀態',from:'起日',to:'迄日',fee:'攤費',max:'每日預算',days:'營業日數',hideExpired:'報名期限'};
 return [...params].filter(([k,v])=>keys[k]&&v&&!(k==='status'&&v==='all')&&!(k==='max'&&params.get('fee')!=='budget')).map(([key,value])=>{
 let label=value;
 if(key==='region')label=labels.regions[value]||value;
 if(key==='category'||key==='eligible')label=labels.categories[value]||value;
 if(key==='status')label=value==='all'?'全部狀態':value==='soon'?'即將截止':statusLabels[value]||value;
 if(key==='hideExpired')label=value==='1'?'隱藏報名已過期':'包含報名已過期';
 if(key==='fee')label=new Map(FEE_OPTIONS).get(value)||value;
 if(key==='days')label=value==='4+'?'四日以上':value+' 日';
 if(key==='max')label='NT$'+value;
 return {key,value,text:keys[key]+'：'+label};
 });
}
export function draftParams(entries,current){
 const next=new URLSearchParams();
 for(const [k,v] of entries)if(String(v).trim()&&!(k==='status'&&v==='all'))next.append(k,String(v).trim());
 if(!next.has('hideExpired'))next.set('hideExpired','0');
 if(next.get('fee')!=='budget')next.delete('max');
 for(const k of ['sort','view'])if(current.get(k))next.set(k,current.get(k));
 return next;
}

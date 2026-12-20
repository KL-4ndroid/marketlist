import {eventState,nextDeadline,todayTW,addDays,sessionState} from './data.js';
export const STAGES=[['interested','有興趣'],['planning','預留日期／準備報名'],['applied','已報名'],['confirmed','已錄取／確認出攤'],['completed','已完成出攤'],['declined','不參加']];
export const GROUPS=[['','未分類'],['priority','優先考慮'],['compare','比較中'],['later','日後參考']];
export const STORAGE_KEY='market-days:planning:v1';
export function normalizePlan(value){
 const v=value&&typeof value==='object'?value:{};
 // A pre-release reserved value migrates to the existing v1 planning stage.
 const stage=v.stage==='reserved'?'planning':v.stage;
 return {stage:STAGES.some(([k])=>k===stage)?stage:'interested',group:GROUPS.some(([k])=>k===v.group)?v.group:''};
}
export function readPlans(raw){
 const out=new Map();try{const value=JSON.parse(raw||'[]');if(Array.isArray(value))for(const item of value){if(Array.isArray(item)&&typeof item[0]==='string')out.set(item[0],normalizePlan(item[1]))}}catch{}return out;
}
export const writePlans=plans=>JSON.stringify([...plans].map(([id,v])=>[id,normalizePlan(v)]));
export function hasPersonalPlan(plan){const v=normalizePlan(plan);return v.stage!=='interested'||!!v.group}
export function savedModel(snapshot,favorites,plans,now=new Date()){
 const byId=new Map(snapshot.events.map(e=>[e.id,e])),today=todayTW(now),last=addDays(today,3);
 return [...favorites].map(id=>{
  const event=byId.get(id)||null,plan=normalizePlan(plans.get(id)),state=event?eventState(event,now):'missing',deadline=event?nextDeadline(event,now):null;
  const urgent=!!deadline&&deadline.slice(0,10)>=today&&deadline.slice(0,10)<=last&&['interested','planning'].includes(plan.stage);
  const nextDate=event?.sessions.filter(s=>sessionState(event,s,now)!=='ended').map(s=>s.date).sort()[0]||null;
  return {id,event,plan,state,deadline,urgent,nextDate};
 });
}
export function savedCounts(rows){return {all:rows.length,urgent:rows.filter(r=>r.urgent).length,applied:rows.filter(r=>r.plan.stage==='applied').length,confirmed:rows.filter(r=>r.plan.stage==='confirmed').length,missing:rows.filter(r=>!r.event).length}}
export function selectSaved(rows,{filter='all',group='',sort='deadline',query=''}={}){
 const q=query.trim().normalize('NFKC').toLowerCase().replaceAll('臺','台');
 return rows.filter(r=>(filter==='all'||(filter==='urgent'?r.urgent:filter==='missing'?!r.event:r.plan.stage===filter))&&(!group||(group==='ungrouped'?!r.plan.group:r.plan.group===group))&&(!q||[r.event?.name,r.event?.location.city,r.event?.organizer,r.id].join(' ').normalize('NFKC').toLowerCase().replaceAll('臺','台').includes(q))).sort((a,b)=>{
 const key=r=>sort==='date'?r.nextDate||'9999':sort==='name'?r.event?.name||r.id:r.deadline||'9999';
 return key(a).localeCompare(key(b),'zh-TW')||a.id.localeCompare(b.id);
 });
}

// Legacy notes are never included in the active plan model. Export and remove only
// after the owner explicitly confirms on the favorites page.
export function legacyNotes(raw){
 const notes=[];try{const rows=JSON.parse(raw||'[]');if(Array.isArray(rows))for(const row of rows)if(Array.isArray(row)&&typeof row[0]==='string'&&typeof row[1]?.note==='string'&&row[1].note.trim())notes.push({marketId:row[0],note:row[1].note})}catch{}return notes;
}
export function mergeLegacyNotes(plans,raw){
 const rows=new Map(JSON.parse(writePlans(plans)));for(const {marketId,note} of legacyNotes(raw)){const plan=rows.get(marketId);if(plan)rows.set(marketId,{...plan,note});else rows.set(marketId,{...normalizePlan(null),note})}return JSON.stringify([...rows]);
}

export function needsUnfavoriteConfirmation(plan,raw,id){return hasPersonalPlan(plan)||legacyNotes(raw).some(n=>n.marketId===id)}

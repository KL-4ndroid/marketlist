import {todayTW,addDays,filterEvents,matchesSession,sessionState,deadline,publicSessionDay,hideExpiredByDefault} from './data.js';
export function validDay(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const t=new Date(value+'T12:00:00+08:00');return Number.isFinite(+t)&&todayTW(t)===value;
}
export function calendarStart(params,now=new Date()){
 const today=todayTW(now),from=params.get('from'),to=params.get('to'),selected=params.get('calDate');
 return validDay(selected)?selected:validDay(from)&&from>today?from:validDay(to)&&to<today?to:today;
}
export function calendarRange(date,mode='month'){
 if(!validDay(date))throw Error('Invalid calendar date');
 const first=date.slice(0,7)+'-01',dow=d=>new Date(d+'T12:00:00+08:00').getUTCDay();
 if(mode==='week'){const start=addDays(date,-dow(date));return {from:start,to:addDays(start,6),leading:0,dates:Array.from({length:7},(_,i)=>addDays(start,i))}}
 const [y,m]=date.split('-').map(Number),n=new Date(Date.UTC(y,m,0)).getUTCDate();
 return {from:first,to:addDays(first,n-1),leading:dow(first),dates:Array.from({length:n},(_,i)=>addDays(first,i))};
}
export function shiftCalendar(date,mode,step){
 if(mode==='week')return addDays(date,step*7);
 const t=new Date(date.slice(0,7)+'-01T12:00:00+08:00');t.setUTCMonth(t.getUTCMonth()+step);
 const first=todayTW(t),r=calendarRange(first);return addDays(first,Math.min(Number(date.slice(-2)),r.dates.length)-1);
}
// Preserve explicit status filters. 'all' includes announcements unless the user hides them.
export function showAnnouncements(params){
 const status=params.get('status')||'all';
 return status==='announced'||(['open','all'].includes(status)&&(params.has('calAnnounced')?params.get('calAnnounced')==='1':status==='all'));
}
export function calendarModel(snapshot,params,{type='event',favorites=new Set(),savedOnly=false,now=new Date()}={}){
 // The existing list applies event-level status. Calendar applies status at the session level.
 const eventParams=new URLSearchParams(params);eventParams.set('status','all');eventParams.set('hideExpired',hideExpiredByDefault(params)?'1':'0');
 const events=filterEvents(snapshot,eventParams,now).filter(e=>!savedOnly||favorites.has(e.id));
 const index=new Map(),undated=new Set();let matchedEvents=0;
 const announcementParams=new URLSearchParams(params);announcementParams.set('status','announced');
 const includeAnnouncements=showAnnouncements(params);
 for(const event of events){
  const announced=event.application.status==='announced';
  if(announced&&!includeAnnouncements)continue;
  const sessions=event.sessions.filter(s=>matchesSession(event,s,announced?announcementParams:params,now));
  if(!sessions.length)continue;
  matchedEvents++;
  for(const s of sessions){
   const at=deadline(event,s),day=type==='deadline'?at?.slice(0,10):publicSessionDay(event,s,now);
   if(!validDay(day)){if(type==='deadline')undated.add(event.id);continue}
   if(!index.has(day))index.set(day,new Map());
   const bucket=index.get(day);
   if(!bucket.has(event.id))bucket.set(event.id,{event,sessions:[],deadlines:[]});
   const row=bucket.get(event.id);row.sessions.push({...s,state:sessionState(event,s,now),deadline:at});
   if(at&&!row.deadlines.includes(at))row.deadlines.push(at);
  }
 }
 for(const [day,bucket] of index){
  const rows=[...bucket.values()];
  for(const row of rows){row.sessions.sort((a,b)=>a.date.localeCompare(b.date)||(a.startTime||'').localeCompare(b.startTime||''));row.deadlines.sort()}
  rows.sort((a,b)=>{const key=x=>type==='deadline'?x.deadlines[0]||'9999':x.sessions[0].startTime||'99:99';return key(a).localeCompare(key(b))||a.event.id.localeCompare(b.event.id)});
  index.set(day,rows);
 }
 return {index,undatedCount:undated.size,matchedEvents};
}
export const announcementCount=rows=>rows.filter(r=>r.event.application.status==='announced').length;
export function periodStats(model,range,favorites){
 const rows=range.dates.flatMap(date=>model.index.get(date)||[]);
 return {marketDates:rows.length,days:range.dates.filter(date=>model.index.has(date)).length,events:new Set(rows.map(r=>r.event.id)).size,saved:new Set(rows.filter(r=>favorites.has(r.event.id)).map(r=>r.event.id)).size};
}

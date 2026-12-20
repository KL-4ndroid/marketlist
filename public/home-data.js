import {todayTW,addDays,sessionState,deadline,publicSessionDay,isPublicSession,registrationExpired,marketCounts} from './data.js';
export const PERIODS=[['weekend','本週末'],['nextweekend','下週末'],['30days','未來 30 天']];
export function periodRange(period,now=new Date()){
 const today=todayTW(now),dow=new Date(today+'T12:00:00+08:00').getUTCDay(),monday=addDays(today,-((dow+6)%7));
 if(period==='weekend'){const start=addDays(monday,5);return [start<today?today:start,addDays(monday,6)]}
 if(period==='nextweekend')return [addDays(monday,12),addDays(monday,13)];
 return [today,addDays(today,29)];
}
export function daysUntil(date,now=new Date()){
 if(!date||!/^\d{4}-\d{2}-\d{2}/.test(date))return null;
 const day=date.slice(0,10),a=Date.parse(day+'T12:00:00+08:00'),b=Date.parse(todayTW(now)+'T12:00:00+08:00');
 return Number.isFinite(a)?Math.round((a-b)/86400000):null;
}
const compareDate=(a,b)=>a.localeCompare(b);
const compareDeadline=(a,b)=>compareDate(a.slice(0,10),b.slice(0,10))||(a.length===10||b.length===10?(a.length===10?1:0)-(b.length===10?1:0):Date.parse(a)-Date.parse(b));
export function homepageData(snapshot,now=new Date(),{hideExpired=false}={}){
 const visible=snapshot.events.filter(event=>event.application.status!=='announced').map(event=>({event,sessions:event.sessions.filter(s=>isPublicSession(event,s,now)&&(!hideExpired||!registrationExpired(event,s,now))).sort((a,b)=>compareDate(a.date,b.date))})).filter(x=>x.sessions.length);
 const open=visible.map(({event,sessions})=>({event,sessions:sessions.filter(s=>sessionState(event,s,now)==='open')})).filter(x=>x.sessions.length);
 const urgent=open.flatMap(({event,sessions})=>{
  const deadlines=sessions.map(s=>deadline(event,s)).filter(x=>{const n=daysUntil(x,now);return n!==null&&n>=0&&n<=3}).sort(compareDeadline);
  return deadlines.length?[{event,deadline:deadlines[0],days:daysUntil(deadlines[0],now)}]:[];
 }).sort((a,b)=>compareDeadline(a.deadline,b.deadline)||compareDate(a.event.id,b.event.id));
 const eligible=Object.entries(snapshot.labels.categories).map(([id,label])=>({id,label,count:open.filter(x=>(x.event.application.eligibleCategories||[]).includes(id)).length})).filter(x=>x.count>0);
 return {visible,open,urgent,eligible,counts:marketCounts(visible),sessionCount:open.reduce((n,x)=>n+x.sessions.length,0),cityCount:new Set(open.map(x=>x.event.location.city)).size};
}
export function upcomingMarkets(open,period,now=new Date(),excluded=new Set(),limit=5){
 const [from,to]=periodRange(period,now),today=todayTW(now);
 const candidates=open.flatMap(({event,sessions})=>{
  if(excluded.has(event.id))return [];
  const dates=[...new Set(sessions.map(s=>publicSessionDay(event,s,now)).filter(date=>date>=today&&date>=from&&date<=to))].sort(compareDate);
  return dates.length?[{event,dates}]:[];
 }).sort((a,b)=>compareDate(a.dates[0],b.dates[0])||compareDate(a.event.id,b.event.id));
 return {from,to,items:candidates.slice(0,limit),total:candidates.length};
}

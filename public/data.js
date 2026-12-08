// One replaceable public-data boundary. No privileged keys or user data.
export async function loadSnapshot(url='/data/markets.json',fetcher=fetch){
 const r=await fetcher(url,{headers:{Accept:'application/json'}});if(!r.ok)throw new Error('資料讀取失敗');
 const d=await r.json();if(d.schemaVersion!=='1.0.0'||!Array.isArray(d.events)||!d.labels||!d.asOfDate)throw new Error('不支援的資料格式');
 if(new Set(d.events.map(e=>e.id)).size!==d.events.length)throw new Error('活動 ID 重複');return d;
}
export const todayTW=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export function addDays(date,n){let x=new Date(date+'T12:00:00+08:00');x.setUTCDate(x.getUTCDate()+n);return todayTW(x)}
export const weekday=d=>new Intl.DateTimeFormat('zh-TW',{weekday:'short',timeZone:'Asia/Taipei'}).format(new Date(d+'T12:00:00+08:00'));
export const money=n=>Number.isFinite(n)?'NT$'+n.toLocaleString('zh-TW'):'主辦未公開';
export const unit=u=>({per_day:'／日',per_event:'／整檔',per_booth:'／攤',two_days:'／兩日'}[u]||'／'+u);
export const safeURL=u=>{try{let x=new URL(u);return ['https:','http:'].includes(x.protocol)?x.href:null}catch{return null}};
export function deadline(e,s){return s?.applicationDeadlineAt||((e.application.deadlineType==='per_session')?null:e.application.deadlineAt||e.application.deadlineDate)||null}
export function datePassed(d,now=new Date()){return d?d.length===10?d<todayTW(now):new Date(d).getTime()<now.getTime():false}
export function sessionState(e,s,now=new Date()){
 const a=e.application,t=todayTW(now);
 if(s.endTime?new Date(addDays(s.date,s.endDayOffset||0)+'T'+s.endTime+':00+08:00')<now:s.date<t)return 'ended';
 if(['closed','cancelled','full'].includes(a.status))return a.status;
 if(s.availability==='full'||s.availability==='closed'||s.availability==='cancelled')return s.availability;
 if(a.waitlistFrom&&t>=a.waitlistFrom)return 'waitlist';
 if(datePassed(deadline(e,s),now))return 'closed';
 if(a.status==='waitlist')return 'waitlist';
 if(a.status==='upcoming')return 'upcoming';
 if(a.status!=='open'||!a.checkedOn||addDays(a.checkedOn,7)<t)return 'unverified';
 return 'open';
}
export function eventState(e,now=new Date()){const states=e.sessions.map(s=>sessionState(e,s,now));return ['open','waitlist','unverified','upcoming','full','cancelled','closed','ended'].find(s=>states.includes(s))||'unverified'}
export function nextDeadline(e,now=new Date()){return [...new Set(e.sessions.filter(s=>sessionState(e,s,now)==='open').map(s=>deadline(e,s)).filter(Boolean))].sort()[0]||null}
export const soon=(e,now=new Date())=>{const d=nextDeadline(e,now);return d&&d.slice(0,10)<=addDays(todayTW(now),3)};
export function feeText(e){let f=e.fees;if(f.visibility!=='published')return f.visibility==='login_required'?'登入後查看':'攤費未公開';let o=f.options||[];if(!o.length)return '攤費未公開';let groups=o.reduce((acc,x)=>{(acc[x.unit]??=[]).push(x);return acc},Object.create(null));return Object.entries(groups).map(([u,x])=>{let a=x.map(v=>v.amountTwd).filter(Number.isFinite);if(!a.length)return '未公開';let min=Math.min(...a),max=Math.max(...a);return (min===max?money(min):money(min)+'–'+money(max))+unit(u)}).join('；')}
export const dailyMin=e=>{let n=(e.fees.options||[]).filter(x=>x.unit==='per_day'&&Number.isFinite(x.amountTwd)).map(x=>x.amountTwd);return e.fees.visibility==='published'&&n.length?Math.min(...n):null};
export function matchesSession(e,s,p,now=new Date()){
 const from=p.get('from'),to=p.get('to'),state=p.get('status')||'open';
 if((from&&s.date<from)||(to&&s.date>to))return false;
 if(state==='all')return true;
 if(state==='soon'){const at=deadline(e,s);return sessionState(e,s,now)==='open'&&!!at&&at.slice(0,10)<=addDays(todayTW(now),3)}
 return sessionState(e,s,now)===state;
}
export function filterEvents(d,p,now=new Date()){
 let all=d.events.filter(e=>{let normalize=v=>String(v).normalize('NFKC').toLowerCase().replaceAll('臺','台');let q=normalize(p.get('q')||'').trim();let hay=[e.name,e.organizer,e.location.city,e.location.venue,e.location.address,...e.categories.map(k=>d.labels.categories[k]),...(e.application.eligibleCategories||[]).map(k=>d.labels.categories[k]),e.application.eligibilityNote].join(' ').toLowerCase();
 if(q&&!q.split(/\s+/).every(term=>normalize(hay).includes(term)))return false;
 for(let [key,val] of [['region',e.location.region],['city',e.location.city]])if(p.getAll(key).length&&!p.getAll(key).includes(val))return false;
 for(let [key,val] of [['category',e.categories],['eligible',e.application.eligibleCategories||[]]])if(p.getAll(key).length&&!p.getAll(key).some(v=>val.includes(v)))return false;
 let state=p.get('status')||'open';if(state!=='all'&&!(state==='soon'?soon(e,now):eventState(e,now)===state))return false;
 let from=p.get('from'),to=p.get('to');if((from||to)&&!e.sessions.some(s=>matchesSession(e,s,p,now)))return false;
 let days=p.get('days');if(days&&(days==='4+'?e.sessions.length<4:e.sessions.length!==Number(days)))return false;
 let f=p.get('fee');let n=dailyMin(e);if(f==='unknown'&&e.fees.visibility!=='unpublished'||f==='login'&&e.fees.visibility!=='login_required')return false;
 if(f==='free'&&n!==0)return false;
 if(f==='budget'&&(n===null||!p.get('max')||n>Number(p.get('max'))))return false;
 if(f&&f.includes('-')){let [a,b]=f.split('-').map(Number);if(n===null||n<a||n>b)return false}
 return true});
 let sort=p.get('sort')||'date';return all.sort((a,b)=>{if(sort==='deadline')return (nextDeadline(a,now)||'9999').localeCompare(nextDeadline(b,now)||'9999');if(sort==='feeAsc'||sort==='feeDesc'){let x=dailyMin(a),y=dailyMin(b);return x===null?y===null?0:1:y===null?-1:(x-y)*(sort==='feeAsc'?1:-1)}if(sort==='checked')return (b.application.checkedOn||'').localeCompare(a.application.checkedOn||'');const next=e=>e.sessions.filter(s=>matchesSession(e,s,p,now)).map(s=>s.date).sort()[0]||e.startsOn;return next(a).localeCompare(next(b))});
}
+n.toLocaleString('zh-TW'):'主辦未公開';
export const unit=u=>({per_day:'／日',per_event:'／整檔',per_booth:'／攤',two_days:'／兩日'}[u]||'／'+u);
export const safeURL=u=>{try{let x=new URL(u);return ['https:','http:'].includes(x.protocol)?x.href:null}catch{return null}};
export function deadline(e,s){return s?.applicationDeadlineAt||((e.application.deadlineType==='per_session')?null:e.application.deadlineAt||e.application.deadlineDate)||null}
export function datePassed(d,now=new Date()){return d?d.length===10?d<todayTW(now):new Date(d).getTime()<now.getTime():false}
export function sessionState(e,s,now=new Date()){
 const a=e.application,t=todayTW(now);
 if(s.endTime?new Date(addDays(s.date,s.endDayOffset||0)+'T'+s.endTime+':00+08:00')<now:s.date<t)return 'ended';
 if(['closed','cancelled','full'].includes(a.status))return a.status;
 if(s.availability==='full'||s.availability==='closed'||s.availability==='cancelled')return s.availability;
 if(a.waitlistFrom&&t>=a.waitlistFrom)return 'waitlist';
 if(datePassed(deadline(e,s),now))return 'closed';
 if(a.status==='waitlist')return 'waitlist';
 if(a.status!=='open'||!a.checkedOn||addDays(a.checkedOn,7)<t)return 'unverified';
 return 'open';
}
export function eventState(e,now=new Date()){const states=e.sessions.map(s=>sessionState(e,s,now));return ['open','waitlist','unverified','upcoming','full','cancelled','closed','ended'].find(s=>states.includes(s))||'unverified'}
export function nextDeadline(e,now=new Date()){return [...new Set(e.sessions.filter(s=>sessionState(e,s,now)==='open').map(s=>deadline(e,s)).filter(Boolean))].sort()[0]||null}
export const soon=(e,now=new Date())=>{const d=nextDeadline(e,now);return d&&d.slice(0,10)<=addDays(todayTW(now),3)};
export function feeText(e){let f=e.fees;if(f.visibility!=='published')return f.visibility==='login_required'?'登入後查看':'攤費未公開';let o=f.options||[];if(!o.length)return '攤費未公開';let groups=o.reduce((acc,x)=>{(acc[x.unit]??=[]).push(x);return acc},Object.create(null));return Object.entries(groups).map(([u,x])=>{let a=x.map(v=>v.amountTwd).filter(Number.isFinite);if(!a.length)return '未公開';let min=Math.min(...a),max=Math.max(...a);return (min===max?money(min):money(min)+'–'+money(max))+unit(u)}).join('；')}
export const dailyMin=e=>{let n=(e.fees.options||[]).filter(x=>x.unit==='per_day'&&Number.isFinite(x.amountTwd)).map(x=>x.amountTwd);return e.fees.visibility==='published'&&n.length?Math.min(...n):null};
export function filterEvents(d,p,now=new Date()){
 let all=d.events.filter(e=>{let q=(p.get('q')||'').trim().toLowerCase();let hay=[e.name,e.organizer,e.location.city,e.location.venue,e.location.address,...e.categories.map(k=>d.labels.categories[k]),...(e.application.eligibleCategories||[]).map(k=>d.labels.categories[k]),e.application.eligibilityNote].join(' ').toLowerCase();
 if(q&&!hay.includes(q))return false;
 for(let [key,val] of [['region',e.location.region],['city',e.location.city]])if(p.getAll(key).length&&!p.getAll(key).includes(val))return false;
 for(let [key,val] of [['category',e.categories],['eligible',e.application.eligibleCategories||[]]])if(p.getAll(key).length&&!p.getAll(key).some(v=>val.includes(v)))return false;
 let state=p.get('status')||'open';if(state!=='all'&&!(state==='soon'?soon(e,now):eventState(e,now)===state))return false;
 let from=p.get('from'),to=p.get('to');if((from||to)&&!e.sessions.some(s=>(!from||s.date>=from)&&(!to||s.date<=to)))return false;
 let days=p.get('days');if(days&&(days==='4+'?e.sessions.length<4:e.sessions.length!==Number(days)))return false;
 let f=p.get('fee');let n=dailyMin(e);if(f==='unknown'&&e.fees.visibility!=='unpublished'||f==='login'&&e.fees.visibility!=='login_required')return false;
 if(f==='free'&&n!==0)return false;
 if(f==='budget'&&(n===null||!p.get('max')||n>Number(p.get('max'))))return false;
 if(f&&f.includes('-')){let [a,b]=f.split('-').map(Number);if(n===null||n<a||n>b)return false}
 return true});
 let sort=p.get('sort')||'date';return all.sort((a,b)=>{if(sort==='deadline')return (nextDeadline(a,now)||'9999').localeCompare(nextDeadline(b,now)||'9999');if(sort==='feeAsc'||sort==='feeDesc'){let x=dailyMin(a),y=dailyMin(b);return x===null?y===null?0:1:y===null?-1:(x-y)*(sort==='feeAsc'?1:-1)}if(sort==='checked')return (b.application.checkedOn||'').localeCompare(a.application.checkedOn||'');return a.startsOn.localeCompare(b.startsOn)});
}

import {matchesGeography} from './geo-filter.js';
import {ANNOUNCEMENT_CONTRACT,validateAnnouncement} from './announcement-contract.js';
// Public snapshot validation shared by network, cache and static build.
const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const isDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00+08:00'))&&todayTW(new Date(v+'T12:00:00+08:00'))===v;
const strings=v=>Array.isArray(v)&&v.every(x=>typeof x==='string');
function validateSnapshotShape(d,version){
 if(!isRecord(d)||d.schemaVersion!==version||!isDay(d.asOfDate)||!Array.isArray(d.events)||!isRecord(d.labels)||!isRecord(d.coverage))throw Error('不支援的資料格式');
 for(const key of ['regions','categories','statuses','verification','deadlineTypes','feeVisibility'])if(!isRecord(d.labels[key]))throw Error('資料標籤格式錯誤');
 const ids=new Set(),sessions=new Set();
 for(const e of d.events){
  if(!isRecord(e)||typeof e.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(e.id)||ids.has(e.id)||typeof e.name!=='string'||!strings(e.categories)||!isRecord(e.location)||typeof e.location.city!=='string'||!isDay(e.startsOn)||!isDay(e.endsOn)||!isRecord(e.application)||!isRecord(e.fees)||!Array.isArray(e.fees.options)||!Array.isArray(e.sources)||!Array.isArray(e.sessions))throw Error('市集資料格式錯誤或活動 ID 重複');
  ids.add(e.id);
  for(const s of e.sessions){if(!isRecord(s)||typeof s.id!=='string'||sessions.has(s.id)||!isDay(s.date)||!([s.startTime,s.endTime].every(t=>t==null||typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))))throw Error('營業場次格式錯誤或 ID 重複');sessions.add(s.id)}
  if(e.application.eligibleCategories!=null&&!strings(e.application.eligibleCategories))throw Error('報名資格格式錯誤');
  if(e.fees.options.some(o=>!isRecord(o)||typeof o.unit!=='string')||e.sources.some(s=>!isRecord(s)))throw Error('費用或來源格式錯誤');
 }
 return d;
}
// The legacy intake/publication contract remains closed to v1.1.
export function validateSnapshot(d){
 validateSnapshotShape(d,'1.0.0');
 if(d.events.some(e=>e.application.status==='announced')||Object.hasOwn(d.labels.statuses,'announced'))throw Error('招募狀態不支援活動預告');
 return d;
}
// Explicit read-only display opt-in; not an intake or publication validator.
export function validateDisplaySnapshot(d){
 if(d?.schemaVersion!=='1.1.0')return validateSnapshot(d);
 validateSnapshotShape(d,ANNOUNCEMENT_CONTRACT);
 if(d.labels.statuses.announced!=='活動預告')throw Error('活動預告標籤錯誤');
 for(const e of d.events){
  if(e.application.status!=='announced')continue;
  validateAnnouncement(e,d.asOfDate);
  if(!Object.hasOwn(d.labels.regions,e.location.region)||e.categories.some(k=>!Object.hasOwn(d.labels.categories,k))||!Object.hasOwn(d.labels.feeVisibility,e.fees.visibility))throw Error('活動預告標籤錯誤');
 }
 return d;
}
export async function loadSnapshot(url='/data/markets.json',fetcher=fetch,{allowAnnouncements=false}={}){
 const r=await fetcher(url,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('資料讀取失敗');
 return (allowAnnouncements?validateDisplaySnapshot:validateSnapshot)(await r.json());
}
// Reuse immutable locale/time-zone formatters; never cache today's date or derived state.
const taipeiDateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const taipeiWeekdayFormatter=new Intl.DateTimeFormat('zh-TW',{weekday:'short',timeZone:'Asia/Taipei'});
export const todayTW=(now=new Date())=>taipeiDateFormatter.format(now);
export function addDays(date,n){let x=new Date(date+'T12:00:00+08:00');x.setUTCDate(x.getUTCDate()+n);return todayTW(x)}
export const weekday=d=>taipeiWeekdayFormatter.format(new Date(d+'T12:00:00+08:00'));
export const money=n=>Number.isFinite(n)?'NT$'+n.toLocaleString('zh-TW'):'主辦未公開';
export const unit=u=>({per_day:'／日',per_event:'／整檔',per_booth:'／攤',two_days:'／兩日'}[u]||'／'+u);
export const safeURL=u=>{try{let x=new URL(u);return ['https:','http:'].includes(x.protocol)?x.href:null}catch{return null}};
export function deadline(e,s){if(e.application.status==='announced')return null;return s?.applicationDeadlineAt||((e.application.deadlineType==='per_session')?null:e.application.deadlineAt||e.application.deadlineDate)||null}
export function datePassed(d,now=new Date()){return d?d.length===10?d<todayTW(now):new Date(d).getTime()<now.getTime():false}
export function sessionDecision(e,s,now=new Date(),freshnessDays=7){
 const a=e.application,t=todayTW(now);
 const result=(state,reason)=>({state,reason});
 if(s.endTime?new Date(addDays(s.date,s.endDayOffset||0)+'T'+s.endTime+':00+08:00')<now:s.date<t)return result('ended','session_ended');
 if(['closed','cancelled','full'].includes(a.status))return result(a.status,'source_status');
 if(s.availability==='full'||s.availability==='closed'||s.availability==='cancelled')return result(s.availability,'session_availability');
 if(a.status==='announced')return result('announced','source_status');
 if(a.waitlistFrom&&t>=a.waitlistFrom)return result('waitlist','waitlist_started');
 if(datePassed(deadline(e,s),now))return result('closed','deadline_passed');
 if(a.status==='waitlist')return result('waitlist','source_status');
 if(a.status==='upcoming')return result('upcoming','source_status');
 if(a.status!=='open')return result('unverified','source_not_open');
 if(!a.checkedOn)return result('unverified','missing_check');
 if(addDays(a.checkedOn,freshnessDays)<t)return result('unverified','stale_check');
 return result('open','fresh_check');
}
export function sessionState(e,s,now=new Date()){return sessionDecision(e,s,now,7).state}
export function eventState(e,now=new Date()){const states=e.sessions.map(s=>sessionState(e,s,now));return ['open','waitlist','unverified','upcoming','announced','full','cancelled','closed','ended'].find(s=>states.includes(s))||'unverified'}
// Display-only: an explicit past deadline is different from stale verification or unknown deadline.
export function registrationExpired(e,s,now=new Date()){
 return !!deadline(e,s)&&datePassed(deadline(e,s),now)&&!['open','waitlist','upcoming','announced','ended','cancelled'].includes(sessionState(e,s,now));
}
export function marketRegistrationExpired(e,now=new Date()){
 const sessions=e.sessions.filter(s=>isPublicSession(e,s,now));
 return sessions.length>0&&sessions.every(s=>registrationExpired(e,s,now));
}
export function registrationDeadlineUnknown(e,s){return e.application.status!=='announced'&&!deadline(e,s)}
export function registrationLabel(e,s,now=new Date()){return registrationExpired(e,s,now)?'報名已過期':null}
export function nextDeadline(e,now=new Date()){return [...new Set(e.sessions.filter(s=>sessionState(e,s,now)==='open').map(s=>deadline(e,s)).filter(Boolean))].sort()[0]||null}
export const soon=(e,now=new Date())=>{const d=nextDeadline(e,now);return d&&d.slice(0,10)<=addDays(todayTW(now),3)};
function feeRange(o){let groups=o.reduce((acc,x)=>{(acc[x.unit]??=[]).push(x);return acc},Object.create(null));return Object.entries(groups).map(([u,x])=>{let a=x.map(v=>v.amountTwd).filter(Number.isFinite);if(!a.length)return '未公開';let min=Math.min(...a),max=Math.max(...a);return (min===max?money(min):money(min)+'–'+money(max))+unit(u)}).join('；')}
export function feeText(e){let f=e.fees;let o=(f.options||[]).filter(x=>Number.isFinite(x.amountTwd));if(!o.length)return f.visibility==='login_required'?'登入後查看':'攤費未公開';return (f.visibility==='published'?'':'公開級距 ')+feeRange(o)}
export const dailyMin=e=>{let n=(e.fees.options||[]).filter(x=>x.unit==='per_day'&&Number.isFinite(x.amountTwd)).map(x=>x.amountTwd);return e.fees.visibility==='published'&&n.length?Math.min(...n):null};

/* Display counts: distinct markets, market/date pairs, and source sessions. */
export function marketCounts(rows){
 const markets=new Set(),days=new Map(),sessions=new Set();
 for(const {event,sessions:matched} of rows){
  if(!matched.length)continue;
  markets.add(event.id);
  if(!days.has(event.id))days.set(event.id,new Set());
  for(const s of matched){days.get(event.id).add(s.date);sessions.add(s.id)}
 }
 return {markets:markets.size,operatingDays:[...days.values()].reduce((n,x)=>n+x.size,0),sessions:sessions.size};
}

export function hideExpiredByDefault(p){
 if(p.has('hideExpired'))return p.get('hideExpired')==='1';
 return !p.has('status')&&p.get('calSaved')!=='1';
}
export function matchesSession(e,s,p,now=new Date()){
 const from=p.get('from'),to=p.get('to'),state=p.get('status')||'all',date=publicSessionDay(e,s,now);
 if((from&&date<from)||(to&&date>to))return false;
 if(hideExpiredByDefault(p)&&(registrationExpired(e,s,now)||sessionState(e,s,now)==='closed'))return false;
 if(state==='all')return true;
 if(state==='soon'){const at=deadline(e,s);return sessionState(e,s,now)==='open'&&!!at&&at.slice(0,10)<=addDays(todayTW(now),3)}
 return sessionState(e,s,now)===state;
}
export const sourceCheckedOn=e=>e.application.status==='announced'?e.announcement?.checkedOn??null:e.application.checkedOn;
export function filterEvents(d,p,now=new Date()){
 let all=d.events.filter(e=>{let normalize=v=>String(v).normalize('NFKC').toLowerCase().replaceAll('臺','台');let q=normalize(p.get('q')||'').trim();let hay=[e.name,e.organizer,e.location.city,e.location.venue,e.location.address,...e.categories.map(k=>d.labels.categories[k]),...(e.application.eligibleCategories||[]).map(k=>d.labels.categories[k]),e.application.eligibilityNote].join(' ').toLowerCase();
 if(q&&!q.split(/\s+/).every(term=>normalize(hay).includes(term)))return false;
 if(!matchesGeography(e.location,p))return false;
 for(let [key,val] of [['category',e.categories],['eligible',e.application.eligibleCategories||[]]])if(p.getAll(key).length&&!p.getAll(key).some(v=>val.includes(v)))return false;
 if(!e.sessions.some(s=>matchesSession(e,s,p,now)))return false;
 let days=p.get('days'),dayCount=new Set(e.sessions.map(s=>s.date)).size;if(days&&(days==='4+'?dayCount<4:dayCount!==Number(days)))return false;
 let f=p.get('fee');let n=dailyMin(e);if(f==='unknown'&&e.fees.visibility!=='unpublished'||f==='login'&&e.fees.visibility!=='login_required')return false;
 if(f==='published'&&e.fees.visibility!=='published')return false;if(f==='free'&&n!==0)return false;
 if(f==='budget'&&(n===null||!p.get('max')||n>Number(p.get('max'))))return false;
 if(f&&f.includes('-')){let [a,b]=f.split('-').map(Number);if(n===null||n<a||n>b)return false}
 return true});
 let sort=p.get('sort')||'complete';const complete=e=>((e.fees.visibility==='published'||e.fees.options?.length)&&(e.application.deadlineAt||e.application.deadlineDate||e.application.deadlineType==='per_session'))?0:1;return all.sort((a,b)=>{if(sort==='complete'){const w=e=>{const st=eventState(e,now);return st==='open'?0:st==='waitlist'?1:st==='closed'||st==='ended'?3:2};return w(a)-w(b)||complete(a)-complete(b)||a.startsOn.localeCompare(b.startsOn)}if(sort==='deadline')return (nextDeadline(a,now)||'9999').localeCompare(nextDeadline(b,now)||'9999');if(sort==='feeAsc'||sort==='feeDesc'){let x=dailyMin(a),y=dailyMin(b);return x===null?y===null?0:1:y===null?-1:(x-y)*(sort==='feeAsc'?1:-1)}if(sort==='checked')return (sourceCheckedOn(b)||'').localeCompare(sourceCheckedOn(a)||'');const next=e=>e.sessions.filter(s=>matchesSession(e,s,p,now)).map(s=>s.date).sort()[0]||e.startsOn;return next(a).localeCompare(next(b))});
}

/* Rolling public availability. The source snapshot and private audit history are not mutated. */
export function sessionEnd(e,s){
 // Unknown closing time: retain through the source's calendar day.
 return s.endTime?Date.parse(addDays(s.date,s.endDayOffset||0)+'T'+s.endTime+':00+08:00'):Date.parse(addDays(s.date,1)+'T00:00:00+08:00');
}
export function publicSessionDay(e,s,now=new Date()){
 const today=todayTW(now);return s.date<today&&sessionEnd(e,s)>+now?today:s.date;
}
export function isPublicSession(e,s,now=new Date()){
 return e.application.status!=='cancelled'&&s.availability!=='cancelled'&&sessionEnd(e,s)>+now;
}
// Preserve the existing new-candidate admission window; visibility is not evidence of active recruitment.
export function isRecruitmentWindowSession(e,s,now=new Date()){
 if(!isPublicSession(e,s,now))return false;
 const state=sessionState(e,s,now),at=deadline(e,s);
 // An explicit valid waitlist is still an opportunity. Never infer expiry from checkedOn.
 if(state==='waitlist'||state==='open'||state==='upcoming'||!at)return true;
 if(at.length===10)return todayTW(now)<=addDays(at,7);
 const timestamp=Date.parse(at);return !Number.isFinite(timestamp)||+now-timestamp<=7*86400000;
}
export function publicSnapshot(snapshot,now=new Date()){return rollingSnapshot(validateSnapshot(snapshot),now)}
export function publicDisplaySnapshot(snapshot,now=new Date()){return rollingSnapshot(validateDisplaySnapshot(snapshot),now)}
function rollingSnapshot(snapshot,now){
 const events=snapshot.events.flatMap(e=>{
  const sessions=e.sessions.filter(s=>isPublicSession(e,s,now));
  if(!sessions.length)return [];
  const dates=sessions.map(s=>s.date).sort();
  return [{...e,startsOn:dates[0],endsOn:dates.at(-1),sessions}];
 });
 const regions=Object.fromEntries(Object.keys(snapshot.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));
 for(const e of events){if(!Object.hasOwn(regions,e.location.region))regions[e.location.region]={events:0,sessionDates:0};regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}
 return {...snapshot,events,coverage:{...snapshot.coverage,type:'rolling_public_snapshot',eventCount:events.length,sessionDateCount:events.reduce((n,e)=>n+e.sessions.length,0),regions,notes:'顯示尚未結束、未取消的場次；報名過期或期限未確認仍可瀏覽。非全台完整清冊，場次拆列不代表允許單日報名；名額以主辦為準。'}};
}

/* Opt-in same-origin public API, with a separate last verified API cache. */
export async function loadMarketSnapshot({apiPath='',cachedAPI=null,fetcher=fetch,requireLive=false,allowAnnouncements=false}={}){
 if(apiPath&&apiPath!=='/api/v1/snapshot')throw Error('不支援的公開 API 路徑');
 if(apiPath){
  try{return {snapshot:await loadSnapshot(apiPath,fetcher,{allowAnnouncements}),source:'api'}}catch(e){if(requireLive)throw Error('公開市集資料暫時無法取得',{cause:e})}
  try{if(cachedAPI)return {snapshot:(allowAnnouncements?validateDisplaySnapshot:validateSnapshot)(cachedAPI),source:'api-cache'}}catch{}
 }
 return {snapshot:await loadSnapshot('/data/markets.json',fetcher),source:apiPath?'static-fallback':'static'};
}

import {createHash} from 'node:crypto';
import {validateSnapshot,safeURL,todayTW,isPublicSession} from '../../public/data.js';
import {reviewSnapshot} from '../../scripts/review-data.mjs';
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const digest=v=>createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function changedPaths(before,after,prefix=''){
 if(Object.is(before,after))return [];
 if(Array.isArray(before)&&Array.isArray(after)){
  const paths=[];for(let i=0;i<Math.max(before.length,after.length);i++){const path=prefix+'['+i+']';if(i>=before.length||i>=after.length)paths.push(path);else paths.push(...changedPaths(before[i],after[i],path))}return paths;
 }
 if(plain(before)&&plain(after)){
  const paths=[];for(const key of [...new Set([...Object.keys(before),...Object.keys(after)])].sort()){const path=prefix?prefix+'.'+key:key;if(!Object.hasOwn(before,key)||!Object.hasOwn(after,key))paths.push(path);else paths.push(...changedPaths(before[key],after[key],path))}return paths;
 }
 return [prefix||'value'];
}
const required=(ok,msg)=>{if(!ok)throw Error(msg)};
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00+08:00'))&&todayTW(new Date(v+'T12:00:00+08:00'))===v;
const instant=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&day(v.slice(0,10))&&Number.isFinite(Date.parse(v));
const str=v=>typeof v==='string'&&v.trim().length>0;
const money=v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<1e10&&Math.abs(v*100-Math.round(v*100))<1e-6);
const optionalDay=v=>v===null||day(v),optionalInstant=v=>v===null||instant(v);
export function validateCandidate(d,{allowEmpty=false}={}){
 return validateCandidateShape(d,allowEmpty,false);
}
// Only for explicit historical review or the bound legacy-retention revision; never candidate intake.
export function validateRetainedLegacyBaseline(d,{allowEmpty=false}={}){
 return validateCandidateShape(d,allowEmpty,true);
}
// Bound-3 may index new recruitment leads, only in the existing unknown shape.
export function validateIndexedCandidate(d,{allowEmpty=false}={}){
 return validateCandidateShape(d,allowEmpty,true);
}
// Existing records may not be deleted or replaced with unverified claims.
export function validateIndexedProposal(previous,proposal){
 validateIndexedCandidate(previous,{allowEmpty:true});validateIndexedCandidate(proposal);
 const old=new Map(previous.events.map(e=>[e.id,e]));
 for(const e of proposal.events){
  if(old.has(e.id)&&e.application.checkedOn===null&&digest(old.get(e.id))!==digest(e)){
   const paths=changedPaths(old.get(e.id),e),shown=paths.slice(0,12).join(',');
   required(false,'indexed_existing_unknown_changed:'+e.id+':'+(shown||'event')+(paths.length>12?' (+'+(paths.length-12)+' more)':''));
  }
 }
 for(const e of previous.events)required(proposal.events.some(x=>x.id===e.id),'indexed_event_removed');
 return proposal;
}
function validateCandidateShape(d,allowEmpty,historicalReview){
 validateSnapshot(d);
 required(d.timezone==='Asia/Taipei'&&d.locale==='zh-TW','必須使用台灣時區及繁體中文資料契約');
 required(allowEmpty||d.events.length>0,'空白候選檔不能作為更新');
 for(const e of d.events){
  const a=e.application,f=e.fees,p=e.id;
  required(str(e.name)&&str(e.organizer)&&str(e.location.city)&&Object.hasOwn(d.labels.regions,e.location.region)&&e.startsOn<=e.endsOn,p+'：活動基本欄位錯誤');
  required(e.categories.every(k=>Object.hasOwn(d.labels.categories,k))&&Array.isArray(a.eligibleCategories)&&a.eligibleCategories.every(k=>Object.hasOwn(d.labels.categories,k)),p+'：未知商品或活動品類');
  required(['open','waitlist','closed','unverified','cancelled','full','upcoming'].includes(a.status)&&Object.hasOwn(d.labels.deadlineTypes,a.deadlineType),p+'：招募狀態或期限類型錯誤');
  const historicalUnknown=historicalReview&&a.status==='unverified'&&a.checkedOn===null&&a.evidence===null&&a.deadlineType==='unpublished'&&a.deadlineDate===null&&a.deadlineAt===null&&a.waitlistFrom===null&&e.sessions.every(s=>s.applicationDeadlineAt===null&&s.availability==='not_reported');
  required((historicalUnknown||(day(a.checkedOn)&&a.checkedOn<=d.asOfDate))&&optionalDay(a.deadlineDate)&&optionalDay(a.waitlistFrom)&&optionalInstant(a.deadlineAt),p+'：查核日期或期限格式錯誤');
  required(a.deadlineType!=='date'||(day(a.deadlineDate)&&a.deadlineAt===null),p+'：日期型期限不得補時刻');
  required(a.deadlineType!=='date_time'||instant(a.deadlineAt),p+'：缺少截止時刻或時區');
  required(a.url===null||!!safeURL(a.url),p+'：報名網址錯誤');
  required(f.currency==='TWD'&&Object.hasOwn(d.labels.feeVisibility,f.visibility)&&money(f.depositTwd)&&(f.depositRefundable===null||typeof f.depositRefundable==='boolean'),p+'：費用欄位錯誤');
  required(f.options.every(o=>str(o.label)&&str(o.unit)&&money(o.amountTwd))&&(f.visibility==='published'||f.options.length===0),p+'：費用方案錯誤');
  required(e.sources.length>0&&e.sources.every(s=>str(s.kind)&&!!safeURL(s.url)),p+'：缺少有效來源網址');
  required(e.sessions.length>0,p+'：至少需要一個實際場次');
  for(const s of e.sessions){
   required(str(s.id)&&s.date>=e.startsOn&&s.date<=e.endsOn&&[0,1].includes(s.endDayOffset)&&optionalInstant(s.applicationDeadlineAt)&&str(s.availability),p+'：場次日期或期限錯誤');
   required(!s.endDayOffset||s.endTime!==null,p+'：跨午夜缺少結束時間');
   required(!s.startTime||!s.endTime||s.endDayOffset===1||s.startTime<=s.endTime,p+'：場次結束時間早於開始');
  }
 }
 return d;
}
// A retained unknown record is allowed only if it already exists in the
// authenticated approved base and its full canonical event is unchanged.
// New candidates always use validateCandidate; no exceptions for null dates.
export function validateBoundRetainedProposal(previous,proposal){
 validateRetainedLegacyBaseline(previous,{allowEmpty:true});
 validateRetainedLegacyBaseline(proposal);
 const old=new Map(previous.events.map(e=>[e.id,e]));
 for(const e of proposal.events){
  if(e.application.checkedOn===null)
   required(old.has(e.id)&&old.get(e.id).application.checkedOn===null&&digest(old.get(e.id))===digest(e),'legacy_retention_event_changed');
 }
 for(const e of previous.events)
  required(proposal.events.some(x=>x.id===e.id),'legacy_retention_event_removed');
 return proposal;
}
export function prepareImport(previous,candidate){
 return prepareImportInternal(previous,candidate,false);
}
export function prepareBoundRetainedImport(previous,candidate){
 return prepareImportInternal(previous,candidate,true);
}
export function prepareIndexedImport(previous,candidate){
 return prepareImportInternal(previous,candidate,true,true);
}
function prepareImportInternal(previous,candidate,retained,indexed=false){
 (retained?validateRetainedLegacyBaseline:validateCandidate)(previous,{allowEmpty:true});
 (indexed?validateIndexedCandidate:validateCandidate)(candidate);
 const report=reviewSnapshot(previous,candidate),existing=new Map(previous.events.map(e=>[e.id,e])),merged=new Map(existing),held=[],applied=[];
 const oldSessionOwners=new Map(previous.events.flatMap(e=>e.sessions.map(s=>[s.id,e.id])));
 const ambiguous=new Set(report.possibleIdChanges.map(r=>r.candidateId));
 const identity=e=>[e.name,e.organizer,e.location.city].map(v=>v.normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase()).join('|');
 const candidatesByIdentity=new Map();
 for(const e of [...previous.events,...candidate.events]){const key=identity(e);if(!candidatesByIdentity.has(key))candidatesByIdentity.set(key,[]);candidatesByIdentity.get(key).push(e)}
 for(const e of candidate.events)if(!existing.has(e.id)&&candidatesByIdentity.get(identity(e)).some(other=>other.id!==e.id&&other.sessions.some(s=>e.sessions.some(n=>n.date===s.date))))ambiguous.add(e.id);
 for(const e of candidate.events){
  const old=existing.get(e.id),reasons=[];
  if(ambiguous.has(e.id))reasons.push('possible_id_change');
  if(e.sessions.some(s=>oldSessionOwners.has(s.id)&&oldSessionOwners.get(s.id)!==e.id))reasons.push('session_owner_conflict');
  if(old&&e.application.checkedOn<old.application.checkedOn)reasons.push('older_verification');
  if(old&&old.sessions.some(s=>isPublicSession(old,s,new Date(candidate.asOfDate+'T00:00:00+08:00'))&&!e.sessions.some(n=>n.id===s.id)))reasons.push('missing_sessions');
  if(old&&digest(old)!==digest(e)&&e.application.checkedOn===old.application.checkedOn)reasons.push('same_day_change');
  if(reasons.length){held.push({id:e.id,reasons});continue}
  if(!old||digest(old)!==digest(e)){merged.set(e.id,e);applied.push(e.id)}
 }
 // Candidate-only labels may be added; conflicts are rejected rather than relabeling old events.
 const labels=structuredClone(previous.labels);
 for(const [k,entries] of Object.entries(candidate.labels)){
  if(!Object.hasOwn(labels,k))continue;
  for(const [id,v] of Object.entries(entries)){
   required(!Object.hasOwn(labels[k],id)||labels[k][id]===v,'標籤定義衝突：'+k+'/'+id);
   if(!Object.hasOwn(labels[k],id))Object.defineProperty(labels[k],id,{value:v,enumerable:true,writable:true,configurable:true});
  }
 }
 const events=[...merged.values()],regions=Object.fromEntries(Object.keys(labels.regions).map(k=>[k,{events:0,sessionDates:0}]));
 for(const e of events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}
 const proposed={...structuredClone(previous),asOfDate:candidate.asOfDate,labels,events:structuredClone(events),coverage:{...previous.coverage,type:'incremental_review_snapshot',eventCount:events.length,sessionDateCount:events.reduce((n,e)=>n+e.sessions.length,0),regions,notes:'候選資料增量整合；未再次收錄的活動保留原查核日期，非全台完整清冊。場次拆列不代表可單日報名。'}};
 if(indexed)validateIndexedProposal(previous,proposed);else if(retained)validateBoundRetainedProposal(previous,proposed);else validateCandidate(proposed);
 return {state:'pending_review',candidateHash:digest(candidate),baseHash:digest(previous),proposedHash:digest(proposed),report:{...report,applied,held,retainedMissing:report.missing,proposedCount:events.length},proposed};
}

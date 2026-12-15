import {ANNOUNCEMENT_CONTRACT,validateAnnouncement} from './announcement-contract.mjs';
import {validateIndexedAnnouncement} from '../../public/announcement-contract.js';
// Read-only DEV preflight; never a publication authorization or a replacement for risk-v1.
export const ANNOUNCEMENT_REVIEW_POLICY='announcement-review-v1';
const label='活動預告';
const require=(ok,msg)=>{if(!ok)throw Error('announcement review: '+msg)};
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const str=v=>typeof v==='string'&&v.trim().length>0;
const norm=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
const identity=e=>[e.name,e.organizer,e.location.city].map(norm).join('|');
const isAnnouncement=e=>e.application.status==='announced';
const checked=e=>isAnnouncement(e)?e.announcement.checkedOn:e.application.checkedOn;
const money=v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<1e10&&Math.abs(v*100-Math.round(v*100))<1e-6);
const legacy=(snapshot,validateLegacy)=>{
 require(typeof validateLegacy==='function','existing legacy candidate validator is required');
 const copy=structuredClone(snapshot);
 copy.schemaVersion='1.0.0';
 delete copy.labels.statuses.announced;
 copy.events=copy.events.filter(e=>!isAnnouncement(e));
 validateLegacy(copy,{allowEmpty:true});
};
export function migrateAnnouncementBase(base,validateLegacy){
 require(base?.schemaVersion==='1.0.0','migration requires a 1.0.0 base');
 require(typeof validateLegacy==='function','existing legacy candidate validator is required');
 validateLegacy(base,{allowEmpty:true});
 require(!Object.hasOwn(base.labels.statuses,'announced')&&!base.events.some(e=>isAnnouncement(e)||Object.hasOwn(e,'announcement')),'legacy base contains unversioned announcement data');
 const result=structuredClone(base);
 result.schemaVersion=ANNOUNCEMENT_CONTRACT;
 result.labels.statuses.announced=label;
 return result;
}
export function validateAnnouncementSnapshot(snapshot,validateLegacy,{allowEmpty=false}={}){
 return validateSnapshotInternal(snapshot,validateLegacy,allowEmpty,false);
}
// Offline research only. Never select this validator in an intake, public API or release path.
export function validateResearchAnnouncementSnapshot(snapshot,validateLegacy,{allowEmpty=false}={}){
 return validateSnapshotInternal(snapshot,validateLegacy,allowEmpty,true);
}
function validateSnapshotInternal(snapshot,validateLegacy,allowEmpty,research){
 require(snapshot?.schemaVersion===ANNOUNCEMENT_CONTRACT&&snapshot.labels?.statuses?.announced===label&&Array.isArray(snapshot.events),'wrong schema or reserved label');
 require(allowEmpty||snapshot.events.length>0,'empty candidate');
 legacy(snapshot,validateLegacy);
 const ids=new Set(),sessions=new Set();
 for(const e of snapshot.events){
  require(str(e.id)&&/^[a-zA-Z0-9_-]+$/.test(e.id)&&!ids.has(e.id),'invalid or duplicate event ID');ids.add(e.id);
  if(isAnnouncement(e)){
   (research&&e.announcement?.verification==='indexed'?validateIndexedAnnouncement:validateAnnouncement)(e,snapshot.asOfDate);
   require(Object.hasOwn(snapshot.labels.regions,e.location.region)&&Array.isArray(e.categories)&&e.categories.every(k=>Object.hasOwn(snapshot.labels.categories,k))&&Object.hasOwn(snapshot.labels.deadlineTypes,e.application.deadlineType)&&Object.hasOwn(snapshot.labels.feeVisibility,e.fees.visibility),'unknown region/category/label');
   require(money(e.fees.depositTwd)&&(e.fees.depositRefundable===null||typeof e.fees.depositRefundable==='boolean')&&e.fees.options.every(o=>str(o?.label)&&str(o.unit)&&money(o.amountTwd)),'invalid fee metadata');
  }
  for(const s of e.sessions){require(!sessions.has(s.id),'duplicate session ID across events');sessions.add(s.id)}
 }
 return snapshot;
}
export function planAnnouncementReview(base,candidate,validateLegacy){
 // Migration is explicit: callers must create and retain the separate versioned baseline first.
 validateAnnouncementSnapshot(base,validateLegacy,{allowEmpty:true});
 validateAnnouncementSnapshot(candidate,validateLegacy);
 require(candidate.asOfDate>=base.asOfDate,'candidate predates baseline');
 require(equal(candidate.labels,base.labels),'candidate cannot change labels');
 const old=new Map(base.events.map(e=>[e.id,e]));
 const owners=new Map(base.events.flatMap(e=>e.sessions.map(s=>[s.id,e.id])));
 const review=[],held=[],unchanged=[],legacyOnly=[];
 for(const e of candidate.events){
  const prior=old.get(e.id),reasons=[];
  if(!isAnnouncement(e)&&!(prior&&isAnnouncement(prior))){legacyOnly.push(e.id);continue}
  if(prior&&equal(prior,e)){unchanged.push(e.id);continue}
  if(checked(e)!==candidate.asOfDate)reasons.push('verification_not_current');
  if(isAnnouncement(e)&&e.endsOn<candidate.asOfDate)reasons.push('event_already_ended');
  if(prior&&!isAnnouncement(prior)&&isAnnouncement(e))reasons.push('recruitment_downgrade_requires_review');
  if(prior){
   if(identity(prior)!==identity(e))reasons.push('identity_changed');
   if(norm(prior.location.venue)!==norm(e.location.venue))reasons.push('venue_changed');
   if(checked(e)<checked(prior))reasons.push('older_verification');
   if(checked(e)===checked(prior))reasons.push('same_day_change');
   if(prior.sessions.some(s=>s.date>=candidate.asOfDate&&!e.sessions.some(n=>n.id===s.id&&n.date===s.date)))reasons.push('missing_or_moved_session');
   if(e.sessions.some(s=>prior.sessions.some(p=>p.id===s.id&&p.date!==s.date)))reasons.push('session_date_changed');
  }
  if(e.sessions.some(s=>owners.has(s.id)&&owners.get(s.id)!==e.id))reasons.push('session_owner_conflict');
  if([...base.events,...candidate.events].some(o=>o.id!==e.id&&identity(o)===identity(e)&&o.sessions.some(s=>e.sessions.some(n=>n.date===s.date))))reasons.push('possible_id_change');
  if(!isAnnouncement(e))reasons.push('recruitment_transition_requires_existing_risk_review');
  if(reasons.length)held.push({id:e.id,reasons});else review.push({id:e.id,kind:prior?'announcement_update':'new_announcement'});
 }
 return {policy:ANNOUNCEMENT_REVIEW_POLICY,schemaVersion:ANNOUNCEMENT_CONTRACT,publishable:false,writes:false,review,held,unchanged,legacyOnly,retainedMissing:base.events.filter(e=>!candidate.events.some(n=>n.id===e.id)).map(e=>e.id)};
}

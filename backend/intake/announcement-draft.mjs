import {digest,validateCandidate} from './engine.mjs';
import {migrateDevBaseline,prepareAnnouncementIntake} from './announcement-intake.mjs';
import {validateAnnouncementSnapshot} from './announcement-review.mjs';
import {todayTW,isPublicSession} from '../../public/data.js';

// Pure operator preview. No repository access, authorization, or publishing here.
export const DRAFT_POLICY='announcement-draft-dev-v1';
const require=(ok,msg)=>{if(!ok)throw Error('announcement draft: '+msg)};
export function prepareAnnouncementDraft(published,candidate,now=new Date()){
 const base=published.schemaVersion==='1.0.0'?migrateDevBaseline(published):validateAnnouncementSnapshot(published,validateCandidate,{allowEmpty:true});
 require(candidate.asOfDate===todayTW(now),'candidate must be checked today');
 const preflight=prepareAnnouncementIntake(base,candidate,now);
 const held=new Map();
 for(const h of [...preflight.review.held,...(preflight.recruitment?.report.quarantined||[]),...(preflight.recruitment?.report.held||[])])held.set(h.id,[...new Set([...(held.get(h.id)||[]),...h.reasons])]);
 const prior=new Map(base.events.map(e=>[e.id,e]));
 // Until a versioned v1.1 risk policy exists, hold material changes to published announcements.
 for(const e of candidate.events){
  const old=prior.get(e.id);
  if(old?.application.status!=='announced'||e.application.status!=='announced')continue;
  const reasons=[];
  if(old.startsOn!==e.startsOn||old.endsOn!==e.endsOn)reasons.push('announcement_date_change_requires_review');
  if(digest(old.fees)!==digest(e.fees))reasons.push('announcement_fee_change_requires_review');
  if(reasons.length)held.set(e.id,[...new Set([...(held.get(e.id)||[]),...reasons])]);
 }
 const allowed=new Set([...preflight.review.review.map(x=>x.id),...(preflight.recruitment?.report.applied||[])]);
 const merged=new Map(base.events.map(e=>[e.id,e]));
 const applied=[];
 for(const e of candidate.events){
  // A recruitment transition is still held by the preflight, even if its projected legacy check passes.
  if(!allowed.has(e.id)||held.has(e.id))continue;
  merged.set(e.id,e);applied.push(e.id);
 }
 const events=[...merged.values()],regions=Object.fromEntries(Object.keys(base.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));
 for(const e of events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}
 const proposed={...structuredClone(base),asOfDate:candidate.asOfDate,events:structuredClone(events),coverage:{...base.coverage,type:'incremental_review_snapshot',eventCount:events.length,sessionDateCount:events.reduce((n,e)=>n+e.sessions.length,0),regions,notes:'候選資料增量預審草稿；未再次收錄的活動保留原查核日期，非全台完整清冊。場次拆列不代表可單日報名。'}};
 validateAnnouncementSnapshot(proposed,validateCandidate,{allowEmpty:true});
 const missing=new Set(preflight.review.retainedMissing);
 const active=base.events.filter(e=>e.sessions.some(s=>isPublicSession(e,s,now)));
 const blockers=[];
 if(!applied.length)blockers.push('no_safe_change');
 if(held.size)blockers.push('unresolved_conflicts');
 if(active.filter(e=>missing.has(e.id)).length>Math.floor(active.length*.2))blockers.push('active_coverage_drop');
 if(preflight.recruitment?.legacyProjectionGate.reasons.some(r=>!['no_safe_change','active_coverage_drop'].includes(r)))blockers.push('legacy_risk_gate');
 return {policy:DRAFT_POLICY,sourceSchema:published.schemaVersion,baseHash:digest(published),migratedBaseHash:digest(base),candidateHash:digest(candidate),proposalHash:digest(proposed),applied,held:[...held].map(([id,reasons])=>({id,reasons})),retainedMissing:[...missing],blockers,stageEligible:blockers.length===0,publishable:false,writes:false,preflight,proposed};
}
// Bind an explicit operator confirmation to the actual published baseline and exact candidate/proposal.
export function confirmAnnouncementDraft(published,candidate,confirmation,now=new Date()){
 const plan=prepareAnnouncementDraft(published,candidate,now);
 require(plan.stageEligible,'draft blocked: '+plan.blockers.join(','));
 for(const key of ['baseHash','candidateHash','proposalHash'])require(confirmation?.[key]===plan[key],'confirmation mismatch: '+key);
 return plan;
}

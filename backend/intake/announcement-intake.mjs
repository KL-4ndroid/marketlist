import {digest,validateCandidate} from './engine.mjs';
import {prepareRiskImport,riskGate} from './risk-policy.mjs';
import {migrateAnnouncementBase,planAnnouncementReview} from './announcement-review.mjs';

// DEV preflight only: never returns a publishable receipt or writes to a repository.
export const migrateDevBaseline=base=>migrateAnnouncementBase(base,validateCandidate);
function legacyProjection(snapshot,exclude=new Set()){
 const copy=structuredClone(snapshot);
 copy.schemaVersion='1.0.0';
 delete copy.labels.statuses.announced;
 copy.events=copy.events.filter(e=>e.application.status!=='announced'&&!exclude.has(e.id));
 return copy;
}
export function prepareAnnouncementIntake(base,candidate,now=new Date()){
 const review=planAnnouncementReview(base,candidate,validateCandidate);
 // The legacy projection omits announced records; check their IDs before filtering.
 const norm=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
 const identity=e=>[e.name,e.organizer,e.location.city].map(norm).join('|');
 const announced=base.events.filter(e=>e.application.status==='announced');
 for(const e of candidate.events.filter(e=>review.legacyOnly.includes(e.id))){
  const reasons=[];
  if(announced.some(a=>a.id!==e.id&&a.sessions.some(s=>e.sessions.some(n=>n.id===s.id))))reasons.push('session_owner_conflict');
  if(announced.some(a=>a.id!==e.id&&identity(a)===identity(e)&&a.sessions.some(s=>e.sessions.some(n=>n.date===s.date))))reasons.push('possible_id_change');
  if(reasons.length)review.held.push({id:e.id,reasons});
 }
 const blocked=new Set(review.held.map(e=>e.id));
 // A transition may be inspected using existing recruitment rules, but never approved
 // by this preflight. All other announcement conflicts remain excluded.
 const transitions=new Set(review.held.filter(e=>e.reasons.length===1&&e.reasons[0]==='recruitment_transition_requires_existing_risk_review').map(e=>e.id));
 for(const id of transitions)blocked.delete(id);
 const previous=legacyProjection(base),next=legacyProjection(candidate,blocked);
 let recruitment=null;
 if(next.events.length){
  const receipt=prepareRiskImport(previous,next);
  const gate=riskGate(previous,{...receipt,candidate:next},now);
  recruitment={report:receipt.report,legacyProjectionGate:gate,inspectedTransitions:[...transitions]};
 }
 return {policy:'announcement-intake-dev-v1',baseHash:digest(base),candidateHash:digest(candidate),review,recruitment,publishable:false,writes:false};
}

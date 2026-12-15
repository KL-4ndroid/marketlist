// DEV offline operator review ONLY. No network, no real RPC, no release authority.
// Preserve bound-3 rules; project the recruitment portion solely for offline validation.
import {digest,validateIndexedCandidate} from './engine.mjs';
import {basicPublicLink} from './risk-policy.mjs';
import {validateAnnouncementSnapshot,validateResearchAnnouncementSnapshot} from './announcement-review.mjs';
import {priorAnnouncementDay} from './announcement-research-review.mjs';
import {runAutonomousIntake} from '../repository/autonomous-intake.mjs';
import {todayTW,sessionState,isPublicSession} from '../../public/data.js';
export const TRANSITION_REVIEW='announcement-transition-review-dev-v1';
const check=(ok,reason)=>{if(!ok)throw Error(reason)};
const same=(a,b)=>digest(a)===digest(b);
const version=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const announced=e=>e.application.status==='announced';
const norm=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
const identity=e=>[e.name,e.organizer,e.location.city].map(norm).join('|');
const allLinks=e=>[...e.sources.map(s=>s.url),...(e.application.url?[e.application.url]:[])];
function totals(d){
 const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));
 for(const e of d.events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}
 return {eventCount:d.events.length,sessionDateCount:d.events.reduce((n,e)=>n+e.sessions.length,0),regions};
}
function projection(d){const x=structuredClone(d);x.schemaVersion='1.0.0';delete x.labels.statuses.announced;x.events=x.events.filter(e=>!announced(e));x.coverage={...x.coverage,...totals(x)};return x}
function snapshotMetadata(d){const {asOfDate,events,coverage,...rest}=d;return rest}
function coverageCorrect(d){const t=totals(d);return Object.entries(t).every(([k,v])=>same(d.coverage[k],v))}
// Exact transition-only batch: preserve every unrelated event byte-for-byte (canonical),
// including the legacy unknowns. No parallel new records or removal in this reviewer.
export async function reviewAnnouncementTransitions(input){return reviewTransitions(input,false)}
// Explicit separate path for hypothetical research snapshots. Never alters the original entry.
export async function reviewHypotheticalAnnouncementTransitions(input){
 check(input?.bundle?.researchOnly===true,'hypothetical_transition_required');return reviewTransitions(input,true)
}
async function reviewTransitions({bundle,approvedBinding,candidate,evidence,now},research){
 const base=bundle?.current;
 check(now instanceof Date&&Number.isFinite(+now),'actual_clock_required');
 check(bundle?.action==='publish'&&version(bundle.versionId)&&version(bundle.epoch)&&base?.schemaVersion==='1.1.0','v11_approved_base_required');
 const binding={target:'dev-preview',baseVersion:bundle.versionId,baseEpoch:bundle.epoch,baseHash:digest(base)};
 check(approvedBinding&&same(approvedBinding,binding),'operator_baseline_binding_mismatch');
 const validate=research?validateResearchAnnouncementSnapshot:validateAnnouncementSnapshot;
 validate(base,validateIndexedCandidate);validate(candidate,validateIndexedCandidate);
 check(candidate.asOfDate===todayTW(now)&&candidate.asOfDate>=base.asOfDate,'candidate_date_mismatch');
 check(same(snapshotMetadata(base),snapshotMetadata(candidate)),'snapshot_metadata_changed');
 check(coverageCorrect(base)&&coverageCorrect(candidate),'coverage_mismatch');
 const old=new Map(base.events.map(e=>[e.id,e])),next=new Map(candidate.events.map(e=>[e.id,e]));
 check(old.size===next.size&&[...old.keys()].every(id=>next.has(id)),'event_id_set_changed');
 const changed=candidate.events.filter(e=>!same(e,old.get(e.id)));
 check(changed.length>0,'no_safe_change');
 const active=base.events.filter(e=>e.sessions.some(s=>isPublicSession(e,s,now))).length;
 check(active<10||changed.length<=Math.max(10,Math.ceil(active*.5)),'mass_change');
 const candidateHash=digest(candidate),evidenceHash=digest(evidence??null);
 check(evidence?.schema==='market-days-source-proof-v1'&&evidence.date===candidate.asOfDate&&evidence.baseHash===binding.baseHash&&evidence.candidateHash===candidateHash&&typeof evidence.runId==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(evidence.runId)&&Array.isArray(evidence.observations),'evidence_binding_mismatch');
 check(evidence.observations.length===changed.length&&new Set(evidence.observations.map(o=>o?.id)).size===changed.length&&evidence.observations.every(o=>changed.some(e=>e.id===o?.id)),'evidence_id_set_mismatch');
 for(const e of changed){
  const p=old.get(e.id),a=e.application;
  check(announced(p)&&['open','waitlist'].includes(a.status),'only_announcement_to_verified_recruitment');
  check(!Object.hasOwn(e,'announcement'),'stale_announcement_field');
  check(identity(e)===identity(p)&&norm(e.location.venue)===norm(p.location.venue)&&e.location.region===p.location.region&&e.location.address===p.location.address,'identity_or_location_changed');
  check(e.startsOn===p.startsOn&&e.endsOn===p.endsOn,'date_change_requires_operator');
  check(a.checkedOn===candidate.asOfDate&&a.checkedOn>(research?priorAnnouncementDay(p,base.asOfDate,now):p.announcement.checkedOn),'same_day_or_older_verification');
  check(typeof a.url==='string'&&basicPublicLink(a.url)&&e.sources.some(s=>s.url===a.url),'registration_link_missing');
  check(allLinks(e).every(basicPublicLink),'unsafe_public_link');
  check(p.sources.every(s=>e.sources.some(n=>n.url===s.url&&n.kind===s.kind)),'original_announcement_source_removed');
  check(e.sessions.length===p.sessions.length&&p.sessions.every(s=>e.sessions.some(n=>n.id===s.id&&n.date===s.date&&n.groupId===s.groupId)),'session_identity_changed');
  for(const s of p.sessions){const n=e.sessions.find(x=>x.id===s.id);check((s.startTime===null||s.startTime===n.startTime)&&(s.endTime===null||s.endTime===n.endTime&&s.endDayOffset===n.endDayOffset),'known_time_changed');check(!['cancelled','closed','full'].includes(n.availability),'session_status_requires_operator')}
  check(e.sessions.some(s=>sessionState(e,s,now)===a.status),'recruitment_not_effective');
  if(p.fees.visibility==='published')check(same(p.fees,e.fees),'known_fee_change_requires_operator');
  check(!base.events.some(other=>other.id!==e.id&&identity(other)===identity(e)&&other.sessions.some(s=>e.sessions.some(n=>n.date===s.date))),'possible_duplicate_event');
 }
 // Keep exact original input hashes above. Rebind ONLY the local projected evidence
 // to the exact projected base/candidate for the real bound-3 validation function.
 // Never expose these projected documents or simulated receipt IDs as a handoff.
 const prior=projection(base),recruitment=projection(candidate),projectedBinding={baseVersion:binding.baseVersion,baseEpoch:binding.baseEpoch,baseHash:digest(prior)};
 const proof={...structuredClone(evidence),baseHash:projectedBinding.baseHash,candidateHash:digest(recruitment)};
 const stop=Symbol('offline_receive_boundary'),calls=[];let staged=null;
 const env={MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-3',MARKET_AUTONOMOUS_TARGET:'dev-preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co',MARKET_AUTONOMOUS_V10:'1',MARKET_REMOTE_INTAKE:'true',INTAKE_AUTO_PUBLISH:'true',MARKET_DATA_BACKEND:'supabase',INTAKE_AUTO_POLICY:'risk-v1'};
 try{
  const result=await runAutonomousIntake({envelope:{contract:'risk-v1-bound-3',binding:projectedBinding,candidate:recruitment,evidence:proof},env,now,rpc:async(name,args)=>{
   calls.push(name);
   if(name==='market_receipt')return null;
   if(name==='market_read_bundle')return {current:prior,versionId:bundle.versionId,epoch:bundle.epoch,action:'publish'};
   if(name==='market_receive'){staged=args;throw stop}
   throw Error('unexpected_offline_rpc:'+name);
  }});
  throw Error('bound3_review_blocked:'+JSON.stringify(result.body?.summary?.autoGate??result.body?.state));
 }catch(error){if(error!==stop||!staged)throw error}
 check(staged.summary_doc.autoGate.eligible&&staged.summary_doc.appliedCount===changed.length&&staged.review_doc.applied.every(id=>changed.some(e=>e.id===id)),'projected_applied_mismatch');
 const projectedEvents=new Map(staged.proposal_doc.events.map(e=>[e.id,e]));
 check(projectedEvents.size===recruitment.events.length&&recruitment.events.every(e=>same(projectedEvents.get(e.id),e)),'projected_proposal_mismatch');
 // Rebuild only from approved original base and exact reviewed transition records.
 const proposed={...structuredClone(base),asOfDate:candidate.asOfDate,events:base.events.map(e=>structuredClone(next.get(e.id))),coverage:{...base.coverage,...totals(candidate)}};
 validate(proposed,validateIndexedCandidate);
 const reviewBinding={...binding,date:candidate.asOfDate,runId:evidence.runId,candidateHash,evidenceHash,proposalHash:digest(proposed)};
 return {policy:TRANSITION_REVIEW,status:'REVIEW_ONLY_TRANSITION_PASS',binding,reviewBinding,candidateHash,evidenceHash,proposalHash:reviewBinding.proposalHash,transitionIds:changed.map(e=>e.id),retainedUnchanged:base.events.length-changed.length,events:proposed.events.length,sessions:proposed.events.reduce((n,e)=>n+e.sessions.length,0),offlineCalls:calls,blockers:['v11_release_not_authorized','requires_per_batch_operator_approval','gas_and_database_integration_pending'],stageEligible:false,publishable:false,writes:false,network:false,receipt:null,confirmation:null,proposed};
}

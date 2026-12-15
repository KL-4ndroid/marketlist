// Isolated DEV review coordinator. NOT a publication policy or an intake route.
// All child engines execute against in-memory projections, with original input hashes checked first.
import {createHash} from 'node:crypto';
import {digest,validateIndexedCandidate} from './engine.mjs';
import {validateResearchAnnouncementSnapshot} from './announcement-review.mjs';
import {previewBaselineMigration} from './baseline-migration-review.mjs';
import {reviewAnnouncementResearch,reviewHypotheticalAnnouncementResearch,reviewAnnouncementRefresh,reviewLifecycleDossier} from './announcement-research-review.mjs';
import {reviewHypotheticalAnnouncementTransitions} from './announcement-transition-review.mjs';
import {runAutonomousIntake} from '../repository/autonomous-intake.mjs';
import {todayTW,isPublicSession} from '../../public/data.js';
export const REVIEW_CONTRACT='announcement-integrated-review-dev-v1';
const require=(b,m)=>{if(!b)throw Error(m)};
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>digest(a)===digest(b);
const json=v=>Buffer.from(JSON.stringify(v),'utf8');
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const ver=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const announced=e=>e.application.status==='announced';
const norm=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
const identity=e=>[e.name,e.organizer,e.location.city].map(norm).join('|');
const locked=Object.freeze({stageEligible:false,publishable:false,published:false,writes:false,network:false,receipt:null,confirmation:null});
const env={MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-3',MARKET_AUTONOMOUS_TARGET:'dev-preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co',MARKET_AUTONOMOUS_V10:'1',MARKET_REMOTE_INTAKE:'true',INTAKE_AUTO_PUBLISH:'true',MARKET_DATA_BACKEND:'supabase',INTAKE_AUTO_POLICY:'risk-v1'};
function parse(b){require(Buffer.isBuffer(b)&&b.length>0&&b.length<=4*1024*1024,'invalid_raw_document');const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));require(record(x),'invalid_document');return x}
function count(d){const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));for(const e of d.events){require(Object.hasOwn(regions,e.location.region),'invalid_region');regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}return {eventCount:d.events.length,sessionDateCount:d.events.reduce((n,e)=>n+e.sessions.length,0),regions}}
function coverage(d){require(Object.entries(count(d)).every(([k,v])=>same(d.coverage[k],v)),'coverage_mismatch')}
function doc(d,events,date=d.asOfDate){const x={...structuredClone(d),asOfDate:date,events:structuredClone(events)};x.coverage={...x.coverage,...count(x)};return x}
function legacy(d){const x=doc(d,d.events.filter(e=>!announced(e)));x.schemaVersion='1.0.0';delete x.labels.statuses.announced;return x}
function meta(d){const {asOfDate,events,coverage,...m}=d;return m}
function subsetProof(p,schema,baseHash,candidate,observations){return {schema,target:p.target,baseVersion:p.baseVersion,baseEpoch:p.baseEpoch,baseHash,candidateHash:digest(candidate),date:p.date,runId:p.runId,observations:structuredClone(observations)}}
function exactIds(items,ids){require(Array.isArray(items)&&items.length===ids.length&&new Set(items.map(o=>o?.id)).size===ids.length&&items.every(o=>record(o)&&ids.includes(o.id)),'proof_id_set_mismatch')}
// Reuse the real bound-3 intake up to, but never through, the RPC receive boundary.
async function legacyReview(base,candidate,proof,binding,now){
 const stop=Symbol('review_only'),calls=[];let proposal;
 const p={baseVersion:binding.baseVersion,baseEpoch:binding.baseEpoch,baseHash:digest(base)};
 try{const r=await runAutonomousIntake({env,now,envelope:{contract:'risk-v1-bound-3',binding:p,candidate,evidence:subsetProof(proof,'market-days-source-proof-v1',p.baseHash,candidate,proof.recruitment)},rpc:async(name,args)=>{
  calls.push(name);if(name==='market_receipt')return null;if(name==='market_read_bundle')return {current:base,versionId:p.baseVersion,epoch:p.baseEpoch,action:'publish'};
  if(name==='market_receive'){proposal=args;throw stop}throw Error('unexpected_rpc');
 }});throw Error('bound3_blocked:'+JSON.stringify(r.body?.summary?.autoGate??r.body?.state))}catch(e){if(e!==stop)throw e}
 const changes=candidate.events.filter(e=>!base.events.some(o=>o.id===e.id&&same(o,e)));
 require(proposal?.summary_doc?.autoGate?.eligible&&proposal.review_doc.applied.length===changes.length&&proposal.review_doc.applied.every(id=>changes.some(e=>e.id===id)),'legacy_applied_mismatch');
 require(proposal.proposal_doc.events.length===candidate.events.length&&candidate.events.every(e=>proposal.proposal_doc.events.some(o=>o.id===e.id&&same(o,e))),'legacy_proposal_mismatch');
 return {ids:changes.map(e=>e.id),calls};
}
export async function reviewIntegrated({baseBytes,approvedBinding,candidateBytes,evidenceBytes,now}){
 require(now instanceof Date&&Number.isFinite(+now),'actual_clock_required');
 const b=parse(baseBytes),c=parse(candidateBytes),p=parse(evidenceBytes);
 const hypothetical=b.contract==='announcement-research-baseline-dev-v1'&&b.researchOnly===true&&b.snapshot?.schemaVersion==='1.1.0';
 require((b.contract==='risk-v1-bound-3'&&b.snapshot?.schemaVersion==='1.0.0'||hypothetical)&&b.target==='dev-preview'&&ver(b.baseVersion)&&ver(b.baseEpoch)&&hash(b.baseHash)&&digest(b.snapshot)===b.baseHash,'base_contract_or_hash');
 const binding={target:b.target,baseVersion:b.baseVersion,baseEpoch:b.baseEpoch,baseHash:b.baseHash,baseRawSha256:sha(baseBytes)};
 require(approvedBinding&&same(binding,approvedBinding),'operator_base_binding_mismatch');
 const date=todayTW(now),candidateHash=digest(c);
 require(p.schema===REVIEW_CONTRACT&&p.target===binding.target&&p.baseVersion===binding.baseVersion&&p.baseEpoch===binding.baseEpoch&&p.baseHash===binding.baseHash&&p.candidateHash===candidateHash&&p.date===date&&typeof p.runId==='string'&&/^auto-v10-[A-Za-z0-9_-]{1,55}$/.test(p.runId),'integrated_proof_binding');
 require(Array.isArray(p.announcements)&&Array.isArray(p.recruitment)&&Array.isArray(p.lifecycle)&&p.announcements.length+p.recruitment.length+p.lifecycle.length<=5000,'proof_arrays_required');
 const base=hypothetical?b.snapshot:previewBaselineMigration(b.snapshot,b.baseHash).proposed;
 validateResearchAnnouncementSnapshot(base,validateIndexedCandidate);validateResearchAnnouncementSnapshot(c,validateIndexedCandidate);
 require(base.asOfDate<=date&&c.asOfDate===date&&same(meta(base),meta(c)),'candidate_date_or_metadata');coverage(base);coverage(c);
 const old=new Map(base.events.map(e=>[e.id,e])),next=new Map(c.events.map(e=>[e.id,e]));
 require([...old.keys()].every(id=>next.has(id)),'existing_event_removed');
 const changed=c.events.filter(e=>!old.has(e.id)||!same(old.get(e.id),e));
 const newAnnouncements=changed.filter(e=>!old.has(e.id)&&announced(e));
 const refreshes=changed.filter(e=>old.has(e.id)&&announced(old.get(e.id))&&announced(e));
 const transitions=changed.filter(e=>old.has(e.id)&&announced(old.get(e.id))&&!announced(e));
 const recruitment=changed.filter(e=>!announced(e)&&(!old.has(e.id)||!announced(old.get(e.id))));
 require(changed.length===newAnnouncements.length+refreshes.length+transitions.length+recruitment.length,'announcement_change_requires_separate_review');
 // Major status/dates/venue changes are dossier-only even if ordinary bound-3 could accept them.
 for(const e of changed){const prior=old.get(e.id);require(!['cancelled','upcoming'].includes(e.application.status)&&!e.sessions.some(n=>n.availability==='cancelled'&&!prior?.sessions.some(s=>s.id===n.id&&s.availability==='cancelled')),'lifecycle_change_requires_dossier');
 if(prior)require(prior.startsOn===e.startsOn&&prior.endsOn===e.endsOn&&norm(prior.location.venue)===norm(e.location.venue)&&prior.sessions.every(s=>e.sessions.some(n=>n.id===s.id&&n.date===s.date)),'lifecycle_change_requires_dossier');}
 require(!changed.some(e=>!announced(e)&&Object.hasOwn(e,'announcement')),'stale_announcement_field');
 // Global checks before splitting into lanes: no cross-lane duplicates or session ID reassignment.
 const owners=new Map(base.events.flatMap(e=>e.sessions.map(s=>[s.id,e.id])));
 for(const e of changed){require(!e.sessions.some(s=>owners.has(s.id)&&owners.get(s.id)!==e.id),'session_owner_conflict');require(!c.events.some(o=>o.id!==e.id&&identity(o)===identity(e)&&o.sessions.some(s=>e.sessions.some(n=>n.date===s.date))),'possible_duplicate_event')}
 const active=base.events.filter(e=>e.sessions.some(s=>isPublicSession(e,s,now))).length;
 const existingChanges=changed.filter(e=>old.has(e.id)).length;
 require(active<10||existingChanges<=Math.max(10,Math.ceil(active*.5)),'mass_change');
 exactIds(p.announcements,[...newAnnouncements,...refreshes].map(e=>e.id));exactIds(p.recruitment,[...recruitment,...transitions].map(e=>e.id));
 require(new Set(p.lifecycle.map(o=>o?.id)).size===p.lifecycle.length&&p.lifecycle.every(o=>record(o)&&old.has(o.id)&&!changed.some(e=>e.id===o.id)),'lifecycle_conflicting_change');
 const lanes={announcements:[],refreshes:[],recruitment:[],transitions:[],lifecycle:[]};
 if(newAnnouncements.length){
  const sub=doc(base,[...base.events,...newAnnouncements],date);
  const r=(hypothetical?reviewHypotheticalAnnouncementResearch:reviewAnnouncementResearch)({baseBytes,approvedBinding,candidateBytes:json(sub),evidenceBytes:json(subsetProof(p,'market-days-announcement-research-proof-v1',b.baseHash,sub,p.announcements.filter(o=>newAnnouncements.some(e=>e.id===o.id)))),now});
  require(r.added.length===newAnnouncements.length,'announcement_review_mismatch');lanes.announcements=r.added;
 }
 if(refreshes.length){require(hypothetical,'refresh_requires_v11_research_base');for(const e of refreshes)lanes.refreshes.push(reviewAnnouncementRefresh(old.get(e.id),e,p.announcements.find(o=>o.id===e.id),base.asOfDate,now));}
 if(recruitment.length){
  const prior=legacy(base),ids=new Set(recruitment.map(e=>e.id));const sub=doc(prior,[...prior.events.map(e=>ids.has(e.id)?next.get(e.id):e),...recruitment.filter(e=>!old.has(e.id))],date);
  const r=await legacyReview(prior,sub,{...p,recruitment:p.recruitment.filter(o=>ids.has(o.id))},binding,now);lanes.recruitment=r.ids;
 }
 if(transitions.length){
  require(hypothetical,'transition_requires_v11_research_base');const ids=new Set(transitions.map(e=>e.id));const sub=doc(base,base.events.map(e=>ids.has(e.id)?next.get(e.id):e),date);
  const r=await reviewHypotheticalAnnouncementTransitions({bundle:{action:'publish',researchOnly:true,versionId:b.baseVersion,epoch:b.baseEpoch,current:base},approvedBinding:{target:b.target,baseVersion:b.baseVersion,baseEpoch:b.baseEpoch,baseHash:b.baseHash},candidate:sub,evidence:subsetProof(p,'market-days-source-proof-v1',b.baseHash,sub,p.recruitment.filter(o=>ids.has(o.id))),now});
  require(r.transitionIds.length===ids.size,'transition_review_mismatch');lanes.transitions=r.transitionIds;
 }
 if(p.lifecycle.length){const r=reviewLifecycleDossier({baseBytes,approvedBinding,evidenceBytes:json({...subsetProof(p,'market-days-lifecycle-dossier-v1',b.baseHash,c,p.lifecycle)}),now});lanes.lifecycle=r.items}
 // Do not expose a proposal to a release path. Dossiers are NOT applied changes.
 const proposed=doc(base,[...base.events.map(e=>next.get(e.id)),...c.events.filter(e=>!old.has(e.id))],date);
 validateResearchAnnouncementSnapshot(proposed,validateIndexedCandidate);coverage(proposed);
 const blockers=['v11_release_not_authorized','requires_per_batch_operator_approval','database_gas_contract_pending',...(hypothetical?['hypothetical_base_not_live']:[]),...(lanes.lifecycle.length?['lifecycle_operator_review_required']:[])];
 const reviewBinding={...binding,date,runId:p.runId,candidateHash,evidenceHash:digest(p),proposalHash:digest(proposed),candidateRawSha256:sha(candidateBytes),evidenceRawSha256:sha(evidenceBytes)};
 return {contract:REVIEW_CONTRACT,status:changed.length||lanes.lifecycle.length?'REVIEW_ONLY_INTEGRATED_PASS':'REVIEW_ONLY_NO_DELTA',reviewBinding,lanes,retainedUnchanged:base.events.length-existingChanges,counts:count(proposed),blockers,proposed,...locked};
}

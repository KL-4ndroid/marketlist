// Proposed DEV research contract, intentionally NOT a delivery or publication interface.
// Evidence fields are assertions to review, not independent source authentication.
import {createHash} from 'node:crypto';
import {digest,validateIndexedCandidate} from './engine.mjs';
import {basicPublicLink} from './risk-policy.mjs';
import {previewBaselineMigration} from './baseline-migration-review.mjs';
import {validateAnnouncementSnapshot,validateResearchAnnouncementSnapshot} from './announcement-review.mjs';
import {todayTW,isPublicSession} from '../../public/data.js';
export const RESEARCH_POLICY='announcement-research-review-dev-v1';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const same=(a,b)=>digest(a)===digest(b);
const raw=b=>createHash('sha256').update(b).digest('hex');
const text=v=>typeof v==='string'&&v.trim().length>=1&&v.length<=4000;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00+08:00'))&&todayTW(new Date(v+'T12:00:00+08:00'))===v;
const version=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const announced=e=>e.application.status==='announced';
const norm=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
const identity=e=>[e.name,e.organizer,e.location.city].map(norm).join('|');
const official=new Set(['organizer_announcement','organizer_platform_listing']);
const runId=v=>typeof v==='string'&&/^auto-v10-[A-Za-z0-9_-]{1,55}$/.test(v);
const isHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const limits={base:4*1024*1024,candidate:4*1024*1024,evidence:4*1024*1024};
function parseBytes(bytes,key){
 check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=limits[key],'raw_'+key+'_size_or_type');
 // Reject malformed UTF-8 instead of silently replacing bytes.
 const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 check(record(doc),'raw_'+key+'_document');return doc;
}
function readBase(baseBytes,approvedBinding,now,{allowHypothetical=false}={}){
 check(now instanceof Date&&Number.isFinite(+now),'actual_clock_required');
 const b=parseBytes(baseBytes,'base');
 const hypothetical=allowHypothetical&&b.contract==='announcement-research-baseline-dev-v1'&&b.researchOnly===true&&b.snapshot?.schemaVersion==='1.1.0';
 check((b.contract==='risk-v1-bound-3'||hypothetical)&&b.target==='dev-preview'&&version(b.baseVersion)&&version(b.baseEpoch)&&isHash(b.baseHash)&&b.snapshot&&digest(b.snapshot)===b.baseHash,'base_contract_or_hash');
 const binding={target:b.target,baseVersion:b.baseVersion,baseEpoch:b.baseEpoch,baseHash:b.baseHash,baseRawSha256:raw(baseBytes)};
 check(approvedBinding&&same(approvedBinding,binding),'operator_base_binding_mismatch');
 check(b.snapshot.asOfDate<=todayTW(now),'future_base');
 if(hypothetical){
  validateResearchAnnouncementSnapshot(b.snapshot,validateIndexedCandidate);
  return {binding,base:b.snapshot,migrationHash:null,hypothetical:true};
 }
 // This is a historical/candidate migration preview. It is never an approved v1.1 base.
 const migrated=previewBaselineMigration(b.snapshot,b.baseHash);
 validateAnnouncementSnapshot(migrated.proposed,validateIndexedCandidate);
 return {binding,base:migrated.proposed,migrationHash:migrated.proposalHash,hypothetical:false};
}
function totals(d){const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));for(const e of d.events){check(Object.hasOwn(regions,e.location.region),'unknown_region');regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}return {eventCount:d.events.length,sessionDateCount:d.events.reduce((n,e)=>n+e.sessions.length,0),regions}}
function metadata(d){const {asOfDate,events,coverage,...rest}=d;return rest}
function sameDayInstant(v,now){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&day(v.slice(0,10))&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=+now&&todayTW(new Date(v))===todayTW(now)}
function linkChecks(urls,checks){const unique=new Set(urls);return Array.isArray(checks)&&checks.length===unique.size&&new Set(checks.map(c=>c?.url)).size===unique.size&&checks.every(c=>c&&unique.has(c.url)&&c.result==='basic_pass'&&basicPublicLink(c.url))}
export function announcementFacts(e){return {name:e.name,organizer:e.organizer,city:e.location.city,venue:e.location.venue,dates:[...new Set(e.sessions.map(s=>s.date))].sort(),marketBasis:e.announcement.marketBasis}}
const locked={stageEligible:false,publishable:false,writes:false,network:false,receipt:null,confirmation:null};
function proofEnvelope(e,binding,candidateHash,now){
 check(e.schema==='market-days-announcement-research-proof-v1'&&e.target===binding.target&&e.baseVersion===binding.baseVersion&&e.baseEpoch===binding.baseEpoch&&e.baseHash===binding.baseHash&&e.candidateHash===candidateHash&&e.date===todayTW(now)&&runId(e.runId)&&Array.isArray(e.observations)&&e.observations.length<=5000,'research_proof_binding');
 check(new Set(e.observations.map(o=>o?.id)).size===e.observations.length&&e.observations.every(o=>record(o)&&text(o.id)),'duplicate_or_invalid_observation');
}
function checkNew(e,o,now){
 const a=e.announcement, indexed=a.verification==='indexed';
 check(typeof e.location.address==='string'&&e.location.address.trim().length>0||e.location.address===null,'invalid_address');
 check(e.sessions.every(s=>s.groupId===null||typeof s.groupId==='string'&&s.groupId.trim().length>0),'invalid_group_id');
 check(e.sources.every(s=>basicPublicLink(s.url))&&basicPublicLink(a.url)&&official.has(a.kind),'unsafe_or_nonofficial_source');
 check(e.application.eligibilityNote===null&&e.application.notes===null,'invented_recruitment_notes');
 check(text(a.summary)&&a.summary.trim().length>=12&&text(a.marketBasis),'insufficient_announcement_facts');
 check(e.startsOn>=todayTW(now)&&e.sessions.every(s=>s.date>=todayTW(now))&&e.sessions.some(s=>isPublicSession(e,s,now)),'announcement_not_future_or_active');
 const facts=announcementFacts(e);
 check(facts.dates[0]===e.startsOn&&facts.dates.at(-1)===e.endsOn,'event_range_session_mismatch');
 check(o&&o.id===e.id&&o.eventHash===digest(e)&&o.kind===a.kind&&o.url===a.url&&same(o.facts,facts)&&o.summary===a.summary&&sameDayInstant(o.observedAt,now)&&linkChecks(e.sources.map(s=>s.url),o.linkChecks),'announcement_proof_mismatch');
 check(e.sources.some(s=>s.url===a.url&&s.kind===a.kind),'announcement_source_mismatch');
 if(indexed){
  check(a.checkedOn===null&&a.observedAt===o.observedAt&&a.sourceMethod===o.sourceMethod&&['public_index','public_listing'].includes(o.sourceMethod)&&o.directVerified===false&&o.checkedAt===null,'indexed_must_not_claim_direct');
  // First research proposal is deliberately date/place only. Known time/fee claims need direct evidence.
  check(e.sessions.every(s=>s.startTime===null&&s.endTime===null&&s.endDayOffset===0)&&e.fees.visibility==='unpublished'&&e.fees.notes===null,'indexed_time_fee_requires_direct_review');
 }else{
  check(a.verification==='direct'&&a.checkedOn===todayTW(now)&&o.directVerified===true&&o.sourceMethod==='organizer_page'&&o.checkedAt===o.observedAt,'direct_announcement_proof_mismatch');
  check(!Object.hasOwn(a,'observedAt')&&!Object.hasOwn(a,'sourceMethod'),'mixed_announcement_evidence');
 }
}
// Prior indexed observation date is NOT a direct check date. This helper is only
// for the hypothetical v1.1 research continuation and never sets checkedOn.
export function priorAnnouncementDay(e,baseDate,now){
 const a=e.announcement;
 if(a?.verification==='direct'){check(day(a.checkedOn)&&a.checkedOn<=baseDate,'prior_announcement_date_invalid');return a.checkedOn}
 check(a?.verification==='indexed'&&a.checkedOn===null&&['public_index','public_listing'].includes(a.sourceMethod)&&typeof a.observedAt==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(a.observedAt)&&Number.isFinite(Date.parse(a.observedAt))&&Date.parse(a.observedAt)<=+now,'prior_index_observation_invalid');
 const d=todayTW(new Date(a.observedAt));check(d<=baseDate&&sameDayInstant(a.observedAt,new Date(a.observedAt)),'prior_index_observation_invalid');return d;
}
// Promote an indexed announcement to direct, or refresh an existing direct announcement.
// No date/identity/session migration or correction of already-known fee/time facts here.
export function reviewAnnouncementRefresh(prior,next,observation,baseDate,now){
 check(announced(prior)&&announced(next)&&next.announcement?.verification==='direct','refresh_requires_direct_announcement');
 check(prior.id===next.id&&identity(prior)===identity(next)&&same(prior.location,next.location)&&same(prior.categories,next.categories),'refresh_identity_changed');
 check(prior.startsOn===next.startsOn&&prior.endsOn===next.endsOn&&prior.sessions.length===next.sessions.length&&prior.sessions.every(s=>next.sessions.some(n=>n.id===s.id&&n.date===s.date&&n.groupId===s.groupId)),'refresh_session_changed');
 check(next.announcement.checkedOn>priorAnnouncementDay(prior,baseDate,now),'refresh_same_day_or_older');
 check(prior.sources.every(s=>next.sources.some(n=>n.url===s.url&&n.kind===s.kind)),'refresh_original_source_removed');
 for(const s of prior.sessions){const n=next.sessions.find(v=>v.id===s.id);check((s.startTime===null||s.startTime===n.startTime)&&(s.endTime===null||s.endTime===n.endTime&&s.endDayOffset===n.endDayOffset),'refresh_known_time_changed')}
 if(prior.fees.visibility==='published')check(same(prior.fees,next.fees),'refresh_known_fee_changed');
 checkNew(next,observation,now);
 return {id:next.id,from:prior.announcement.verification,to:'direct',checkedOn:next.announcement.checkedOn,observedAt:observation.observedAt,...locked};
}
// Full-snapshot addition-only review. Old rows may not be altered or removed, including historical unknowns.
// Even an internally consistent indexed preview remains excluded from the existing display validator.
export function reviewAnnouncementResearch(input){return reviewResearchAdditions(input,false)}
// Explicit hypothetical-only path, never selected by live intake or public display.
export function reviewHypotheticalAnnouncementResearch(input){return reviewResearchAdditions(input,true)}
function reviewResearchAdditions({baseBytes,approvedBinding,candidateBytes,evidenceBytes,now},hypotheticalOnly){
 const {binding,base,migrationHash,hypothetical}=readBase(baseBytes,approvedBinding,now,{allowHypothetical:hypotheticalOnly});
 check(hypothetical===hypotheticalOnly,'research_baseline_mode_mismatch');
 const candidate=parseBytes(candidateBytes,'candidate'),evidence=parseBytes(evidenceBytes,'evidence');
 validateResearchAnnouncementSnapshot(candidate,validateIndexedCandidate);
 check(candidate.asOfDate===todayTW(now)&&candidate.asOfDate>=base.asOfDate&&same(metadata(candidate),metadata(base)),'research_candidate_metadata');
 check(Object.entries(totals(candidate)).every(([k,v])=>same(candidate.coverage[k],v)),'research_coverage_mismatch');
 const old=new Map(base.events.map(e=>[e.id,e])),next=new Map(candidate.events.map(e=>[e.id,e]));
 check([...old].every(([id,e])=>next.has(id)&&same(e,next.get(id))),'existing_event_changed_or_missing');
 const added=candidate.events.filter(e=>!old.has(e.id));
 check(added.length>0&&added.every(announced),'only_new_announcements');
 const candidateHash=digest(candidate);proofEnvelope(evidence,binding,candidateHash,now);
 check(evidence.observations.length===added.length&&evidence.observations.every(o=>added.some(e=>e.id===o.id)),'observation_set_mismatch');
 for(const e of added){
  check(!candidate.events.some(x=>x.id!==e.id&&identity(x)===identity(e)&&x.sessions.some(s=>e.sessions.some(n=>s.date===n.date))),'possible_duplicate_event');
  checkNew(e,evidence.observations.find(o=>o.id===e.id),now);
 }
 const proposed={...structuredClone(base),asOfDate:candidate.asOfDate,events:[...structuredClone(base.events),...structuredClone(added)],coverage:{...base.coverage,...totals(candidate),type:'announcement_research_review',notes:'離線公告研究預審，不是發布快照。'}};
 validateResearchAnnouncementSnapshot(proposed,validateIndexedCandidate);
 const reviewBinding={...binding,date:candidate.asOfDate,runId:evidence.runId,candidateHash,evidenceHash:digest(evidence),proposalHash:digest(proposed),candidateRawSha256:raw(candidateBytes),evidenceRawSha256:raw(evidenceBytes)};
 return {policy:RESEARCH_POLICY,status:'REVIEW_ONLY_RESEARCH_PASS',reviewBinding,migrationHash,added:added.map(e=>({id:e.id,verification:e.announcement.verification,checkedOn:e.announcement.checkedOn,observedAt:evidence.observations.find(o=>o.id===e.id).observedAt})),retainedUnchanged:base.events.length,blockers:['v11_migration_not_authorized','indexed_display_and_release_contract_pending','per_batch_operator_approval_required','gas_and_database_integration_pending'],...locked,proposed};
}
// Exception dossier only: no mutation/proposed snapshot. A direct event announcement is NOT
// evidence of recruitment availability, cancellation is not inferred from missing data.
export function reviewLifecycleDossier({baseBytes,approvedBinding,evidenceBytes,now}){
 const {binding,base,hypothetical}=readBase(baseBytes,approvedBinding,now,{allowHypothetical:true}),proof=parseBytes(evidenceBytes,'evidence');
 check(proof.schema==='market-days-lifecycle-dossier-v1'&&proof.target===binding.target&&proof.baseVersion===binding.baseVersion&&proof.baseEpoch===binding.baseEpoch&&proof.baseHash===binding.baseHash&&proof.date===todayTW(now)&&runId(proof.runId)&&Array.isArray(proof.observations)&&proof.observations.length>0&&proof.observations.length<=5000,'lifecycle_binding');
 check(new Set(proof.observations.map(o=>o?.id)).size===proof.observations.length,'duplicate_lifecycle_observation');
 const items=[];
 for(const o of proof.observations){
  const e=base.events.find(e=>e.id===o?.id);
  check(e&&o.eventHash===digest(e)&&['cancelled','postponed','upcoming'].includes(o.action),'lifecycle_event_binding');
  const expected={name:e.name,organizer:e.organizer,city:e.location.city,venue:e.location.venue,dates:[...new Set(e.sessions.map(s=>s.date))].sort()};
  check(same(o.eventFacts,expected)&&e.sessions.some(s=>isPublicSession(e,s,now)),'lifecycle_identity_or_active_mismatch');
  check(o.kind==='organizer_announcement'&&o.directVerified===true&&o.sourceMethod==='organizer_page'&&basicPublicLink(o.url)&&sameDayInstant(o.checkedAt,now)&&text(o.facts)&&o.facts.trim().length>=12&&linkChecks([o.url],o.linkChecks),'lifecycle_direct_evidence_required');
  // A claim must explicitly indicate what changes; no guessed dates, no cancellation from absence.
  if(o.action==='cancelled')check(same(o.cancelledDates,expected.dates)&&o.newDates===null&&o.opensOn===null&&o.opensAt===null,'full_cancellation_requires_explicit_dates');
  if(o.action==='postponed')check(o.cancelledDates===null&&o.opensOn===null&&o.opensAt===null&&(o.newDates===null||Array.isArray(o.newDates)&&o.newDates.length>0&&o.newDates.every(d=>day(d)&&d>=todayTW(now))&&new Set(o.newDates).size===o.newDates.length&&[...o.newDates].sort()[0]>expected.dates[0]),'postponed_dates_invalid');
  if(o.action==='upcoming'){
   check(o.cancelledDates===null&&o.newDates===null&&day(o.opensOn)&&o.opensOn>=todayTW(now)&&o.opensOn<=e.endsOn,'opening_date_invalid');
   check(o.opensAt===null||typeof o.opensAt==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-]\d{2}:\d{2})$/.test(o.opensAt)&&Number.isFinite(Date.parse(o.opensAt))&&Date.parse(o.opensAt)>+now&&todayTW(new Date(o.opensAt))===o.opensOn,'opening_instant_invalid');
   check(o.opensOn>todayTW(now)||o.opensAt!==null,'same_day_unknown_opening_time');
  }
  items.push({id:e.id,action:o.action,reviewStatus:'OPERATOR_REVIEW_REQUIRED',eventHash:o.eventHash,source:o.url,checkedAt:o.checkedAt,facts:o.facts,oldDates:expected.dates,cancelledDates:o.cancelledDates,newDates:o.newDates,opensOn:o.opensOn,opensAt:o.opensAt});
 }
 return {policy:RESEARCH_POLICY,status:'REVIEW_ONLY_LIFECYCLE_DOSSIER',baselineType:hypothetical?'hypothetical_v11_research':'v10_migration_review',reviewBinding:{...binding,date:proof.date,runId:proof.runId,evidenceHash:digest(proof),evidenceRawSha256:raw(evidenceBytes)},items,blockers:['lifecycle_contract_and_operator_review_required','no_publication_proposal'],...locked};
}

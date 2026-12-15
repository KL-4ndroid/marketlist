import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {reviewAnnouncementResearch as review,reviewLifecycleDossier as lifecycle,announcementFacts} from '../../backend/intake/announcement-research-review.mjs';
import {digest,validateCandidate,validateIndexedCandidate} from '../../backend/intake/engine.mjs';
import {validateAnnouncementSnapshot,migrateAnnouncementBase} from '../../backend/intake/announcement-review.mjs';
import {validateDisplaySnapshot,validateSnapshot} from '../../public/data.js';
const now=new Date('2026-12-15T10:00:00+08:00'),date='2026-12-15',at='2026-12-15T09:30:00+08:00';
const url='https://market.example.com/fixture-announcement',reg='https://market.example.com/fixture-registration';
const json=v=>Buffer.from(JSON.stringify(v)+'\n');const sha=b=>createHash('sha256').update(b).digest('hex');
// ALL fabricated fixtures. No real URLs, research, handoff or publication.
function preview(id='fixture-new',kind='indexed'){
 const e={id,name:'測試活動 '+id,organizer:'測試主辦',categories:['craft'],location:{region:'south',city:'臺南市',venue:'測試場地',address:null},startsOn:'2027-01-09',endsOn:'2027-01-10',sessions:['2027-01-09','2027-01-10'].map(date=>({id:id+':'+date,date,startTime:null,endTime:null,endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported',groupId:id+':g1'})),application:{status:'announced',url:null,method:null,loginProvider:null,deadlineType:'unpublished',deadlineDate:null,deadlineAt:null,waitlistFrom:null,eligibleCategories:[],eligibilityNote:null,checkedOn:null,evidence:null,notes:null},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null,notes:null},sources:[{kind:'organizer_announcement',url}],announcement:{kind:'organizer_announcement',verification:kind,url,checkedOn:kind==='indexed'?null:date,summary:'虛構測試：主辦公告一月9、10日臺南測試場地市集',marketBasis:'測試主辦公告品牌市集'}};
 if(kind==='indexed')Object.assign(e.announcement,{observedAt:at,sourceMethod:'public_index'});return e;
}
function recruit(id='fixture-old',unknown=false){const e=preview(id,'direct');delete e.announcement;e.application={...e.application,status:unknown?'unverified':'open',url:reg,method:'organizer_portal',checkedOn:unknown?null:'2026-12-14',evidence:unknown?null:'organizer_status'};e.sources.push({kind:'organizer_announcement',url:reg});return e;}
function tally(d){const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));for(const e of d.events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}d.coverage={...d.coverage,eventCount:d.events.length,sessionDateCount:d.events.reduce((n,e)=>n+e.sessions.length,0),regions};return d}
function observation(e){const a=e.announcement,indexed=a.verification==='indexed';return {id:e.id,eventHash:digest(e),kind:a.kind,url:a.url,facts:announcementFacts(e),summary:a.summary,observedAt:at,checkedAt:indexed?null:at,directVerified:!indexed,sourceMethod:indexed?a.sourceMethod:'organizer_page',linkChecks:e.sources.map(s=>({url:s.url,result:'basic_pass'}))}}
function setup(snapshot){
 const base=snapshot?structuredClone(snapshot):tally({schemaVersion:'1.0.0',title:'測試快照',asOfDate:'2026-12-14',locale:'zh-TW',timezone:'Asia/Taipei',labels:{regions:{south:'南部'},categories:{craft:'文創'},statuses:{open:'招募中',unverified:'待確認'},verification:{organizer_status:'主辦公告'},deadlineTypes:{unpublished:'未公布',date:'日期'},feeVisibility:{published:'公開',unpublished:'未公布'}},coverage:{type:'synthetic',notes:'測試專用'},events:[recruit(),recruit('fixture-unknown',true)]});
 const envelope={contract:'risk-v1-bound-3',target:'dev-preview',baseVersion:'999',baseEpoch:'1000',baseHash:digest(base),snapshot:base};
 const candidate=migrateAnnouncementBase(base,validateIndexedCandidate);candidate.asOfDate=date;candidate.events.push(preview());tally(candidate);
 const evidence={schema:'market-days-announcement-research-proof-v1',target:envelope.target,baseVersion:envelope.baseVersion,baseEpoch:envelope.baseEpoch,baseHash:envelope.baseHash,candidateHash:digest(candidate),date,runId:'auto-v10-fixture-only',observations:[observation(candidate.events.at(-1))]};
 return {envelope,candidate,evidence,now};
}
const last=x=>x.candidate.events.at(-1);
function pack(x,{rebind=true}={}){const baseBytes=json(x.envelope),candidateBytes=json(x.candidate);if(rebind)x.evidence.candidateHash=digest(x.candidate);return {baseBytes,candidateBytes,evidenceBytes:json(x.evidence),now:x.now,approvedBinding:{target:x.envelope.target,baseVersion:x.envelope.baseVersion,baseEpoch:x.envelope.baseEpoch,baseHash:x.envelope.baseHash,baseRawSha256:sha(baseBytes)}}}
const change=(name,fn,re)=>test(name,()=>{const x=setup();fn(x);assert.throws(()=>review(pack(x)),re)});
const changeEvent=(name,fn,re)=>change(name,x=>{fn(last(x),x);x.evidence.observations[0]=observation(last(x))},re);
test('indexed date/place preview passes research only, legacy/direct display and intake reject it',()=>{const x=setup(),p=pack(x),r=review(p);assert.equal(r.status,'REVIEW_ONLY_RESEARCH_PASS');assert.deepEqual(r.proposed.events.slice(0,2),x.envelope.snapshot.events);assert.equal(r.added[0].checkedOn,null);assert.equal(r.added[0].observedAt,at);assert.equal(r.proposed.events.at(-1).application.checkedOn,null);for(const key of ['stageEligible','publishable','writes','network'])assert.equal(r[key],false);assert.equal(r.receipt,null);assert.equal(r.confirmation,null);assert.throws(()=>validateDisplaySnapshot(r.proposed));assert.throws(()=>validateAnnouncementSnapshot(r.proposed,validateIndexedCandidate));assert.throws(()=>validateSnapshot(r.proposed));assert.throws(()=>validateCandidate(r.proposed));assert.equal(r.reviewBinding.candidateRawSha256,sha(p.candidateBytes));assert.equal(r.reviewBinding.evidenceRawSha256,sha(p.evidenceBytes));assert.equal(r.reviewBinding.proposalHash,digest(r.proposed))});
test('direct and indexed announcements coexist in the research review',()=>{const x=setup();x.candidate.events.push(preview('fixture-direct','direct'));tally(x.candidate);x.evidence.observations.push(observation(last(x)));const r=review(pack(x));assert.deepEqual(r.added.map(a=>a.verification),['indexed','direct']);assert.equal(r.added[1].checkedOn,date);assert.equal(r.retainedUnchanged,2)});
test('direct-only candidate continues to pass existing direct display validator',()=>{const x=setup();x.candidate.events.pop();x.candidate.events.push(preview('fixture-direct','direct'));x.evidence.observations=[observation(last(x))];const r=review(pack(x));assert.equal(validateDisplaySnapshot(r.proposed),r.proposed)});
test('public listing method accepted without direct claim',()=>{const x=setup();last(x).announcement.sourceMethod='public_listing';x.evidence.observations=[observation(last(x))];assert.equal(review(pack(x)).added[0].verification,'indexed')});
changeEvent('missing venue',e=>e.location.venue='',/identity\/date\/venue/);
changeEvent('no event dates',e=>{e.sessions=[]},/missing confirmed sessions/);
changeEvent('unknown date must not be fabricated',e=>e.sessions[0].date='2027-02-30',/invalid or unconfirmed session/);
changeEvent('unsubstantiated date range',e=>e.startsOn='2027-01-08',/event_range_session_mismatch/);
changeEvent('fake registration link',e=>e.application.url=reg,/recruitment data must remain unknown/);
changeEvent('fake deadline',e=>e.application.deadlineDate='2026-12-31',/recruitment data must remain unknown/);
changeEvent('fake status checked date',e=>e.application.checkedOn=date,/recruitment data must remain unknown/);
changeEvent('indexed claimed direct checked date',e=>e.announcement.checkedOn=date,/invalid indexed announcement/);
changeEvent('indexed known time deferred',e=>e.sessions[0].startTime='10:00',/indexed_time_fee/);
changeEvent('indexed fake free fee deferred',e=>{e.fees.visibility='published';e.fees.options=[{label:'測試',amountTwd:0,unit:'per_day'}]},/indexed_time_fee/);
changeEvent('indexed notes must not advertise fees',e=>e.fees.notes='免費',/indexed_time_fee/);
changeEvent('unsafe IP source',e=>{e.announcement.url='https://127.0.0.1/a';e.sources[0].url=e.announcement.url},/announcement evidence/);
changeEvent('unsafe extra source',e=>e.sources.push({kind:'application',url:'https://market.example.com/a.exe'}),/announcement source mismatch/);
changeEvent('source not attributable to organizer',e=>{e.announcement.kind='public_recruitment_listing';e.sources[0].kind=e.announcement.kind},/announcement evidence/);
changeEvent('empty market basis',e=>e.announcement.marketBasis='',/announcement evidence/);
changeEvent('insufficient summary',e=>e.announcement.summary='市集',/insufficient_announcement_facts/);
changeEvent('event already ended',e=>{e.startsOn='2026-12-12';e.endsOn='2026-12-13';e.sessions[0].date=e.startsOn;e.sessions[1].date=e.endsOn},/announcement_not_future/);
change('old unknown is not silently edited',x=>x.candidate.events[1].name+='修改',/existing_event_changed/);
change('existing event cannot be removed',x=>{x.candidate.events.shift();tally(x.candidate)},/existing_event_changed/);
change('new recruitment not allowed in research additions',x=>{x.candidate.events.pop();x.candidate.events.push(recruit('fixture-extra'));tally(x.candidate)},/only_new_announcements/);
changeEvent('same identity and overlapping date under other ID',e=>e.name='測試活動 fixture-old',/possible_duplicate_event/);
changeEvent('other event session ID reused',(e,x)=>e.sessions[0].id=x.candidate.events[0].sessions[0].id,/duplicate session ID/);
change('labels altered',x=>x.candidate.labels.statuses.announced='新的名稱',/wrong schema or reserved label/);
change('coverage falsified',x=>x.candidate.coverage.eventCount=999,/research_coverage/);
change('unknown original base event hash',x=>x.envelope.baseHash='0'.repeat(64),/base_contract_or_hash/);
change('wrong target',x=>x.envelope.target='production',/base_contract_or_hash/);
change('stale proof day',x=>x.evidence.date='2026-12-14',/research_proof_binding/);
change('wrong proof epoch',x=>x.evidence.baseEpoch='998',/research_proof_binding/);
change('wrong run ID',x=>x.evidence.runId='fixture',/research_proof_binding/);
change('missing proof',x=>x.evidence.observations=[],/observation_set/);
change('duplicate proof',x=>x.evidence.observations.push(structuredClone(x.evidence.observations[0])),/duplicate_or_invalid_observation/);
change('proof facts do not match venue',x=>x.evidence.observations[0].facts.venue='不同地點',/announcement_proof_mismatch/);
change('proof summary differs',x=>x.evidence.observations[0].summary='假摘要',/announcement_proof_mismatch/);
change('proof event hash differs',x=>x.evidence.observations[0].eventHash='0'.repeat(64),/announcement_proof_mismatch/);
change('proof falsely directly verified',x=>x.evidence.observations[0].directVerified=true,/indexed_must_not_claim_direct/);
change('proof invented checkedAt',x=>x.evidence.observations[0].checkedAt=at,/indexed_must_not_claim_direct/);
change('proof future observedAt',x=>x.evidence.observations[0].observedAt='2026-12-15T11:00:00+08:00',/announcement_proof_mismatch/);
change('proof no timezone',x=>x.evidence.observations[0].observedAt='2026-12-15T09:30:00',/announcement_proof_mismatch/);
change('proof date invalid',x=>x.evidence.observations[0].observedAt='2026-12-32T09:30:00+08:00',/announcement_proof_mismatch/);
change('proof stale',x=>x.evidence.observations[0].observedAt='2026-12-14T09:30:00+08:00',/announcement_proof_mismatch/);
change('proof missing link review',x=>x.evidence.observations[0].linkChecks=[],/announcement_proof_mismatch/);
test('changed raw base cannot reuse binding',()=>{const p=pack(setup());p.baseBytes=Buffer.concat([p.baseBytes,Buffer.from(' ')]);assert.throws(()=>review(p),/operator_base_binding_mismatch/)});
test('changed raw candidate cannot reuse canonical evidence after changing content',()=>{const x=setup();const p=pack(x);last(x).name+='修改';p.candidateBytes=json(x.candidate);assert.throws(()=>review(p),/research_proof_binding/)});
test('malformed UTF8 rejected',()=>{const p=pack(setup());p.evidenceBytes=Buffer.from([0xff]);assert.throws(()=>review(p))});
test('oversize input rejected',()=>{const p=pack(setup());p.evidenceBytes=Buffer.alloc(4*1024*1024+1);assert.throws(()=>review(p),/raw_evidence_size_or_type/)});
function dossier(action){const x=setup(),p=pack(x),e=x.envelope.snapshot.events[0];const o={id:e.id,eventHash:digest(e),action,eventFacts:{name:e.name,organizer:e.organizer,city:e.location.city,venue:e.location.venue,dates:e.sessions.map(s=>s.date)},kind:'organizer_announcement',url,sourceMethod:'organizer_page',directVerified:true,checkedAt:at,facts:'虛構主辦正式公告，指明活動原日期及變更內容。',linkChecks:[{url,result:'basic_pass'}],cancelledDates:action==='cancelled'?e.sessions.map(s=>s.date):null,newDates:action==='postponed'?['2027-01-16','2027-01-17']:null,opensOn:action==='upcoming'?'2026-12-20':null,opensAt:null};const proof={schema:'market-days-lifecycle-dossier-v1',target:x.envelope.target,baseVersion:x.envelope.baseVersion,baseEpoch:x.envelope.baseEpoch,baseHash:x.envelope.baseHash,date,runId:'auto-v10-fixture-dossier',observations:[o]};return {p,proof,o}}
for(const action of ['cancelled','postponed','upcoming'])test(`${action} is reviewed only with direct evidence; never builds a changed snapshot`,()=>{const {p,proof}=dossier(action);const r=lifecycle({...p,evidenceBytes:json(proof)});assert.equal(r.items[0].action,action);assert.equal(r.items[0].reviewStatus,'OPERATOR_REVIEW_REQUIRED');assert.equal(r.publishable,false);assert.equal(r.stageEligible,false);assert.equal(r.writes,false);assert.ok(!Object.hasOwn(r,'proposed'))});
function badDossier(name,action,fn,re){test(name,()=>{const {p,proof,o}=dossier(action);fn(o,proof);assert.throws(()=>lifecycle({...p,evidenceBytes:json(proof)}),re)})}
badDossier('no inferred cancellation from indirect search','cancelled',o=>o.directVerified=false,/lifecycle_direct_evidence/);
badDossier('partial cancellation does not become whole event cancellation','cancelled',o=>o.cancelledDates.pop(),/full_cancellation/);
badDossier('cancellation evidence stale','cancelled',o=>o.checkedAt='2026-12-14T09:30:00+08:00',/lifecycle_direct_evidence/);
badDossier('cancellation references wrong event facts','cancelled',o=>o.eventFacts.venue='別場地',/lifecycle_identity/);
badDossier('cancellation has unsafe URL','cancelled',o=>o.url='https://127.0.0.1/a',/lifecycle_direct_evidence/);
badDossier('postponement cannot imply same old dates','postponed',o=>o.newDates=o.eventFacts.dates,/postponed_dates_invalid/);
badDossier('postponement rejects old guessed dates','postponed',o=>o.newDates=['2026-12-01'],/postponed_dates_invalid/);
test('postponement new date unknown remains null and produces no calendar changes',()=>{const {p,proof,o}=dossier('postponed');o.newDates=null;assert.equal(lifecycle({...p,evidenceBytes:json(proof)}).status,'REVIEW_ONLY_LIFECYCLE_DOSSIER')});
badDossier('upcoming date same day without explicit future time','upcoming',o=>o.opensOn=date,/same_day_unknown/);
badDossier('upcoming after event end','upcoming',o=>o.opensOn='2027-02-01',/opening_date_invalid/);
badDossier('upcoming exact time in past','upcoming',o=>{o.opensOn=date;o.opensAt='2026-12-15T09:00:00+08:00'},/opening_instant_invalid/);
test('upcoming actual future time accepted in dossier only',()=>{const {p,proof,o}=dossier('upcoming');o.opensOn=date;o.opensAt='2026-12-15T12:00:00+08:00';assert.equal(lifecycle({...p,evidenceBytes:json(proof)}).items[0].action,'upcoming')});
badDossier('duplicate lifecycle observation','cancelled',(o,p)=>p.observations.push(structuredClone(o)),/duplicate_lifecycle/);
badDossier('stale lifecycle proof base','cancelled',(o,p)=>p.baseHash='0'.repeat(64),/lifecycle_binding/);
// Separate optional test against the exact saved PRIVATE V18 envelope; only counts/hashes printed.
if(process.env.MD_TEST_SAVED_BASE)test('saved V18/E19 migration + synthetic research addition, never exported',()=>{
 const bytes=readFileSync(process.env.MD_TEST_SAVED_BASE),env=JSON.parse(bytes);assert.equal(sha(bytes),'9ffc617e3628cdfd7d11d0d1109209976f91328099498d551638afd801e248e0');assert.equal(digest(env.snapshot),'38d51adae03a2b88fa9dfda408101e7cb716395f1976ea16e835ead7ceb33ce6');const x=setup(env.snapshot);x.envelope=env;Object.assign(x.evidence,{baseVersion:env.baseVersion,baseEpoch:env.baseEpoch,baseHash:env.baseHash});const p=pack(x);p.baseBytes=bytes;p.approvedBinding.baseRawSha256=sha(bytes);const r=review(p);assert.deepEqual(r.proposed.events.slice(0,41),env.snapshot.events);assert.equal(r.retainedUnchanged,41);assert.equal(r.proposed.events.length,42);assert.equal(r.proposed.coverage.sessionDateCount,121);assert.equal(r.proposed.events.filter(e=>e.application.status==='unverified'&&e.application.checkedOn===null).length,9);assert.equal(r.publishable,false);console.log('Saved historical V18/E19: 41 events / 119 sessions retained; 9 historical unverified preserved; +1 synthetic preview (2 sessions), no writes.');});
changeEvent('invalid address shape rejected',e=>e.location.address={bad:true},/invalid_address/);
changeEvent('invalid session group shape rejected',e=>e.sessions[0].groupId={bad:true},/invalid_group_id/);
badDossier('postponement cannot move dates earlier','postponed',o=>o.newDates=['2027-01-08'],/postponed_dates_invalid/);
test('hypothetical v1.1 indexed announcement can receive a direct cancellation dossier, with no mutation or publication',()=>{
 const x=setup();const result=review(pack(x));const snapshot=result.proposed;
 const e=snapshot.events.at(-1),env={contract:'announcement-research-baseline-dev-v1',researchOnly:true,target:'dev-preview',baseVersion:'999',baseEpoch:'1000',baseHash:digest(snapshot),snapshot};
 const baseBytes=json(env),approvedBinding={target:env.target,baseVersion:env.baseVersion,baseEpoch:env.baseEpoch,baseHash:env.baseHash,baseRawSha256:sha(baseBytes)};
 const {proof,o}=dossier('cancelled');proof.baseHash=env.baseHash;o.id=e.id;o.eventHash=digest(e);o.eventFacts={name:e.name,organizer:e.organizer,city:e.location.city,venue:e.location.venue,dates:e.sessions.map(s=>s.date)};o.cancelledDates=o.eventFacts.dates;
 const r=lifecycle({baseBytes,approvedBinding,evidenceBytes:json(proof),now});assert.equal(r.baselineType,'hypothetical_v11_research');assert.deepEqual(r.items[0].cancelledDates,o.cancelledDates);assert.ok(!Object.hasOwn(r,'proposed'));assert.equal(r.publishable,false);assert.equal(e.application.status,'announced');
 assert.throws(()=>review({baseBytes,approvedBinding,candidateBytes:json(snapshot),evidenceBytes:json(proof),now}),/base_contract_or_hash/);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewAnnouncementTransitions as review} from '../../backend/intake/announcement-transition-review.mjs';
import {digest,validateCandidate} from '../../backend/intake/engine.mjs';
import {eventState,publicDisplaySnapshot,validateSnapshot} from '../../public/data.js';
const now=new Date('2026-12-15T10:00:00+08:00'),day='2026-12-15';
const url='https://market.example.com/fixture-announcement',reg='https://market.example.com/fixture-registration';
// Synthetic fixtures, never a real market record or approved baseline.
export function preview(id='fixture-a'){
 return {id,name:'測試活動 '+id,organizer:'測試主辦',categories:['craft'],location:{region:'south',city:'臺南市',venue:'測試場地',address:null},startsOn:'2027-01-09',endsOn:'2027-01-10',sessions:['2027-01-09','2027-01-10'].map(date=>({id:id+':'+date,date,startTime:null,endTime:null,endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported',groupId:id+':g1'})),application:{status:'announced',url:null,method:null,loginProvider:null,deadlineType:'unpublished',deadlineDate:null,deadlineAt:null,waitlistFrom:null,eligibleCategories:[],eligibilityNote:null,checkedOn:null,evidence:null,notes:null},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null,notes:null},sources:[{kind:'organizer_announcement',url}],announcement:{kind:'organizer_announcement',verification:'direct',url,checkedOn:'2026-12-14',summary:'測試公告：一月9、10日市集',marketBasis:'測試攤商市集'}};
}
export function recruit(p,status='open'){
 const e=structuredClone(p);delete e.announcement;e.application={...e.application,status,url:reg,method:'organizer_portal',checkedOn:day,evidence:'organizer_status',deadlineType:'date',deadlineDate:'2026-12-31'};e.sources.push({kind:'organizer_announcement',url:reg});e.fees={...e.fees,visibility:'published',options:[{label:'測試攤費',unit:'per_day',amountTwd:500}]};return e;
}
export function tally(d){const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));for(const e of d.events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}d.coverage={...d.coverage,eventCount:d.events.length,sessionDateCount:d.events.reduce((n,e)=>n+e.sessions.length,0),regions};return d}
export function setup(snapshot=null){
 const a=preview(),b=recruit(preview('fixture-b'));b.application.status='unverified';b.application.checkedOn=null;b.application.evidence=null;b.application.deadlineDate=null;b.application.deadlineType='unpublished';const c=recruit(preview('fixture-c'));c.application.checkedOn='2026-12-14';
 const base=snapshot?structuredClone(snapshot):{schemaVersion:'1.1.0',title:'測試快照',asOfDate:'2026-12-14',locale:'zh-TW',timezone:'Asia/Taipei',labels:{regions:{south:'南部'},categories:{craft:'文創'},statuses:{announced:'活動預告',open:'招募中',unverified:'待確認'},verification:{organizer_status:'主辦公告'},deadlineTypes:{unpublished:'未公布',date:'日期'},feeVisibility:{published:'公開',unpublished:'未公布'}},coverage:{type:'synthetic',notes:'測試專用'},events:[b,c]};
 base.events.push(a);tally(base);const candidate=structuredClone(base);candidate.asOfDate=day;candidate.events=candidate.events.map(e=>e.id===a.id?recruit(e):e);tally(candidate);
 const input={bundle:{action:'publish',versionId:'999',epoch:'1000',current:base},candidate,now};input.approvedBinding={target:'dev-preview',baseVersion:'999',baseEpoch:'1000',baseHash:digest(base)};
 input.evidence={schema:'market-days-source-proof-v1',date:day,runId:'fixture-only',baseHash:digest(base),candidateHash:digest(candidate),observations:[{id:a.id,directVerified:true,checkedAt:'2026-12-15T09:30:00+08:00',status:'open',evidence:'organizer_status',url:reg,facts:'虛構測試：表單可申請一月9、10日測試市集',linkChecks:[{url,result:'basic_pass'},{url:reg,result:'basic_pass'}]}]};return input;
}
const event=x=>x.candidate.events.find(e=>e.id==='fixture-a');
const rebind=x=>{x.approvedBinding.baseHash=digest(x.bundle.current);x.evidence.baseHash=x.approvedBinding.baseHash;x.evidence.candidateHash=digest(x.candidate);return x};
const mutate=(name,fn,pattern)=>test(name,async()=>{const x=setup();fn(x);rebind(x);await assert.rejects(review(x),pattern)});
test('same-ID transition with bound-3 actual proof check, preserves all other records',async()=>{const x=setup(),before=digest(x);const r=await review(x);assert.equal(r.status,'REVIEW_ONLY_TRANSITION_PASS');assert.deepEqual(r.transitionIds,['fixture-a']);assert.equal(r.retainedUnchanged,2);assert.equal(r.events,3);assert.equal(r.sessions,6);assert.equal(digest(x),before);assert.deepEqual(r.proposed.events.filter(e=>e.id!=='fixture-a'),x.bundle.current.events.filter(e=>e.id!=='fixture-a'));const e=r.proposed.events.find(e=>e.id==='fixture-a');assert.equal(eventState(e,now),'open');assert.equal(eventState(x.bundle.current.events.at(-1),now),'announced');assert.deepEqual(e.sessions,x.bundle.current.events.at(-1).sessions);assert.ok(publicDisplaySnapshot(r.proposed,now).events.some(v=>v.id===e.id));assert.equal(r.writes,false);assert.equal(r.publishable,false);assert.equal(r.stageEligible,false);assert.equal(r.network,false);assert.equal(r.receipt,null);assert.equal(r.confirmation,null);assert.equal(r.offlineCalls.at(-1),'market_receive');assert.ok(!r.offlineCalls.includes('market_decide'));assert.throws(()=>validateSnapshot(r.proposed));assert.throws(()=>validateCandidate(r.proposed));});
test('waitlist transition preserves ID',async()=>{const x=setup();event(x).application.status='waitlist';x.evidence.observations[0].status='waitlist';rebind(x);const r=await review(x);assert.equal(eventState(r.proposed.events.at(-1),now),'waitlist')});
test('fill unknown start/end times without changing sessions',async()=>{const x=setup();event(x).sessions[0].startTime='10:00';event(x).sessions[0].endTime='17:00';rebind(x);assert.equal((await review(x)).proposed.events.at(-1).sessions[0].startTime,'10:00')});
mutate('same-day prior announcement held',x=>{x.bundle.current.asOfDate=day;x.bundle.current.events.at(-1).announcement.checkedOn=day},/same_day/);
mutate('no previous announcement metadata',x=>delete x.bundle.current.events.at(-1).announcement,/announcement/);
mutate('unverified recruitment blocked',x=>{const a=event(x).application;a.status='unverified';a.checkedOn=null;a.evidence=null;a.deadlineDate=null;a.deadlineType='unpublished'},/only_announcement/);
mutate('upcoming deferred',x=>event(x).application.status='upcoming',/only_announcement/);
mutate('cancellation deferred',x=>event(x).application.status='cancelled',/only_announcement/);
mutate('closed deferred',x=>event(x).application.status='closed',/only_announcement/);
mutate('event ID changed',x=>event(x).id='fixture-new',/event_id_set/);
mutate('venue changed',x=>event(x).location.venue='新場地',/identity_or_location/);
mutate('organizer changed',x=>event(x).organizer='另一主辦',/identity_or_location/);
mutate('region changed',x=>event(x).location.region='north',/活動基本欄位錯誤/);
mutate('date changed',x=>event(x).endsOn='2027-01-11',/date_change/);
mutate('session ID changed',x=>event(x).sessions[0].id='fixture-other',/session_identity/);
mutate('session date changed',x=>event(x).sessions[0].date='2027-01-10',/session_identity/);
mutate('group changed',x=>event(x).sessions[0].groupId='other',/session_identity/);
mutate('session removed',x=>{event(x).sessions.pop();tally(x.candidate)},/session_identity/);
mutate('session owner conflict',x=>event(x).sessions[0].id=x.candidate.events[0].sessions[0].id,/ID 重複/);
mutate('known time changed',x=>{x.bundle.current.events.at(-1).sessions[0].startTime='12:00';event(x).sessions[0].startTime='13:00'},/known_time/);
mutate('known fee changed',x=>{const p=x.bundle.current.events.at(-1);p.fees.visibility='published';p.fees.options=[{label:'測試攤費',unit:'per_day',amountTwd:100}]},/known_fee/);
mutate('prior source removed',x=>event(x).sources.shift(),/original_announcement/);
mutate('stale announcement object retained',x=>event(x).announcement=structuredClone(x.bundle.current.events.at(-1).announcement),/stale_announcement/);
mutate('missing registration URL',x=>event(x).application.url=null,/registration_link/);
mutate('unsafe registration URL',x=>{event(x).application.url='https://127.0.0.1/a';event(x).sources.push({kind:'organizer_announcement',url:'https://127.0.0.1/a'})},/registration_link/);
mutate('unsafe additional source',x=>event(x).sources.push({kind:'organizer_announcement',url:'https://market.example.com/x.exe'}),/unsafe_public_link/);
mutate('expired recruitment',x=>event(x).application.deadlineDate='2026-12-14',/recruitment_not_effective/);
mutate('unrelated historical row change',x=>{x.candidate.events[0].name+='修改';x.evidence.observations.push({...x.evidence.observations[0],id:x.candidate.events[0].id})},/only_announcement/);
mutate('unrelated record removed',x=>{x.candidate.events.shift();tally(x.candidate)},/event_id_set/);
mutate('candidate label changed',x=>x.candidate.labels.statuses.open='其他',/snapshot_metadata/);
mutate('coverage fake',x=>x.candidate.coverage.eventCount=100,/coverage_mismatch/);
mutate('previous candidate date',x=>{x.candidate.asOfDate='2026-12-14';event(x).application.checkedOn='2026-12-14'},/candidate_date/);
mutate('proof indirect',x=>x.evidence.observations[0].directVerified=false,/autonomous_applied_evidence_missing/);
mutate('proof stale',x=>x.evidence.observations[0].checkedAt='2026-12-14T09:30:00+08:00',/autonomous_applied_evidence_missing/);
mutate('proof future',x=>x.evidence.observations[0].checkedAt='2026-12-15T11:30:00+08:00',/autonomous_applied_evidence_missing/);
mutate('proof wrong status',x=>x.evidence.observations[0].status='waitlist',/autonomous_applied_evidence_missing/);
mutate('proof wrong URL',x=>x.evidence.observations[0].url='https://market.example.com/different',/autonomous_applied_evidence_missing/);
mutate('proof missing link check',x=>x.evidence.observations[0].linkChecks.pop(),/autonomous_basic_link_review_missing/);
mutate('proof duplicated',x=>x.evidence.observations.push(structuredClone(x.evidence.observations[0])),/evidence_id_set/);
mutate('proof blank facts',x=>x.evidence.observations[0].facts='',/autonomous_applied_evidence_missing/);
test('changed base hash cannot reuse operator binding',async()=>{const x=setup();x.approvedBinding.baseHash='0'.repeat(64);await assert.rejects(review(x),/operator_baseline_binding/)});
test('changed candidate cannot reuse evidence hash',async()=>{const x=setup();event(x).application.notes='new';await assert.rejects(review(x),/evidence_binding/)});
test('wrong epoch cannot reuse operator binding',async()=>{const x=setup();x.bundle.epoch='1001';await assert.rejects(review(x),/operator_baseline_binding/)});
test('wrong target cannot reuse operator binding',async()=>{const x=setup();x.approvedBinding.target='production';await assert.rejects(review(x),/operator_baseline_binding/)});
test('rollback not eligible without operator rebinding',async()=>{const x=setup();x.bundle.action='rollback';await assert.rejects(review(x),/v11_approved_base/)});
test('review binding includes exact candidate/evidence/proposal identity but no authorization',async()=>{const x=setup(),r=await review(x);assert.deepEqual(r.reviewBinding,{...x.approvedBinding,date:x.candidate.asOfDate,runId:x.evidence.runId,candidateHash:digest(x.candidate),evidenceHash:digest(x.evidence),proposalHash:digest(r.proposed)});assert.equal(r.confirmation,null);assert.equal(r.stageEligible,false)});
mutate('similar announcement at another venue is not silently duplicated',x=>{const p=preview('fixture-other');p.name=x.bundle.current.events.at(-1).name;p.location.venue='另一場地';x.bundle.current.events.push(p);x.candidate.events.push(structuredClone(p));tally(x.bundle.current);tally(x.candidate)},/possible_duplicate_event/);
test('multiple transitions retain original ordering and stable IDs',async()=>{const x=setup();const p=preview('fixture-second');x.bundle.current.events.push(p);x.candidate.events.push(recruit(p));x.evidence.observations.push({...x.evidence.observations[0],id:p.id});tally(x.bundle.current);tally(x.candidate);rebind(x);const r=await review(x);assert.equal(r.transitionIds.length,2);assert.deepEqual(r.proposed.events.map(e=>e.id),x.bundle.current.events.map(e=>e.id));assert.equal(r.retainedUnchanged,2)});

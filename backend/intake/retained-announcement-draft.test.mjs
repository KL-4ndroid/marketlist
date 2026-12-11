import test from 'node:test';
import assert from 'node:assert/strict';
import {digest,validateCandidate} from './engine.mjs';
import {migrateDevBaseline} from './announcement-intake.mjs';
import {prepareRetainedAnnouncementDraft,verifyRetainedBaseline} from './retained-announcement-draft.mjs';
const day='2026-12-11', now=new Date(day+'T12:00:00+08:00');
const labels={regions:{south:'南部'},categories:{craft:'手作'},statuses:{open:'招募中'},verification:{organizer_status:'招募證據'},deadlineTypes:{unpublished:'未公布'},feeVisibility:{unpublished:'未公布'}};
const legacy=(events=[])=>({schemaVersion:'1.0.0',locale:'zh-TW',timezone:'Asia/Taipei',asOfDate:day,labels:structuredClone(labels),coverage:{},events});
function event(id='test-event'){
 return {id,name:'TEST ONLY '+id,organizer:'TEST ONLY',categories:['craft'],location:{region:'south',city:'台南市',venue:'TEST ONLY'},startsOn:'2027-01-09',endsOn:'2027-01-09',application:{status:'open',url:'https://example.com/join',checkedOn:day,evidence:'organizer_status',deadlineDate:null,deadlineAt:null,waitlistFrom:null,method:'web',loginProvider:null,deadlineType:'unpublished',eligibleCategories:[]},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null},sources:[{kind:'organizer_announcement',url:'https://example.com/test-only'}],sessions:[{id:id+'-session',date:'2027-01-09',startTime:null,endTime:null,endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported'}]};
}
function announced(id){const e=event(id);Object.assign(e.application,{status:'announced',url:null,checkedOn:null,evidence:null,method:null});e.announcement={kind:'organizer_announcement',verification:'direct',url:e.sources[0].url,checkedOn:day,summary:'Synthetic fixture',marketBasis:'Synthetic fixture'};return e}
const v11=(events=[],asOfDate=day)=>({...migrateDevBaseline(legacy()),events,asOfDate});
function historical(){
 const e=event('historical');Object.assign(e.application,{status:'unverified',checkedOn:null,evidence:null});return e;
}
function setup(){
 const unknown=historical(),base=legacy([unknown,...Array.from({length:4},(_,i)=>event('existing-'+i))]);base.labels.statuses.unverified='待確認';
 const bundle={current:base,versionId:'11',epoch:'11',action:'publish'},approved={versionId:'11',epoch:'11',baseHash:digest(base),retained:{[unknown.id]:digest(unknown)}};
 const candidate={...structuredClone(base),schemaVersion:'1.1.0',events:[...base.events.slice(1).map(e=>structuredClone(e)),announced('new-announcement')]};candidate.labels.statuses.announced='活動預告';return {bundle,approved,candidate};
}
const run=x=>prepareRetainedAnnouncementDraft(x.bundle,x.candidate,now,x.approved);
test('actual strict draft engine retains all historical fields and applies a safe announcement only in preview',()=>{const x=setup(),p=run(x);assert.deepEqual(p.applied,['new-announcement']);assert.deepEqual(p.proposed.events[0],x.bundle.current.events[0]);assert.equal(p.proposed.events.length,6);assert.equal(p.proposed.coverage.sessionDateCount,6);assert.equal(p.reviewReady,true);assert.equal(p.stageEligible,false);assert.equal(p.writes,false);assert.equal(p.publishable,false);assert.equal(p.baseHash,x.approved.baseHash)});
test('actual strict risk engine continues to quarantine insufficient evidence',()=>{const x=setup(),bad=event('bad');bad.application.evidence='unknown';x.candidate.events.push(bad);const p=run(x);assert.ok(p.held.some(h=>h.id==='bad'&&h.reasons.includes('source_evidence_insufficient')));assert.ok(!p.proposed.events.some(e=>e.id==='bad'));assert.ok(p.blockers.includes('unresolved_conflicts'));assert.equal(p.reviewReady,false)});
test('all incoming records are strictly validated before any held-record projection',()=>{const x=setup();x.candidate.events.push(historical());assert.throws(()=>run(x),/查核日期/);const y=setup(),e=event('historical');e.fees.depositTwd=-1;y.candidate.events.push(e);assert.throws(()=>run(y),/費用欄位/)});
test('verified update to historical ID is retained pending operator review',()=>{const x=setup();x.candidate.events.push(event('historical'));const p=run(x);assert.ok(p.held.some(h=>h.id==='historical'&&h.reasons.includes('retained_update_requires_operator')));assert.deepEqual(p.proposed.events[0],x.bundle.current.events[0]);assert.equal(p.stageEligible,false)});
test('changed published epoch invalidates even identical baseline data',()=>{const x=setup();x.bundle.epoch='12';assert.throws(()=>verifyRetainedBaseline(x.bundle,x.approved),/baseline version or epoch/);assert.throws(()=>run(x),/baseline version or epoch/)});
test('stale dates, incorrect labels and unlisted unknowns fail closed',()=>{const x=setup();x.candidate.asOfDate='2026-12-10';assert.throws(()=>run(x));const y=setup();y.candidate.labels.statuses.announced='活動情報';assert.throws(()=>run(y));const z=setup(),e=historical();e.id='unlisted';e.sessions[0].id='unlisted-s';z.bundle.current.events.push(e);z.approved.baseHash=digest(z.bundle.current);assert.throws(()=>run(z),/manifest mismatch/)});

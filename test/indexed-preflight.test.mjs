import test from 'node:test';
import assert from 'node:assert/strict';
import {changedPaths,digest} from '../backend/intake/engine.mjs';
import {formatPreflight,preflightIndexedCandidate} from '../backend/intake/indexed-preflight.mjs';

const now=new Date('2027-01-01T10:00:00+08:00'),url='https://market-index.example.com/listing';
const baseEvent=(id='old-index')=>({id,name:'TEST ONLY '+id,organizer:'TEST ONLY',categories:[],location:{region:'south',city:'台南市',venue:'TEST ONLY'},startsOn:'2027-01-23',endsOn:'2027-01-23',sessions:[{id:id+'-s',date:'2027-01-23',startTime:'12:00',endTime:'18:00',endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported'}],application:{status:'unverified',url,checkedOn:null,evidence:null,deadlineDate:null,deadlineAt:null,waitlistFrom:null,method:null,loginProvider:null,deadlineType:'unpublished',eligibleCategories:[]},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null,notes:'原研究費用資訊（待核對）'},sources:[{kind:'public_recruitment_listing',url,recruitmentSummary:'TEST ONLY public listing states recruitment and exact dates'}],privateMarker:'stored privately'});
const snapshot=events=>({schemaVersion:'1.0.0',locale:'zh-TW',timezone:'Asia/Taipei',asOfDate:'2027-01-01',coverage:{},labels:{regions:{south:'南部'},categories:{},statuses:{unverified:'待確認'},verification:{},deadlineTypes:{unpublished:'未公布'},feeVisibility:{unpublished:'未公開'}},events});
const newLead=(id,change={})=>{const e=baseEvent(id);e.name='TEST ONLY '+id;e.application={...e.application,url};e.sources=[{kind:'public_recruitment_listing',url,recruitmentSummary:'TEST ONLY grounded recruitment summary with date and venue'}];return Object.assign(e,change)};

test('changedPaths reports nested fields without mutating either event',()=>{
 const a=baseEvent(),b=structuredClone(a);b.fees.notes='攤費區間：NT$0；'+b.fees.notes;b.sources[0].recruitmentSummary+=' expanded';
 const before=digest(a);assert.deepEqual(changedPaths(a,b),['fees.notes','sources[0].recruitmentSummary']);assert.equal(digest(a),before);
});

test('exact preflight locates immutable unknown changes and still diagnoses new indexed records',()=>{
 const base=snapshot([baseEvent()]),candidate=structuredClone(base),valid=newLead('new-safe'),missingVenue=newLead('new-no-venue',{location:{region:'south',city:'台南市',venue:null}});
 candidate.events[0].fees.notes='攤費區間：NT$0；'+candidate.events[0].fees.notes;candidate.events.push(valid,missingVenue);
 const r=preflightIndexedCandidate({base,candidate,now,baseMode:'exact'}),id='new-safe';
 assert.equal(r.validation.indexed.ok,true);assert.equal(r.status,'blocked');assert.equal(r.blockers.length,1);assert.equal(r.blockers[0].id,'old-index');assert.deepEqual(r.blockers[0].paths,['fees.notes']);
 assert.equal(r.enginePreview.ok,true);assert.deepEqual(r.downstream.applied,[id]);
 assert.deepEqual(r.downstream.newEvents.find(x=>x.id===id),{id,name:valid.name,outcome:'safe',reasons:[]});assert.deepEqual(r.downstream.newEvents.find(x=>x.id==='new-no-venue').reasons,['index_evidence_insufficient']);
 assert.equal(r.riskGate.eligible,true);assert.equal(r.readOnly,true);assert.equal(r.writes,false);assert.equal(base.events[0].fees.notes,'原研究費用資訊（待核對）');
 assert.match(formatPreflight(r),/old-index.*fees\.notes/s);
});

test('public projection marks hidden evidence differences as needing an exact base',()=>{
 const fullBase=snapshot([baseEvent()]),projected=structuredClone(fullBase);delete projected.events[0].sources[0].recruitmentSummary;const candidate=structuredClone(fullBase);
 const publicReport=preflightIndexedCandidate({base:projected,candidate,now,baseMode:'public-projection'});
 assert.equal(publicReport.blockers.length,0);assert.equal(publicReport.projectionWarnings.length,1);assert.deepEqual(publicReport.projectionWarnings[0].paths,['sources[0].recruitmentSummary']);assert.equal(publicReport.status,'needs-exact-base');assert.equal(publicReport.manualReviewPossible,false);
 const exactReport=preflightIndexedCandidate({base:fullBase,candidate,now,baseMode:'exact'});assert.equal(exactReport.blockers.length,0);assert.equal(exactReport.enginePreview.ok,true);assert.equal(exactReport.status,'no-safe-change');assert.equal(exactReport.manualReviewPossible,false);
});

test('preflight catches a verified event downgraded to an unverified indexed lead',()=>{
 const verified=baseEvent('verified'),candidate=structuredClone(snapshot([verified]));
 Object.assign(verified.application,{status:'open',checkedOn:'2026-12-31',evidence:'organizer_status'});verified.sources=[{kind:'organizer_announcement',url}];
 candidate.events[0]=baseEvent('verified');candidate.events[0].name=verified.name;
 const r=preflightIndexedCandidate({base:{...snapshot([verified])},candidate,now,baseMode:'exact'});
 assert.equal(r.blockers.length,1);assert.equal(r.blockers[0].id,'verified');assert.equal(r.blockers[0].classification,'verified_downgraded_to_unknown');assert.ok(r.blockers[0].paths.includes('application.checkedOn'));assert.match(r.enginePreview.error,/indexed_existing_unknown_changed:verified:application\./);assert.equal(r.downstream.counts.unchanged,1);
});

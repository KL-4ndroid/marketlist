import test from 'node:test';
import assert from 'node:assert/strict';
import {digest} from '../intake/engine.mjs';
import {migrateDevBaseline} from '../intake/announcement-intake.mjs';
import {stageRetainedRelease} from './retained-release-plan.mjs';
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

function harness({existing=null,write='ok',recover=null,stale=false}={}){
 const {bundle,approved,candidate}=setup();
 const binding={...bundle,baseHash:approved.baseHash,retained:approved.retained,original:approved};
 if(stale)binding.epoch='12';
 const calls=[];
 let reads=0;
 const query=async(sql,args)=>{
  if(sql.includes('select p.payload as current')){calls.push('base');return {rows:[binding]};}
  assert.equal(args.length,7);
  if(sql.includes('select d.id::text as "draftId"')){
   calls.push('reconcile');assert.match(sql,/b\.payload=\$1::jsonb/);assert.match(sql,/d\.payload=\$2::jsonb/);assert.match(sql,/b\.review_report=\$7::jsonb/);assert.match(sql,/d\.review_state='draft'/);
   const match=reads++===0?existing:recover;
   if(match==='error')throw Error('read unavailable');
   return {rows:match===null?[]:Array.isArray(match)?match:[{draftId:match}]};
  }
  assert.match(sql,/stage_validated_snapshot/);calls.push('stage');
  if(write==='error')throw Error('connection lost');
  return {rows:write==='malformed'?[{draftId:null}]:[{draftId:'15'}]};
 };
 const opts={query,candidate,now,approvedOrigin:approved};
 return {calls,opts,preview:()=>stageRetainedRelease(opts),run:confirmation=>stageRetainedRelease({...opts,confirmation})};
}
test('operator preview never writes or looks up a receipt',async()=>{
 const h=harness();const p=await h.preview();assert.equal(p.draftId,null);assert.equal(p.reviewReady,true);assert.deepEqual(h.calls,['base']);
});
test('confirmed new draft is staged once and not published',async()=>{
 const h=harness(),p=await h.preview();h.calls.length=0;
 const d=await h.run(p.confirmation);assert.equal(d.draftId,'15');assert.equal(d.writes,true);assert.equal(d.duplicate,false);assert.equal(d.receiptStatus,'created');assert.equal(d.published,false);assert.deepEqual(h.calls,['base','reconcile','stage']);
});
test('matching existing draft returns receipt without a second write',async()=>{
 const h=harness({existing:'15'}),p=await h.preview();h.calls.length=0;
 const d=await h.run(p.confirmation);assert.equal(d.draftId,'15');assert.equal(d.writes,false);assert.equal(d.duplicate,true);assert.equal(d.receiptStatus,'existing');assert.deepEqual(h.calls,['base','reconcile']);
});
test('lost or malformed stage response reconciles once without blindly retrying',async()=>{
 for(const write of ['error','malformed']){
  const h=harness({write,recover:'15'}),p=await h.preview();h.calls.length=0;
  const d=await h.run(p.confirmation);assert.equal(d.draftId,'15');assert.equal(d.writes,null);assert.equal(d.duplicate,null);assert.equal(d.receiptStatus,'reconciled_after_attempt');assert.deepEqual(h.calls,['base','reconcile','stage','reconcile']);
 }
});
test('uncertain outcome without exact receipt stays unconfirmed',async()=>{
 for(const recover of [null,'error','0',[{draftId:'15'},{draftId:'16'}]]){
  const h=harness({write:'error',recover}),p=await h.preview();h.calls.length=0;
  await assert.rejects(h.run(p.confirmation),/outcome unconfirmed/);assert.deepEqual(h.calls,['base','reconcile','stage','reconcile']);
 }
});
test('invalid or ambiguous existing receipt prevents writes',async()=>{
 for(const existing of ['0','9223372036854775808',[{draftId:'15'},{draftId:'16'}]]){
  const h=harness({existing}),p=await h.preview();h.calls.length=0;
  await assert.rejects(h.run(p.confirmation),/invalid retained draft receipt|ambiguous retained draft receipt/);assert.deepEqual(h.calls,['base','reconcile']);
 }
});
test('stale or altered confirmation prevents receipt lookup and staging',async()=>{
 const h=harness(),p=await h.preview();h.calls.length=0;
 await assert.rejects(h.run({...p.confirmation,proposalHash:'0'.repeat(64)}),/confirmation changed/);assert.deepEqual(h.calls,['base']);
});

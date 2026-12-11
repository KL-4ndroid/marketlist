import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {digest} from '../intake/engine.mjs';

const source=readFileSync(new URL('./AnnouncementPreviewDev.gs',import.meta.url),'utf8');
const baseHash='74e6869b083d05aabae4a7bce91ae222d1a5572831df7f91a35607ba0c8f7943';
const day='2026-12-11';
// Synthetic protocol fixture only; never used as an actual delivery.
const candidate={schemaVersion:'1.1.0',asOfDate:day,events:[{z:'測試 fixture',a:[null,3,{z:1,a:2}]}]};
const response=()=>({mode:'preview',outcome:'review_only',writes:false,published:false,stageEligible:false,receipt:null,confirmation:null,
 reviewReady:false,blockers:['retained_contract_requires_operator_approval'],counts:{applied:1,held:0,retainedMissing:0,retained:7},
 reviewBinding:{baseVersion:'11',baseEpoch:'11',baseHash,candidateHash:digest(candidate),proposalHash:'a'.repeat(64)}});
function harness({outcome=response(),complete=true,handoffHash=baseHash}={}){
 const calls=[],logs=[];
 const props={MD_GOOGLE_ISS:'fixture-issuer',MD_GOOGLE_AUD:'fixture-audience',MD_GOOGLE_SUB:'fixture-subject',MD_DEV_INTAKE_TOKEN:'x'.repeat(32)};
 const context={
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},
  ScriptApp:{getOAuthToken:()=> 'fixture-oauth'},
  Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest:(alg,body,charset)=>{
   assert.equal(alg,'SHA_256');assert.equal(charset,'UTF_8');
   return [...createHash('sha256').update(body,'utf8').digest()].map(b=>b>127?b-256:b);
  }},
  mdIdentity:()=>({iss:props.MD_GOOGLE_ISS,aud:props.MD_GOOGLE_AUD,sub:props.MD_GOOGLE_SUB,token:'fixture-oidc'}),
  mdCheck:(ok,msg)=>{if(!ok)throw Error(msg)},
  mdDay:()=>day,
  mdBundle:()=>complete?{handoffBaseHash:handoffHash,candidateBytes:{raw:JSON.stringify(candidate),toString:()=>JSON.stringify(candidate)}}:null,
  mdFetch:(url,opts)=>{
   calls.push({url,method:opts.method});
   const body=opts.method==='get'?{schemaVersion:'1.0.0',versionHash:baseHash}:outcome;
   if(opts.method==='post')assert.equal(opts.headers['X-Intake-Preview'],'announcement-v1.1-retained-review');
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)};
  },
  console:{info:v=>logs.push(v)}
 };
 runInNewContext(source,context);
 return {run:()=>context.previewMarketDaysAnnouncement(),calls,logs};
}
test('manual DEV probe only reads when complete handoff is absent',()=>{
 const h=harness({complete:false});assert.equal(h.run(),'ANNOUNCEMENT_DEV_NO_COMPLETE_HANDOFF');
 assert.deepEqual(h.calls.map(c=>c.method),['get']);
});
test('stale handoff stops before POST',()=>{
 const h=harness({handoffHash:'b'.repeat(64)});assert.throws(h.run,/ANNOUNCEMENT_DEV_HANDOFF_STALE/);
 assert.deepEqual(h.calls.map(c=>c.method),['get']);
});
test('valid canonical binding accepts review only, not a receipt',()=>{
 const h=harness();assert.equal(h.run(),'ANNOUNCEMENT_DEV_REVIEW_ONLY');
 assert.deepEqual(h.calls.map(c=>c.method),['get','post']);
 assert.equal(JSON.parse(h.logs.at(-1)).receipt,null);
});
test('missing or altered response binding cannot be reported as completed review',()=>{
 for(const mutate of [
  r=>delete r.reviewBinding,
  r=>r.reviewBinding.baseHash='b'.repeat(64),
  r=>r.reviewBinding.candidateHash='b'.repeat(64),
  r=>r.reviewBinding.proposalHash='invalid',
  r=>r.reviewBinding.baseVersion=11,
  r=>r.reviewBinding.baseEpoch='9223372036854775808'
 ]){
  const r=response();mutate(r);const h=harness({outcome:r});
  assert.throws(h.run,/ANNOUNCEMENT_DEV_REVIEW_BINDING_MISMATCH/);
  assert.equal(h.logs.length,0);
 }
});
test('any claimed write, publication, receipt or stage eligibility fails closed',()=>{
 for(const patch of [{writes:true},{published:true},{receipt:'fake'},{stageEligible:true},{confirmation:{}}]){
  const h=harness({outcome:{...response(),...patch}});
  assert.throws(h.run,/ANNOUNCEMENT_DEV_PREVIEW_RESPONSE/);
  assert.equal(h.logs.length,0);
 }
});

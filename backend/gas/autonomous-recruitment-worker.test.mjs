import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {digest} from '../intake/engine.mjs';
const source=readFileSync(new URL('./AutonomousRecruitmentWorker.gs',import.meta.url),'utf8');
const day='2026-12-11',target='dev-preview',key='MD_AUTO_V10_PENDING',contract='risk-v1-bound-1';
const base={baseVersion:'1',baseEpoch:'1',baseHash:'a'.repeat(64)},next={baseVersion:'2',baseEpoch:'2',baseHash:'b'.repeat(64)};
const doc={contract,binding:base,candidate:{schemaVersion:'1.0.0',asOfDate:day,events:[]},evidence:{schema:'fixture only'}};
const mark={target,...base,candidateHash:digest(doc.candidate),evidenceHash:digest(doc.evidence)};
const id=digest([contract,target,mark.baseVersion,mark.baseEpoch,mark.baseHash,mark.candidateHash]);
const receipt=(state='published')=>({id,state,mode:'automatic',summary:{autonomousContract:contract,binding:mark,proposalHash:next.baseHash}});
function harness({prior=null,report={status:'complete',envelope:doc},initial=base,postResult='published',lose=false,refreshFail=false,postResponse,statusResponse}={}){
 const props=new Map(),calls=[],logs=[];
 if(prior)props.set(key,JSON.stringify(prior));
 const store={getProperty:k=>props.get(k)??null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)};
 let current=initial,r=null;
 const context={mdCheck:(ok,msg)=>{if(!ok)throw Error(msg)},Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},newBlob:s=>({getBytes:()=>[...Buffer.from(s)]}),computeDigest:(alg,b)=>[...createHash('sha256').update(Buffer.from(b)).digest()]},console:{info:s=>logs.push(s)}};
 runInNewContext(source,context);
 const deps={store,refresh:()=>{calls.push('refresh');if(refreshFail&&r?.state==='published')throw Error('Drive save failed');return {...current,autonomyMode:current.autonomyMode??'active'}},
 discover:()=>{calls.push('discover');return report},status:()=>{calls.push('status');return statusResponse??r},
 post:()=>{
  calls.push('post');assert.ok(props.has(key),'checkpoint must precede request');
  if(['no_change','blocked'].includes(postResult))return {id:null,state:postResult,mode:'automatic',writes:false,published:false,summary:{autonomousContract:contract,binding:mark}};
  r=receipt(postResult);if(postResult==='published')current=next;
  if(lose){lose=false;throw Error('network disconnected')}
  return postResponse??r;
 }};
 return {run:(d=day,t=target)=>context.mdAutoRun_(deps,d,t),calls,logs,props,setReceipt:x=>{r=x;if(x?.state==='published')current=next}};
}
test('verified publication refreshes current base and clears checkpoint',()=>{const h=harness();assert.equal(h.run(),'AUTO_V10_PUBLISHED_VERIFIED');assert.equal(h.props.has(key),false);assert.equal(h.calls.filter(c=>c==='post').length,1);assert.equal(h.calls.filter(c=>c==='refresh').length,2)});
test('lost response keeps checkpoint then reconciles without second POST',()=>{const h=harness({lose:true});assert.throws(h.run,/network disconnected/);assert.ok(h.props.has(key));assert.equal(h.run(),'AUTO_V10_PUBLISHED_VERIFIED');assert.equal(h.props.has(key),false);assert.equal(h.calls.filter(c=>c==='post').length,1)});
test('Drive checkpoint failure after publication preserves receipt for reconciliation',()=>{const h=harness({refreshFail:true});assert.throws(h.run,/Drive save failed/);assert.ok(h.props.has(key));assert.throws(h.run,/Drive save failed/);assert.equal(h.calls.filter(c=>c==='post').length,1)});
test('no handoff, blocked report and genuine no-change never POST',()=>{for(const report of [null,{status:'blocked'},{status:'no_change',binding:base}]){const h=harness({report});assert.match(h.run(),/AUTO_V10_(NO_HANDOFF|RESEARCH_BLOCKED|RESEARCH_NO_CHANGE)/);assert.ok(!h.calls.includes('post'))}});
test('risk-blocked or no-change responses clear pending only with matching no-write binding',()=>{for(const postResult of ['no_change','blocked']){const h=harness({postResult});assert.match(h.run(),/AUTO_V10_(NO_CHANGE|RISK_BLOCKED)/);assert.ok(!h.props.has(key))}});
test('stale report never posts, old uncertain receipt does not retry across date',()=>{const stale=harness({initial:next});assert.throws(stale.run,/STALE_REPORT/);assert.ok(!stale.calls.includes('post'));const old=harness({prior:{id,mark,day:'2026-12-10'}});assert.equal(old.run(),'AUTO_V10_PRIOR_OUTCOME_REQUIRES_REVIEW');assert.ok(!old.calls.includes('post'));assert.ok(old.props.has(key))});
test('mismatched receipt or target fails closed',()=>{const r=receipt();r.summary.binding={...mark,target:'production'};const h=harness({statusResponse:r});assert.throws(h.run,/RECEIPT_BINDING/);assert.ok(!h.calls.includes('post'));const p=harness({prior:{id,mark,day}});assert.throws(()=>p.run(day,'production'),/PENDING_BINDING/);assert.equal(p.calls.length,0)});
test('publication not visible at an advanced epoch never clears checkpoint',()=>{const h=harness({prior:{id,mark,day},statusResponse:receipt()});assert.throws(h.run,/PUBLICATION_NOT_VISIBLE/);assert.ok(h.props.has(key));assert.ok(!h.calls.includes('post'))});
test('trigger installation is idempotent and refuses multiple triggers; lock releases on failure',()=>{
 for(const count of [0,1,2]){
  let creates=0,releases=0,refreshes=0;
  const ctx={mdCheck:(ok,msg)=>{if(!ok)throw Error(msg)},console:{info:()=>{}},
   LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>releases++})},
   PropertiesService:{getScriptProperties:()=>({})},
   ScriptApp:{getProjectTriggers:()=>Array.from({length:count},()=>({getHandlerFunction:()=> 'runMarketDaysAutonomousV10'})),
    newTrigger:n=>({timeBased:()=>({everyMinutes:m=>({create:()=>{assert.equal(n,'runMarketDaysAutonomousV10');assert.equal(m,30);creates++}})})})}};
  runInNewContext(source,ctx);ctx.mdAutoConfig_=()=>({});ctx.mdAutoFolder_=()=>{};ctx.mdAutoDeps_=()=>({refresh:()=>refreshes++});
  if(count===2)assert.throws(()=>ctx.installMarketDaysAutonomousV10(),/DUPLICATE_TRIGGER/);else assert.equal(ctx.installMarketDaysAutonomousV10(),'AUTO_V10_TRIGGER_INSTALLED');
  assert.equal(creates,count===0?1:0);assert.equal(releases,1);assert.equal(refreshes,1);
 }
});

test('commission mode refreshes but never discovers or POSTs',()=>{const h=harness({initial:{...base,autonomyMode:'commission'}});assert.equal(h.run(),'AUTO_V10_COMMISSION_READY');assert.deepEqual(h.calls,['refresh']);assert.ok(!h.props.has(key))});

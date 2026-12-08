import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRemoteIntakeHandler} from '../backend/repository/remote-intake.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const receiver='test-receive-token-12345678901234567890',admin='test-administrator-token-12345678901234567890';
const env={MARKET_DATA_BACKEND:'supabase',MARKET_REMOTE_INTAKE:'true',INTAKE_TOKEN:receiver,INTAKE_ADMIN_TOKEN:admin};
const now=()=>new Date('2026-12-08T10:00:00+08:00');
const candidate=()=>{const d=structuredClone(base);d.asOfDate='2026-12-08';for(const e of d.events)e.application.checkedOn=d.asOfDate;return d};
async function withServer(extra,fn){
 let bundle=extra.TEST_EMPTY?null:{current:base,versionId:'1',epoch:'1'},receipts=new Map(),calls=[],failOnce=extra.TEST_FAIL_ONCE;
 const rpc=async(name,args={})=>{
  calls.push({name,args});const r=receipts.get(args.rid);
  if(name==='market_read_bundle')return bundle;
  if(name==='market_admin_status')return bundle?{snapshot:bundle.current,version:bundle.versionId,epoch:bundle.epoch,controlRevision:'0',autoPaused:false,counts:{pending:0},history:[],versions:[],controlHistory:[]}:null;
  if(name==='market_admin_version')return args.version_id==='1'?base:args.version_id==='2'?candidate():null;
  if(name==='market_admin_pause')return {autoPaused:args.paused_value,controlRevision:'1'};
  if(name==='market_admin_rollback')return {version:args.target_version,epoch:'3',autoPaused:true};
  if(name==='market_receive'){
   if(r)return {...r,duplicate:true};
   const rec={id:args.rid,state:'pending_review',mode:args.mode_name,baseVersion:args.bver,baseEpoch:args.bepoch,candidateHash:args.chash,proposalHash:args.phash,candidate:args.candidate_doc,proposal:args.proposal_doc,report:args.review_doc,summary:args.summary_doc};
   receipts.set(rec.id,rec);return {id:rec.id,state:rec.state,mode:rec.mode,summary:rec.summary,duplicate:false};
  }
  if(name==='market_receipt_list')return [...receipts.values()].map(({candidate,proposal,report,...x})=>x);
  if(name==='market_receipt')return r?(args.include_payload?r:(({candidate,proposal,report,...x})=>x)(r)):null;
  if(name==='market_bootstrap'){bundle={current:args.candidate_doc,versionId:'1',epoch:'1'};return {applied:true,version:'1'}}
  if(name==='market_decide'){if(failOnce){failOnce=false;throw Error('network interrupted')}r.state=args.decision==='publish'?'published':'rejected';return {id:r.id,state:r.state};}
  if(name==='market_cleanup_receipts')return {eligible:1,applied:args.apply_changes};
  throw Error('unexpected RPC');
 };
 const handler=createRemoteIntakeHandler({env:{...env,...extra},rpc,now});
 const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port;
 const call=async(path,{key=admin,method='GET',body}={})=>{const r=await fetch(root+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
 const post=(data,key=receiver)=>call('/api/v1/imports',{key,method:'POST',body:data});
 try{await fn({call,post,calls,receipts,setBundle:b=>bundle=b})}finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
}
test('remote intake is opt-in, and receiver cannot review or clean data',async()=>{
 await withServer({MARKET_REMOTE_INTAKE:'false'},async({post,calls})=>{assert.equal((await post(candidate())).status,503);assert.equal(calls.length,0)});
 await withServer({},async({post,call,calls})=>{
  assert.equal((await post(candidate(),'incorrect')).status,401);
  assert.equal((await call('/api/v1/imports',{key:receiver})).status,403);
  assert.equal((await call('/api/v1/maintenance/receipts',{method:'POST',key:receiver,body:{apply:true}})).status,403);
  assert.equal(calls.length,0);
  assert.equal((await post({...base,events:[]})).status,422);
  assert.equal(calls.length,0);
  assert.equal((await call('/api/v1/admin/status?q='+ 'x'.repeat(4100))).status,414);
  assert.equal(calls.length,0);
  const a=await post(candidate());assert.equal(a.status,201);assert.equal(a.data.mode,'automatic');assert.equal(a.data.state,'pending_review');
  const b=await post(candidate());assert.equal(b.status,200);assert.equal(b.data.id,a.data.id);
  const p=await call('/api/v1/imports/'+a.data.id+'/preview');assert.equal(p.data.events.length,35);
  assert.equal((await call('/api/v1/imports/'+a.data.id+'/publish',{method:'POST',key:receiver,body:{reason:'test'}})).status,403);
  const pub=await call('/api/v1/imports/'+a.data.id+'/publish',{method:'POST',body:{reason:'test review'}});assert.equal(pub.status,200);assert.equal(pub.data.state,'published');
  assert.equal((await call('/api/v1/maintenance/receipts',{method:'POST',body:{}})).status,400);
  const clean=await call('/api/v1/maintenance/receipts',{method:'POST',body:{apply:false}});assert.equal(clean.data.applied,false);
 });
});
test('remote auto publication only allows automatic fresh rechecks and manual remains pending',async()=>{
 await withServer({INTAKE_AUTO_PUBLISH:'true'},async({post})=>{
  const partial=candidate();partial.events=partial.events.slice(0,1);assert.equal((await post(partial)).data.state,'pending_review');
  const manual=candidate();manual.events.pop();assert.equal((await post(manual,admin)).data.mode,'manual');
  const r=await post(candidate());assert.equal(r.data.state,'published');
 });
});
test('stale base or tampered preview cannot be published',async()=>{
 await withServer({},async({post,call,receipts,setBundle})=>{
  const a=(await post(candidate())).data;const path='/api/v1/imports/'+a.id+'/publish';
  setBundle({current:base,versionId:'1',epoch:'2'});
  assert.equal((await call(path,{method:'POST',body:{reason:'test'}})).status,409);
  setBundle({current:base,versionId:'1',epoch:'1'});receipts.get(a.id).proposal.events[0].name='tampered';
  assert.equal((await call(path,{method:'POST',body:{reason:'test'}})).status,422);
 });
});

test('admin overview and exact review comparison require administrator; version operations validate inputs',async()=>{
 await withServer({},async({post,call,calls})=>{
  assert.equal((await call('/api/v1/admin/status',{key:receiver})).status,403);
  assert.equal(calls.length,0);
  const overview=await call('/api/v1/admin/status');assert.equal(overview.status,200);
  assert.equal(overview.data.retention.activeEvents,35);assert.equal(overview.data.snapshot,undefined);assert.equal(overview.data.autoEnabled,false);
  const r=await post(candidate(),admin);
  const review=await call('/api/v1/imports/'+r.data.id+'/review');
  assert.equal(review.status,200);assert.equal(review.data.diff.counts.rechecked,35);assert.deepEqual(review.data.report.held,[]);
  assert.equal((await call('/api/v1/admin/versions/compare?from=1&to=2')).data.counts.rechecked,35);
  assert.equal((await call('/api/v1/admin/versions/compare?from=1&to=9223372036854775808')).status,400);
  assert.equal((await call('/api/v1/admin/versions/3')).status,404);
  assert.equal((await call('/api/v1/admin/rollback',{method:'POST',key:receiver,body:{}})).status,403);
  assert.equal((await call('/api/v1/admin/rollback',{method:'POST',body:{targetVersion:'1',expectedVersion:'2',expectedEpoch:'2',reason:'fixture'}})).data.autoPaused,true);
  assert.equal((await call('/api/v1/admin/pause',{method:'POST',body:{paused:false,expectedEpoch:'2',expectedControl:'0',reason:'test'}})).status,409);
  assert.equal((await call('/api/v1/admin/pause',{method:'POST',body:{paused:true,expectedEpoch:'2',expectedControl:'0',reason:'test'}})).data.autoPaused,true);
 });
});

test('remote risk policy publishes qualified additions and preserves quarantine audit',async()=>{
 await withServer({INTAKE_AUTO_PUBLISH:'true',INTAKE_AUTO_POLICY:'risk-v1'},async({post,call,receipts,calls})=>{
  const d=candidate(),e=structuredClone(d.events[0]);e.id='new-safe-market';e.name='新活動測試';e.sessions=e.sessions.map((s,i)=>({...s,id:e.id+':'+i,groupId:e.id+':g1'}));d.events.push(e);d.events[0].name='可疑活動身份';
  const r=await post(d);assert.equal(r.status,201);assert.equal(r.data.state,'published');
  assert.ok(r.data.summary.quarantined.some(q=>q.id===d.events[0].id));const stored=receipts.get(r.data.id);
  assert.equal(stored.candidate.events[0].name,'可疑活動身份');assert.equal(stored.proposal.events[0].name,base.events[0].name);
  assert.ok(stored.proposal.events.some(x=>x.id===e.id));
  assert.equal(calls.filter(x=>x.name==='market_decide').length,1);
  const review=await call('/api/v1/imports/'+r.data.id+'/review');assert.ok(review.data.report.quarantined.length);
  assert.equal((await call('/api/v1/admin/status')).data.autoPolicy,'risk-v1');
 });
});
test('risk policy retries an unconfirmed pending automatic receipt on same base',async()=>{
 await withServer({INTAKE_AUTO_PUBLISH:'true',INTAKE_AUTO_POLICY:'risk-v1',TEST_FAIL_ONCE:true},async({post,calls})=>{
  const d=candidate(),first=await post(d);assert.equal(first.data.publicationUnconfirmed,true);
  const retry=await post(d);assert.equal(retry.status,200);assert.equal(retry.data.state,'published');assert.equal(retry.data.id,first.data.id);
  assert.equal(calls.filter(x=>x.name==='market_decide').length,2);
 });
});
test('administrator first bootstrap is disabled by default, preview-first and never overwrites',async()=>{
 const path='/api/v1/admin/bootstrap';
 await withServer({TEST_EMPTY:true},async({call})=>{
  assert.equal((await call('/api/v1/admin/status')).data.initialized,false);
  assert.equal((await call(path,{method:'POST',body:{candidate:base}})).status,403);
 });
 await withServer({TEST_EMPTY:true,INTAKE_BOOTSTRAP_ENABLED:'true'},async({call,calls,post})=>{
  assert.equal((await post(base)).status,409);
  assert.equal((await call(path,{method:'POST',key:receiver,body:{candidate:base}})).status,403);
  const p=await call(path,{method:'POST',body:{candidate:base}});assert.equal(p.status,200);assert.equal(p.data.applied,false);
  assert.equal(calls.filter(x=>x.name==='market_bootstrap').length,0);
  assert.equal((await call(path,{method:'POST',body:{candidate:base,confirmation:'wrong',reason:'test'}})).status,400);
  const input={candidate:base,confirmation:p.data.confirmation,reason:'reviewed fixture'};
  assert.equal((await call(path,{method:'POST',body:input})).status,201);
  assert.equal((await call('/api/v1/admin/status')).data.initialized,true);
  assert.equal((await call(path,{method:'POST',body:input})).data.alreadyInitialized,true);
  assert.equal((await call(path,{method:'POST',body:{candidate:candidate()}})).status,409);
  assert.equal(calls.filter(x=>x.name==='market_bootstrap').length,1);
 });
});

test('sender may confirm only its automatic receipt and cannot see manual or raw data',async()=>{
 await withServer({},async({post,call})=>{
  const a=await post(candidate());const status=await call('/api/v1/imports/'+a.data.id+'/status',{key:receiver});
  assert.equal(status.status,200);assert.equal(status.data.state,'pending_review');
  assert.equal(status.data.candidate,undefined);assert.equal(status.data.proposal,undefined);assert.equal(status.data.report,undefined);
  const d=candidate();d.events.pop();const m=await post(d,admin);
  assert.equal((await call('/api/v1/imports/'+m.data.id+'/status',{key:receiver})).status,404);
  assert.equal((await call('/api/v1/imports/'+a.data.id+'/preview',{key:receiver})).status,403);
 });
});

test('fresh identical risk-mode input is recorded as a normal no-change without pending review',async()=>{
 await withServer({INTAKE_AUTO_PUBLISH:'true',INTAKE_AUTO_POLICY:'risk-v1'},async({post,setBundle,calls})=>{
  const d=candidate();setBundle({current:d,versionId:'2',epoch:'2'});
  const r=await post(d);assert.equal(r.data.state,'rejected');assert.equal(r.data.summary.outcome,'no_change');
  assert.equal(calls.find(x=>x.name==='market_decide').args.decision,'reject');
 });
});

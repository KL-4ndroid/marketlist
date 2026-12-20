import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRemoteIntakeHandler} from '../backend/repository/remote-intake.mjs';
import {digest,validateCandidate,validateBoundRetainedProposal} from '../backend/intake/engine.mjs';
import {prepareBoundRetainedRiskImport,riskGate} from '../backend/intake/risk-policy.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const receiver='test-receive-token-12345678901234567890',admin='test-administrator-token-12345678901234567890';
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fixture_only',MARKET_DATA_BACKEND:'supabase',MARKET_REMOTE_INTAKE:'true',INTAKE_TOKEN:receiver,INTAKE_ADMIN_TOKEN:admin};
const now=()=>new Date('2026-12-08T10:00:00+08:00');
const candidate=()=>{const d=structuredClone(base);d.asOfDate='2026-12-08';for(const e of d.events)e.application.checkedOn=d.asOfDate;return d};
async function withServer(extra,fn){
 let bundle=extra.TEST_EMPTY?null:{current:base,versionId:'1',epoch:'1',action:'publish'},receipts=new Map(),calls=[],failOnce=extra.TEST_FAIL_ONCE;
 const rpc=async(name,args={})=>{
  calls.push({name,args});const r=receipts.get(args.rid);
  if(name==='market_read_bundle')return bundle;
  if(name==='market_admin_status')return bundle?{snapshot:bundle.current,version:bundle.versionId,epoch:bundle.epoch,controlRevision:'0',autoPaused:false,counts:{pending:0},history:[],versions:[],controlHistory:[]}:null;
  if(name==='market_admin_version')return args.version_id==='1'?(extra.TEST_VERSION_ONE??base):args.version_id==='2'?candidate():null;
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
  if(name==='market_decide'){if(failOnce){failOnce=false;throw Error('network interrupted')}r.state=args.decision==='publish'?'published':'rejected';return r.summary?.autonomousContract?{id:r.id,state:r.state,mode:r.mode,baseVersion:r.baseVersion,baseEpoch:r.baseEpoch,candidateHash:r.candidateHash,proposalHash:r.proposalHash,summary:r.summary}:{id:r.id,state:r.state};}
  if(name==='market_cleanup_receipts')return {eligible:1,applied:args.apply_changes};
  throw Error('unexpected RPC');
 };
 const handler=createRemoteIntakeHandler({env:{...env,...extra},rpc,now});
 const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port;
 const call=async(path,{key=admin,method='GET',body,headers={}}={})=>{const r=await fetch(root+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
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

const autonomyEnv={MARKET_AUTONOMOUS_V10:'1',MARKET_AUTONOMOUS_TARGET:'dev-preview',VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co',INTAKE_AUTO_POLICY:'risk-v1',INTAKE_AUTO_PUBLISH:'true'};
const autonomyHeader={'X-Intake-Contract':'risk-v1-bound-1'};
const envelope=(d=candidate())=>({contract:'risk-v1-bound-1',binding:{baseVersion:'1',baseEpoch:'1',baseHash:digest(base)},candidate:d,evidence:{
 schema:'market-days-source-proof-v1',date:d.asOfDate,runId:'fixture-test',baseHash:digest(base),candidateHash:digest(d),
 observations:d.events.map(e=>({id:e.id,directVerified:true,checkedAt:'2026-12-08T09:00:00+08:00',status:e.application.status,evidence:e.application.evidence,url:e.sources.find(s=>['organizer_announcement','organizer_platform_listing','organizer_form'].includes(s.kind))?.url,facts:'TEST ONLY fixture proof'}))
}});
const autonomousPost=(call,body)=>call('/api/v1/imports',{key:receiver,method:'POST',headers:autonomyHeader,body});
test('bound autonomy is opt-in, receiver-only, target-bound; old sender cannot bypass enabled contract',async()=>{
 await withServer({},async({call,calls})=>{assert.equal((await autonomousPost(call,envelope())).status,503);assert.equal(calls.length,0)});
 await withServer({...autonomyEnv,MARKET_AUTONOMOUS_TARGET:'production'},async({call,calls})=>{assert.equal((await autonomousPost(call,envelope())).status,503);assert.equal(calls.length,0)});
 await withServer(autonomyEnv,async({call,post,calls})=>{
  assert.equal((await call('/api/v1/imports/base',{headers:autonomyHeader})).status,403);
  assert.equal((await post(candidate())).status,422);
  assert.equal(calls.length,0);
  const r=await call('/api/v1/imports/base',{key:receiver,headers:autonomyHeader});
  assert.equal(r.status,200);assert.equal(r.data.baseHash,digest(base));assert.deepEqual(r.data.snapshot,base);assert.equal(r.data.target,'dev-preview');
 });
});
test('bound autonomy publishes only fully evidenced same-day risk-approved updates, returns existing receipt on replay',async()=>{
 await withServer(autonomyEnv,async({call,calls,setBundle,receipts})=>{
  const doc=envelope();const first=await autonomousPost(call,doc);
  assert.equal(first.status,201,JSON.stringify(first.data));assert.equal(first.data.published,true);
  assert.equal(first.data.summary.binding.candidateHash,digest(doc.candidate));
  const stored=receipts.get(first.data.id);
  setBundle({current:stored.proposal,versionId:'2',epoch:'2',action:'publish'});
  const replay=await autonomousPost(call,doc);
  assert.equal(replay.status,200);assert.equal(replay.data.duplicate,true);assert.equal(replay.data.id,first.data.id);
  assert.equal(calls.filter(c=>c.name==='market_receive').length,1);assert.equal(calls.filter(c=>c.name==='market_decide').length,1);
  doc.evidence.observations[0].facts='Changed proof';
  assert.equal((await autonomousPost(call,doc)).status,409);
  assert.equal(calls.filter(c=>c.name==='market_receive').length,1);
 });
});
test('bound autonomy blocks changed base, missing evidence, wrong-day evidence, and quarantine before receipt creation',async()=>{
 await withServer(autonomyEnv,async({call,calls,setBundle})=>{
  let doc=envelope();doc.evidence.observations=[];
  assert.equal((await autonomousPost(call,doc)).status,422);
  doc=envelope();doc.evidence.observations[0].checkedAt='2026-12-07T09:00:00+08:00';
  assert.equal((await autonomousPost(call,doc)).status,422);
  const changed=candidate();changed.events[0].name='TEST ONLY changed identity';
  const held=await autonomousPost(call,envelope(changed));
  assert.equal(held.status,200,JSON.stringify(held.data));assert.equal(held.data.state,'blocked');
  setBundle({current:base,versionId:'1',epoch:'2',action:'publish'});
  assert.equal((await autonomousPost(call,envelope())).status,409);
  assert.equal(calls.filter(c=>c.name==='market_receive'||c.name==='market_decide').length,0);
 });
});
test('bound autonomy recovers an uncertain publication via exact prior receipt; no second receive',async()=>{
 await withServer({...autonomyEnv,TEST_FAIL_ONCE:true},async({call,calls})=>{
  const doc=envelope();const first=await autonomousPost(call,doc);
  assert.equal(first.status,200,JSON.stringify(first.data));assert.equal(first.data.publicationUnconfirmed,true);
  const second=await autonomousPost(call,doc);
  assert.equal(second.status,200,JSON.stringify(second.data));assert.equal(second.data.published,true);assert.equal(second.data.id,first.data.id);
  assert.equal(calls.filter(c=>c.name==='market_receive').length,1);
  assert.equal(calls.filter(c=>c.name==='market_decide').length,2);
 });
});
test('bound autonomy no-change is read-only and rollback disables publication',async()=>{
 await withServer(autonomyEnv,async({call,calls,setBundle})=>{
  const d=candidate();const doc=envelope(d);doc.binding.baseHash=digest(d);doc.evidence.baseHash=digest(d);
  setBundle({current:d,versionId:'1',epoch:'1',action:'publish'});
  const r=await autonomousPost(call,doc);
  assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.state,'no_change');assert.equal(r.data.writes,false);
  setBundle({current:d,versionId:'1',epoch:'1',action:'rollback'});
  assert.equal((await autonomousPost(call,doc)).status,409);
  assert.equal(calls.filter(c=>c.name==='market_receive'||c.name==='market_decide').length,0);
 });
});

test('commissioning exposes only receiver-authenticated full baseline with publication and normal intake disabled',async()=>{
 await withServer({...autonomyEnv,MARKET_AUTONOMOUS_V10:'commission',MARKET_REMOTE_INTAKE:'false',INTAKE_AUTO_PUBLISH:'false'},async({call,calls})=>{
  const baseResponse=await call('/api/v1/imports/base',{key:receiver,headers:autonomyHeader});
  assert.equal(baseResponse.status,200);assert.equal(baseResponse.data.autonomyMode,'commission');
  assert.equal(baseResponse.data.baseHash,digest(base));assert.equal((await autonomousPost(call,envelope())).status,503);
  assert.equal((await call('/api/v1/admin/status')).status,503);
  assert.equal((await call('/api/v1/imports/base',{headers:autonomyHeader})).status,403);
  assert.equal((await call('/api/v1/imports/base',{key:receiver})).status,503);
  assert.deepEqual(calls.map(c=>c.name),['market_read_bundle']);
 });
});

const retainedContract='risk-v1-bound-2',retainedHeader={'X-Intake-Contract':retainedContract},retainedEnv={...autonomyEnv,MARKET_AUTONOMOUS_CONTRACT:retainedContract};
function legacyBase(){
 const d=structuredClone(base),e=d.events[0];
 Object.assign(e.application,{status:'unverified',checkedOn:null,evidence:null,deadlineType:'unpublished',deadlineAt:null,deadlineDate:null,waitlistFrom:null});
 for(const s of e.sessions)Object.assign(s,{applicationDeadlineAt:null,availability:'not_reported'});
 return d;
}
function retainedEnvelope(b,d=candidate()){
 const doc=envelope(d);
 doc.contract=retainedContract;doc.binding.baseHash=digest(b);doc.evidence.baseHash=digest(b);
 return doc;
}
const retainedPost=(call,doc)=>call('/api/v1/imports',{key:receiver,method:'POST',headers:retainedHeader,body:doc});
test('retained revision commission is DEV-only and exact hash; v1 remains strict',async()=>{
 const b=legacyBase();
 await withServer(autonomyEnv,async({call,setBundle})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  assert.equal((await call('/api/v1/imports/base',{key:receiver,headers:autonomyHeader})).status,409);
 });
 await withServer({...retainedEnv,MARKET_AUTONOMOUS_V10:'commission',MARKET_REMOTE_INTAKE:'false',INTAKE_AUTO_PUBLISH:'false'},async({call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const r=await call('/api/v1/imports/base',{key:receiver,headers:retainedHeader});
  assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.contract,retainedContract);assert.equal(r.data.baseHash,digest(b));assert.deepEqual(r.data.snapshot,b);
  assert.equal((await call('/api/v1/imports/base',{key:receiver,headers:autonomyHeader})).status,503);
  assert.equal((await retainedPost(call,retainedEnvelope(b))).status,503);
  assert.equal(calls.filter(c=>c.name!=='market_read_bundle').length,0);
 });
 await withServer({...retainedEnv,MARKET_AUTONOMOUS_TARGET:'production',VERCEL_ENV:'production',SUPABASE_URL:'https://fvdufmvoaiypgaxnuixz.supabase.co'},async({call,calls})=>{
  assert.ok([422,503].includes((await call('/api/v1/imports/base',{key:receiver,headers:retainedHeader})).status));assert.equal(calls.length,0);
 });
});
test('retained revision preserves exact unknown event, strict candidate, coverage and evidence gates',async()=>{
 const b=legacyBase(),d=candidate();d.events.shift();
 const result=prepareBoundRetainedRiskImport(b,d);
 assert.equal(digest(result.proposed.events[0]),digest(b.events[0]));assert.equal(result.proposed.events.length,b.events.length);
 assert.equal(result.report.originalMissing.includes(b.events[0].id),true);
 assert.throws(()=>validateCandidate(result.proposed));
 for(const mutate of [x=>{x.events[0].name+='tampered'},x=>{x.events.shift()},x=>{x.events[0].sessions[0].availability='open'}]){
  const bad=structuredClone(result.proposed);mutate(bad);assert.throws(()=>validateBoundRetainedProposal(b,bad));
 }
 const partial=structuredClone(d);partial.events=partial.events.slice(0,1);
 assert.ok(riskGate(b,{...prepareBoundRetainedRiskImport(b,partial),candidate:partial},now()).reasons.includes('active_coverage_drop'));
 await withServer(retainedEnv,async({call,setBundle,calls,receipts})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const invalid=structuredClone(d);invalid.events.unshift(b.events[0]);assert.equal((await retainedPost(call,retainedEnvelope(b,invalid))).status,422);
  let doc=retainedEnvelope(b,d);doc.evidence.observations=[];assert.equal((await retainedPost(call,doc)).status,422);
  doc=retainedEnvelope(b,d);doc.binding.baseEpoch='2';assert.equal((await retainedPost(call,doc)).status,409);
  assert.equal(calls.filter(c=>['market_receive','market_decide'].includes(c.name)).length,0);
  doc=retainedEnvelope(b,d);const first=await retainedPost(call,doc);
  assert.equal(first.status,201,JSON.stringify(first.data));assert.equal(first.data.published,true);
  const stored=receipts.get(first.data.id);assert.equal(digest(stored.proposal.events[0]),digest(b.events[0]));
  setBundle({current:stored.proposal,versionId:'2',epoch:'2',action:'publish'});
  const again=await retainedPost(call,doc);assert.equal(again.status,200);assert.equal(again.data.duplicate,true);
  assert.equal(calls.filter(c=>c.name==='market_receive').length,1);
 });
});
test('retained revision refuses new unknown, changed unknown, and earlier contract receipt',async()=>{
 const b=legacyBase(),d=candidate();
 const extra=structuredClone(b.events[0]);extra.id='new-unknown-fixture';extra.sessions=extra.sessions.map((s,i)=>({...s,id:extra.id+'-'+i}));
 const added=structuredClone(d);added.events.push(extra);assert.throws(()=>prepareBoundRetainedRiskImport(b,added));
 const altered=structuredClone(b.events[0]);altered.name+='changed';const changed=structuredClone(d);changed.events[0]=altered;assert.throws(()=>prepareBoundRetainedRiskImport(b,changed));
 await withServer(retainedEnv,async({call,setBundle,receipts,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const doc=retainedEnvelope(b,d);const priorId=digest(['risk-v1-bound-1','dev-preview','1','1',digest(b),digest(d)]);
  receipts.set(priorId,{id:priorId,state:'pending_review',mode:'automatic'});
  const r=await retainedPost(call,doc);assert.equal(r.status,409);assert.equal(r.data.error,'autonomous_prior_contract_receipt');assert.equal(calls.filter(c=>c.name==='market_receive').length,0);
 });
});

const indexedContract='risk-v1-bound-3',indexedHeader={'X-Intake-Contract':indexedContract},indexedEnv={...autonomyEnv,MARKET_AUTONOMOUS_CONTRACT:indexedContract};
function indexFixture(){
 const b=legacyBase(),d=structuredClone(b);d.asOfDate='2026-12-08';
 const n=structuredClone(b.events[0]);n.id='indexed-fixture';n.name='TEST ONLY indexed market';
 n.sessions=n.sessions.map((s,i)=>({...s,id:n.id+'-'+i}));
 n.sources=[{kind:'public_recruitment_listing',url:'https://17847market.com.tw/fixture',recruitmentSummary:'TEST ONLY public listing states market recruitment, dates and venue'}];
 n.application.url=n.sources[0].url;d.events.push(n);return {b,d,n};
}
function indexDoc(b,d,n){
 const doc=retainedEnvelope(b,d);doc.contract=indexedContract;
 doc.evidence.observations=[{id:n.id,directVerified:false,checkedAt:null,observedAt:'2026-12-08T09:00:00+08:00',status:'unverified',evidence:null,sourceMethod:'public_index',url:n.sources[0].url,facts:n.sources[0].recruitmentSummary,linkChecks:[{url:n.sources[0].url,result:'basic_pass'}]}];
 return doc;
}
const indexPost=(call,doc)=>call('/api/v1/imports',{key:receiver,method:'POST',headers:indexedHeader,body:doc});
test('bound-3 indexes new unknown without claiming current recruitment, retains every previous record and replays idempotently',async()=>{
 const {b,d,n}=indexFixture();
 await withServer(indexedEnv,async({call,setBundle,receipts,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const doc=indexDoc(b,d,n);
  const first=await indexPost(call,doc);assert.equal(first.status,201,JSON.stringify(first.data));assert.equal(first.data.published,true);
  const p=receipts.get(first.data.id).proposal;
  assert.deepEqual(p.events.slice(0,b.events.length),b.events);assert.deepEqual(p.events.at(-1),n);
  setBundle({current:p,versionId:'2',epoch:'2',action:'publish'});
  const replay=await indexPost(call,doc);assert.equal(replay.status,200);assert.equal(replay.data.duplicate,true);
  assert.equal(calls.filter(c=>c.name==='market_receive').length,1);assert.equal(calls.filter(c=>c.name==='market_decide').length,1);
 });
});
test('bound-3 rejects false checked date, missing proof, unsafe link, old record alteration and wrong target',async()=>{
 const {b,d,n}=indexFixture();
 await withServer(indexedEnv,async({call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  for(const mutation of [o=>{o.checkedAt=o.observedAt},o=>{o.facts='invented'},o=>{o.linkChecks=[]},o=>{o.observedAt='2026-12-07T09:00:00+08:00'},o=>{o.directVerified=true}]){
   const doc=indexDoc(b,d,n);mutation(doc.evidence.observations[0]);assert.equal((await indexPost(call,doc)).status,422);
  }
  for(const url of ['http://market-index.example.com/fixture','https://127.0.0.1/','https://user@market-index.example.com/','https://market-index.example.com/payload.exe','https://evil.internal/','https://bit.ly/opaque']){
   const v=structuredClone(d),z=v.events.at(-1);z.application.url=url;z.sources[0].url=url;
   const r=await indexPost(call,indexDoc(b,v,z));assert.ok(r.status===422||r.data.state==='blocked',JSON.stringify(r.data));
  }
  const v=structuredClone(d);v.events[0].name+=' modified';const blocked=await indexPost(call,indexDoc(b,v,v.events.at(-1)));assert.equal(blocked.status,200);assert.equal(blocked.data.state,'blocked');assert.equal(blocked.data.writes,false);
  assert.equal(calls.filter(c=>['market_receive','market_decide'].includes(c.name)).length,0);
 });
 await withServer({...indexedEnv,MARKET_AUTONOMOUS_TARGET:'production',VERCEL_ENV:'production',SUPABASE_URL:'https://fvdufmvoaiypgaxnuixz.supabase.co'},async({call,calls})=>{
  assert.ok([422,503].includes((await indexPost(call,indexDoc(b,d,n))).status));assert.equal(calls.length,0);
 });
});
test('bound-3 commission is read only; bound-2 rejects new indexed unknown',async()=>{
 const {b,d,n}=indexFixture();
 await withServer({...indexedEnv,MARKET_AUTONOMOUS_V10:'commission',MARKET_REMOTE_INTAKE:'false',INTAKE_AUTO_PUBLISH:'false'},async({call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const result=await call('/api/v1/imports/base',{key:receiver,headers:indexedHeader});assert.equal(result.status,200);assert.equal(result.data.contract,indexedContract);
  assert.equal((await indexPost(call,indexDoc(b,d,n))).status,503);assert.equal(calls.filter(c=>['market_receive','market_decide'].includes(c.name)).length,0);
 });
 await withServer(retainedEnv,async({call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  assert.equal((await retainedPost(call,retainedEnvelope(b,d))).status,422);assert.equal(calls.filter(c=>c.name==='market_receive').length,0);
 });
});

const prodIndexedEnv={...indexedEnv,MARKET_AUTONOMOUS_PROD_BOUND3:'1',MARKET_AUTONOMOUS_TARGET:'production',VERCEL_ENV:'production',SUPABASE_URL:'https://fvdufmvoaiypgaxnuixz.supabase.co'};
test('explicit PROD bound-3 commission authenticates read-only; never accepts POST',async()=>{
 const {b,d,n}=indexFixture();
 await withServer({...prodIndexedEnv,MARKET_AUTONOMOUS_V10:'commission',MARKET_REMOTE_INTAKE:'false',INTAKE_AUTO_PUBLISH:'false'},async({call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  assert.equal((await call('/api/v1/imports/base',{key:'wrong-token',headers:indexedHeader})).status,401);
  const r=await call('/api/v1/imports/base',{key:receiver,headers:indexedHeader});
  assert.equal(r.status,200);assert.equal(r.data.contract,indexedContract);assert.equal(r.data.target,'production');assert.equal(r.data.autonomyMode,'commission');assert.equal(r.data.baseHash,digest(b));
  assert.equal((await indexPost(call,indexDoc(b,d,n))).status,503);
  assert.deepEqual(calls.map(c=>c.name),['market_read_bundle']);
 });
});
test('explicit PROD bound-3 rejects cross-target, cross-runtime, wrong DB and unapproved contract',async()=>{
 for(const wrong of [{MARKET_AUTONOMOUS_PROD_BOUND3:'0'},{VERCEL_ENV:'preview'},{SUPABASE_URL:autonomyEnv.SUPABASE_URL},{MARKET_AUTONOMOUS_TARGET:'dev-preview'},{MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-2'}]){
  await withServer({...prodIndexedEnv,...wrong},async({call,calls})=>{
   assert.ok([422,503].includes((await call('/api/v1/imports/base',{key:receiver,headers:indexedHeader})).status));assert.equal(calls.length,0);
  });
 }
});
test('explicit PROD bound-3 active publishes same-day indexed records with target-bound idempotency in mock only',async()=>{
 const {b,d,n}=indexFixture();
 await withServer(prodIndexedEnv,async({call,setBundle,calls,receipts})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const doc=indexDoc(b,d,n);
  const priorId=digest(['risk-v1-bound-1','production','1','1',digest(b),digest(d)]);
  receipts.set(priorId,{id:priorId,state:'pending_review',mode:'automatic'});
  assert.equal((await indexPost(call,doc)).status,409);receipts.delete(priorId);
  const wrong=structuredClone(doc);wrong.binding.baseEpoch='2';assert.equal((await indexPost(call,wrong)).status,409);
  const bad=structuredClone(doc);bad.evidence.observations[0].linkChecks=[];assert.equal((await indexPost(call,bad)).status,422);
  const r=await indexPost(call,doc);assert.equal(r.status,201,JSON.stringify(r.data));assert.equal(r.data.published,true);assert.equal(r.data.summary.binding.target,'production');
  assert.equal(r.data.id,digest([indexedContract,'production','1','1',digest(b),digest(d)]));
  setBundle({current:receipts.get(r.data.id).proposal,versionId:'2',epoch:'2',action:'publish'});
  assert.equal((await indexPost(call,doc)).data.duplicate,true);
  assert.equal(calls.filter(c=>c.name==='market_receive').length,1);assert.equal(calls.filter(c=>c.name==='market_decide').length,1);
 });
});

const directReviewEnv={...indexedEnv,MARKET_AUTONOMOUS_V10:'review',INTAKE_AUTO_PUBLISH:'false'};
test('manual upload receives plain candidates, retains indexed history and requires administrator publication',async()=>{
 const {b,d,n}=indexFixture();
 await withServer({...directReviewEnv,TEST_VERSION_ONE:b},async({post,call,setBundle,receipts,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  assert.equal((await post(d,'wrong-token')).status,401);
  assert.equal((await post(d,receiver)).status,403);
  assert.equal(calls.length,0);
  const first=await post(d,admin);
  assert.equal(first.status,201,JSON.stringify(first.data));
  assert.equal(first.data.state,'pending_review');assert.equal(first.data.mode,'manual');assert.equal(first.data.reviewOnly,true);
  const p=receipts.get(first.data.id).proposal;
  assert.deepEqual(p.events.slice(0,b.events.length),b.events);
  assert.deepEqual(p.events.at(-1),n);
  assert.equal((await post(d,admin)).data.duplicate,true);
  assert.equal((await call('/api/v1/imports/'+first.data.id+'/status',{key:receiver})).status,403);
  assert.equal((await call('/api/v1/imports/'+first.data.id+'/status',{key:admin})).data.state,'pending_review');
  assert.equal((await call('/api/v1/imports/'+first.data.id+'/review',{key:receiver})).status,403);
  // Historical baseline has unverified/null checkedOn; review must use actual stored version.
  assert.throws(()=>validateCandidate(b),/查核日期或期限格式錯誤/);
  const reviewPath='/api/v1/imports/'+first.data.id+'/review';
  const review=await call(reviewPath);
  assert.equal(review.status,200,JSON.stringify(review.data));assert.equal(review.data.state,'pending_review');
  assert.equal(review.data.diff.fromHash,digest(b));assert.equal(review.data.diff.toHash,digest(p));
  assert.deepEqual(review.data.diff.counts,{added:1,removed:0,changed:0,rechecked:0,unchanged:b.events.length});
  assert.deepEqual(review.data.diff.changes.map(x=>x.id),[n.id]);
  assert.equal(calls.filter(x=>x.name==='market_decide').length,0);
  // Invalid unknown data still fails comparison, and never publishes.
  const malformed=receipts.get(first.data.id).proposal.events[0];
  malformed.application.status='open';
  assert.equal((await call(reviewPath)).status,503);
  malformed.application.status='unverified';
  assert.equal((await call(reviewPath)).status,200);
  const publish='/api/v1/imports/'+first.data.id+'/publish';
  assert.equal((await call(publish,{key:receiver,method:'POST',body:{reason:'test'}})).status,403);
  assert.equal(calls.filter(x=>x.name==='market_decide').length,0);
  const approved=await call(publish,{method:'POST',body:{reason:'TEST ONLY reviewed source'}});
  assert.equal(approved.status,200,JSON.stringify(approved.data));
  assert.equal(approved.data.state,'published');
  assert.equal(calls.filter(x=>x.name==='market_decide').length,1);
 });
});
test('direct review fails closed on auto publication, wrong target, old date, labels and alternate headers',async()=>{
 const {b,d,n}=indexFixture();
 for(const wrong of [{INTAKE_AUTO_PUBLISH:'true'},{SUPABASE_URL:prodIndexedEnv.SUPABASE_URL},{MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-2'},{MARKET_REMOTE_INTAKE:'false'}]){
  await withServer({...directReviewEnv,...wrong},async({post,calls})=>{
   assert.equal((await post(d)).status,503);assert.equal(calls.length,0);
  });
 }
 await withServer(directReviewEnv,async({post,call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  assert.equal((await indexPost(call,indexDoc(b,d,n))).status,403);
  assert.equal((await call('/api/v1/imports',{key:admin,method:'POST',headers:indexedHeader,body:indexDoc(b,d,n)})).status,422);
  const old=structuredClone(d);old.asOfDate='2026-12-07';
  assert.equal((await post(old,admin)).status,422);
  const changed=structuredClone(d);changed.labels.categories['test-only']='TEST';
  assert.equal((await post(changed,admin)).status,422);
  assert.equal(calls.filter(x=>['market_receive','market_decide'].includes(x.name)).length,0);
 });
});
test('direct review preserves risky records and revalidates stored proposal at approval',async()=>{
 const {b,d,n}=indexFixture();
 await withServer(directReviewEnv,async({post,call,setBundle,receipts,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  const risky=structuredClone(d);
  risky.events[0].name='TEST ONLY changed identity';
  const first=await post(risky,admin);
  assert.equal(first.status,201,JSON.stringify(first.data));
  assert.ok(first.data.summary.quarantined.some(q=>q.id===risky.events[0].id));
  assert.deepEqual(receipts.get(first.data.id).proposal.events[0],b.events[0]);
  const publish='/api/v1/imports/'+first.data.id+'/publish';
  setBundle({current:b,versionId:'1',epoch:'2',action:'publish'});
  assert.equal((await call(publish,{method:'POST',body:{reason:'test'}})).status,409);
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  receipts.get(first.data.id).proposal.events.at(-1).name='TEST ONLY tampered';
  assert.equal((await call(publish,{method:'POST',body:{reason:'test'}})).status,422);
  assert.equal(calls.filter(x=>x.name==='market_decide').length,0);
 });
});

test('manual review requires only administrator credential and rejects without publishing',async()=>{
 const {b,d}=indexFixture();
 await withServer({...directReviewEnv,INTAKE_TOKEN:undefined},async({post,call,setBundle,calls})=>{
  setBundle({current:b,versionId:'1',epoch:'1',action:'publish'});
  assert.equal((await post(d,receiver)).status,401);
  const r=await post(d,admin);assert.equal(r.status,201,JSON.stringify(r.data));assert.equal(r.data.mode,'manual');
  const rejected=await call('/api/v1/imports/'+r.data.id+'/reject',{method:'POST',body:{reason:'TEST ONLY rejected'}});
  assert.equal(rejected.status,200);assert.equal(rejected.data.state,'rejected');
  assert.equal(calls.filter(x=>x.name==='market_decide'&&x.args.decision==='publish').length,0);
 });
});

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
 let bundle={current:base,versionId:'1',epoch:'1'},receipts=new Map(),calls=[];
 const rpc=async(name,args={})=>{
  calls.push({name,args});const r=receipts.get(args.rid);
  if(name==='market_read_bundle')return bundle;
  if(name==='market_receive'){
   if(r)return {...r,duplicate:true};
   const rec={id:args.rid,state:'pending_review',mode:args.mode_name,baseVersion:args.bver,baseEpoch:args.bepoch,candidateHash:args.chash,proposalHash:args.phash,candidate:args.candidate_doc,proposal:args.proposal_doc,report:args.review_doc,summary:args.summary_doc};
   receipts.set(rec.id,rec);return {id:rec.id,state:rec.state,mode:rec.mode,summary:rec.summary,duplicate:false};
  }
  if(name==='market_receipt_list')return [...receipts.values()].map(({candidate,proposal,report,...x})=>x);
  if(name==='market_receipt')return r?(args.include_payload?r:(({candidate,proposal,report,...x})=>x)(r)):null;
  if(name==='market_decide'){r.state=args.decision==='publish'?'published':'rejected';return {id:r.id,state:r.state};}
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

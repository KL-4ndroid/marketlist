import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const source=readFileSync(new URL('../backend/gas/AutonomousRecruitmentWorker.gs',import.meta.url),'utf8');
function setup(){
 const warnings=[],logs=[];
 const ctx=vm.createContext({console:{info:s=>logs.push(s),warn:s=>warnings.push(s)},mdCheck:(ok,code)=>{if(!ok)throw Error(code)},Utilities:{
  DigestAlgorithm:{SHA_256:'SHA_256'},computeDigest:(_,v)=>[...createHash('sha256').update(Buffer.from(v)).digest()],
  newBlob:s=>({getBytes:()=>[...Buffer.from(s)]}),getUuid:()=> '12345678-1234-1234-1234-123456789012'
 }});
 vm.runInContext(source,ctx);
 return {ctx,warnings,logs,fn:name=>vm.runInContext(name,ctx)};
}
const day='2026-12-12',target='dev-preview',hash='a'.repeat(64);
const base={autonomyMode:'commission',baseVersion:'2',baseEpoch:'3',baseHash:hash,token:'SECRET_SENTINEL',snapshot:{private:'SECRET_SENTINEL'}};
const clock=()=> '2026-12-12T00:00:00.000Z';
const deps=(overrides={})=>({store:{getProperty:()=>null},refresh:()=>base,discover:()=>{throw Error('unexpected discover')},status:()=>{throw Error('unexpected status')},post:()=>{throw Error('unexpected post')},...overrides});
test('commission writes verified state without sending or including secrets',()=>{
 const {fn}=setup(),saved=[];
 assert.equal(fn('mdAutoRunObserved_')(deps(),day,target,d=>saved.push(d),clock),'AUTO_V10_COMMISSION_READY');
 assert.equal(saved.length,1);assert.equal(saved[0].mode,'commission');assert.equal(saved[0].baseEpoch,'3');
 assert.equal(saved[0].stage,'AUTO_V10_COMMISSION_READY');assert.equal(saved[0].error,null);
 assert.ok(!JSON.stringify(saved[0]).includes('SECRET_SENTINEL'));
});
test('active no handoff is not publication',()=>{
 const {fn}=setup(),saved=[];
 assert.equal(fn('mdAutoRunObserved_')(deps({refresh:()=>({...base,autonomyMode:'active'}),discover:()=>null}),day,target,d=>saved.push(d),clock),'AUTO_V10_NO_HANDOFF');
 assert.equal(saved[0].stage,'AUTO_V10_NO_HANDOFF');assert.equal(saved[0].mode,'active');
});
test('known error survives telemetry and unknown raw errors are not saved',()=>{
 const {fn}=setup(),saved=[];
 for(const message of ['AUTO_V10_STALE_REPORT','sensitive raw response SECRET_SENTINEL']){
  assert.throws(()=>fn('mdAutoRunObserved_')(deps({refresh:()=>{throw Error(message)}}),day,target,d=>saved.push(d),clock),new RegExp(message));
 }
 assert.equal(saved[0].error,'AUTO_V10_STALE_REPORT');
 assert.equal(saved[1].error,'AUTO_V10_UNCLASSIFIED_ERROR');assert.equal(saved[1].baseVersion,null);
 assert.ok(!JSON.stringify(saved).includes('SECRET_SENTINEL'));
});
test('health write error never changes sender result or original error',()=>{
 const {fn,warnings}=setup();const fail=()=>{throw Error('SECRET_SENTINEL')};
 assert.equal(fn('mdAutoRunObserved_')(deps(),day,target,fail,clock),'AUTO_V10_COMMISSION_READY');
 assert.throws(()=>fn('mdAutoRunObserved_')(deps({refresh:()=>{throw Error('AUTO_V10_API_HTTP_503')}}),day,target,fail,clock),/AUTO_V10_API_HTTP_503/);
 assert.equal(warnings.length,2);assert.ok(!JSON.stringify(warnings).includes('SECRET_SENTINEL'));
});
test('daily health file create, update same id and verify readback; reject conflicting file',()=>{
 const {ctx,fn}=setup(),cfg={target,folder:'folder-id-12345',oauth:'fake-oauth'};
 const doc=fn('mdAutoHealthDoc_')(target,day,clock(),clock(),base,'AUTO_V10_COMMISSION_READY',null);
 const raw=JSON.stringify(doc);let previous=null,reads=0,requests=[];
 ctx.mdAutoList_=(_cfg,condition)=>{assert.equal(condition,"name = 'worker-health-dev-preview-2026-12-12.json'");return previous?[{id:'health-file-12345',size:String(Buffer.byteLength(JSON.stringify(previous))),sha256Checksum:hash}]:[]};
 ctx.mdAutoRead_=(_cfg,id,name,sha,size,max)=>{reads++;assert.equal(id,'health-file-12345');assert.equal(max,8192);assert.equal(name,'worker-health-dev-preview-2026-12-12.json');return previous};
 ctx.UrlFetchApp={fetch:(url,opt)=>{
  requests.push({url,method:opt.method});
  if(opt.method==='post'){assert.ok(opt.payload.includes(raw));previous=doc}
  else {assert.equal(opt.method,'patch');previous=JSON.parse(opt.payload)}
  return {getResponseCode:()=>opt.method==='post'?201:200,getContentText:()=>JSON.stringify({id:'health-file-12345'})};
 }};
 assert.equal(fn('mdAutoSaveHealth_')(cfg,doc),'health-file-12345');
 assert.equal(fn('mdAutoSaveHealth_')(cfg,{...doc,stage:'AUTO_V10_NO_HANDOFF'}),'health-file-12345');
 assert.deepEqual(requests.map(r=>r.method),['post','patch']);assert.equal(reads,3);
 previous={...doc,schema:'other'};assert.throws(()=>fn('mdAutoSaveHealth_')(cfg,doc),/AUTO_V10_HEALTH_FILE_CONFLICT/);assert.equal(requests.length,2);
});

test('PROD worker uses dedicated contract property and fixed production origin, DEV origin unchanged',()=>{
 const {ctx,fn}=setup();
 ctx.mdIdentity=()=>({iss:'iss',aud:'aud',sub:'sub',token:'test'});
 ctx.ScriptApp={getOAuthToken:()=> 'test'};
 const props={MD_AUTO_V10_ENABLED:'1',MD_AUTO_V10_TARGET:'production',MD_AUTO_V10_PROD_TOKEN:'a'.repeat(40),MD_AUTO_V10_PROD_FOLDER_ID:'folder-id-12345',MD_AUTO_V10_DEV_TOKEN:'b'.repeat(40),MD_AUTO_V10_DEV_FOLDER_ID:'folder-id-67890',MD_GOOGLE_ISS:'iss',MD_GOOGLE_AUD:'aud',MD_GOOGLE_SUB:'sub'};
 const config=()=>fn('mdAutoConfig_')({getProperty:k=>props[k]??null});
 assert.equal(config().contract,'risk-v1-bound-1');
 props.MD_AUTO_V10_PROD_CONTRACT='risk-v1-bound-3';
 assert.equal(config().contract,'risk-v1-bound-3');assert.equal(config().origin,'https://marketlist-git-main-milubanban.vercel.app');
 props.MD_AUTO_V10_PROD_CONTRACT='risk-v1-bound-2';assert.throws(config,/AUTO_V10_CONTRACT_CONFIG/);
 delete props.MD_AUTO_V10_PROD_CONTRACT;props.MD_AUTO_V10_DEV_CONTRACT='risk-v1-bound-3';assert.throws(config,/AUTO_V10_CONTRACT_CONFIG/);
 props.MD_AUTO_V10_TARGET='dev-preview';assert.equal(config().origin,'https://marketlist-git-fix-autonomous-operations-stab-1210a1-milubanban.vercel.app');
 props.MD_AUTO_V10_PROD_CONTRACT='risk-v1-bound-3';assert.throws(config,/AUTO_V10_CONTRACT_CONFIG/);
});

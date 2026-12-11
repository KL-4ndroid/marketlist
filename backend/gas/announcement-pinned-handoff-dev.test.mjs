import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {digest} from '../intake/engine.mjs';

const source=readFileSync(new URL('./AnnouncementPinnedHandoffDev.gs',import.meta.url),'utf8');
const day='2026-12-11', baseHash='a'.repeat(64), folder='fixture-folder', reportId='fixture-report', candidateId='fixture-candidate', evidenceId='fixture-evidence';
const suffix=day+'-fixture-REVIEW-ONLY.json';
const sha=b=>createHash('sha256').update(b).digest('hex');
function harness({mutate=()=>{},outcomePatch={},metaPatch={},bytesPatch=false,propsPatch={}}={}){
 const candidate={schemaVersion:'1.1.0',asOfDate:day,events:[{sessions:[{}]}]};
 const binding={baseVersion:'11',baseEpoch:'11',baseHash,candidateHash:digest(candidate),proposalHash:'b'.repeat(64)};
 const preflight={mode:'preview',outcome:'review_only',writes:false,published:false,receipt:null,stageEligible:false,confirmation:null,reviewBinding:binding};
 const evidence={schema:'market-days-source-proof-v1',date:day,runId:'fixture',baseHash,candidateHash:binding.candidateHash};
 const entry=(name,id,doc)=>({name,id,sha256:sha(JSON.stringify(doc)),sizeBytes:Buffer.byteLength(JSON.stringify(doc))});
 const c=entry('market-days-candidate-'+suffix,candidateId,candidate), e=entry('source-evidence-'+suffix,evidenceId,evidence);
 const report={date:day,runId:'fixture',mode:'RESEARCH_ONLY',policyRevision:'announcement-v1.1-retained-review',baseHash,handoff:{status:'COMPLETE',files:{candidate:c,evidence:e}},execution:{status:'NOT_SENT',candidateEventCount:1,candidateSessionCount:1,preflight}};
 const outcome={...structuredClone(preflight),reviewReady:false,blockers:['retained_contract_requires_operator_approval'],counts:{applied:0,retained:7},...outcomePatch};
 mutate({report,candidate,evidence});
 const docs=new Map([[reportId,{name:'validation-report-'+suffix,doc:report}],[candidateId,{name:c.name,doc:candidate}],[evidenceId,{name:e.name,doc:evidence}]]);
 const props={MD_ANNOUNCEMENT_DEV_FOLDER_ID:folder,MD_ANNOUNCEMENT_DEV_REPORT_ID:reportId,MD_ANNOUNCEMENT_DEV_REPORT_SHA256:sha(JSON.stringify(report)),...propsPatch};
 const posts=[],logs=[],reads=[];
 const ctx={mdCheck:(ok,msg)=>{if(!ok)throw Error(msg)},mdAnnouncementBase_:()=>({versionHash:baseHash}),mdDay:()=>day,mdAnnouncementDigest_:digest,
 mdAnnouncementReviewBinding_:()=>{},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},ScriptApp:{getOAuthToken:()=> 'fixture'},
 Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest:(alg,b)=>[...createHash('sha256').update(Buffer.from(b)).digest()]},
 UrlFetchApp:{fetch:(url,opts)=>{assert.equal(opts.followRedirects,false);const id=url.match(/files\/([^?]+)/)[1];reads.push(id);const f=docs.get(id);assert.ok(f);const raw=Buffer.from(JSON.stringify(f.doc));const meta={id,name:f.name,mimeType:'application/json',parents:[folder],trashed:false,size:String(raw.length),...(id===candidateId?metaPatch:{})};const body=url.includes('alt=media')?(bytesPatch&&id===candidateId?Buffer.concat([raw,Buffer.from(' ')]):raw):Buffer.from(JSON.stringify(meta));return {getResponseCode:()=>200,getContentText:()=>body.toString(),getBlob:()=>({getBytes:()=>[...body]})};}},
 mdAnnouncementProbe_:(store,path,payload)=>{posts.push({path,payload});return outcome},console:{info:v=>logs.push(v)}};
 runInNewContext(source,ctx);return {run:()=>ctx.previewMarketDaysAnnouncementVerified(),posts,logs,reads};
}
test('pinned bundle accepts the exact v1.1 review response',()=>{const h=harness();assert.equal(h.run(),'ANNOUNCEMENT_DEV_REVIEW_ONLY');assert.equal(h.posts.length,1);assert.equal(JSON.parse(h.logs[0]).writes,false);});
test('missing independent report pin stops before Drive and POST',()=>{const h=harness({propsPatch:{MD_ANNOUNCEMENT_DEV_REPORT_SHA256:''}});assert.throws(h.run,/PIN_REQUIRED/);assert.equal(h.reads.length,0);assert.equal(h.posts.length,0);});
test('old date, policy, incomplete and stale reports never POST',()=>{for(const mutate of [({report:r})=>r.date='2026-12-10',({report:r})=>r.policyRevision='public-index-1',({report:r})=>r.handoff.status='PARTIAL',({report:r})=>r.baseHash='c'.repeat(64)]){const h=harness({mutate});assert.throws(h.run,/REPORT_CONTRACT/);assert.equal(h.posts.length,0);}});
test('rejects aliasing file IDs and wrong name',()=>{for(const mutate of [({report:r})=>r.handoff.files.evidence.id=candidateId,({report:r})=>r.handoff.files.candidate.name='wrong.json']){const h=harness({mutate});assert.throws(h.run,/FILE_BINDING/);assert.equal(h.posts.length,0);}});
test('rejects Drive parent, MIME and raw-byte mismatch',()=>{for(const args of [{metaPatch:{parents:['other-folder']}},{metaPatch:{mimeType:'text/plain'}},{bytesPatch:true}]){const h=harness(args);assert.throws(h.run,/DRIVE_(METADATA|HASH)/);assert.equal(h.posts.length,0);}});
test('rejects wrong candidate counts or preflight binding',()=>{for(const mutate of [({report:r})=>r.execution.candidateEventCount=2,({report:r})=>r.execution.preflight.reviewBinding.baseEpoch='12',({report:r})=>r.execution.preflight.reviewBinding.candidateHash='c'.repeat(64)]){const h=harness({mutate});assert.throws(h.run,/HANDOFF_CONTRACT/);assert.equal(h.posts.length,0);}});
test('claimed write or mismatched proposal never logs a successful review',()=>{for(const outcomePatch of [{writes:true},{receipt:'not-null'},{reviewBinding:{baseVersion:'11',baseEpoch:'11',baseHash,candidateHash:'c'.repeat(64),proposalHash:'d'.repeat(64)}}]){const h=harness({outcomePatch});assert.throws(h.run,/PREVIEW_RESPONSE|PREFLIGHT_MISMATCH/);assert.equal(h.logs.length,0);}});

function discovery({shared=false,files,extra={}}={}){
 const item={id:reportId,name:'validation-report-'+day+'-dev-v11-fixture-REVIEW-ONLY.json',mimeType:'application/json',sha256Checksum:'d'.repeat(64),parents:[folder],trashed:false,size:'100'};
 const ctx={mdCheck:(ok,msg)=>{if(!ok)throw Error(msg)},UrlFetchApp:{fetch:(url,opts)=>{
  assert.equal(opts.followRedirects,false);
  const data=url.includes('/files/'+folder+'?')?{id:folder,mimeType:'application/vnd.google-apps.folder',trashed:false,shared}:{files:files===undefined?[item]:files.map(p=>({...item,...p})),...extra};
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(data)};
 }}};
 runInNewContext(source,ctx);return ()=>ctx.mdAnnouncementSelectDaily_({getProperty:k=>k==='MD_ANNOUNCEMENT_DEV_FOLDER_ID'?folder:null},day,'fixture');
}
test('daily discovery binds one report ID and Drive SHA without changing Script Properties',()=>{const p=discovery()();assert.equal(p.getProperty('MD_ANNOUNCEMENT_DEV_REPORT_ID'),reportId);assert.equal(p.getProperty('MD_ANNOUNCEMENT_DEV_REPORT_SHA256'),'d'.repeat(64));});
test('daily discovery returns no handoff for absent or legacy names',()=>{assert.equal(discovery({files:[]})(),null);assert.equal(discovery({files:[{name:'validation-report-'+day+'-legacy-REVIEW-ONLY.json'}]})(),null);});
test('daily discovery rejects shared folder, duplicate reports and partial listings',()=>{for(const args of [{shared:true},{files:[{}, {id:'other-report'}]},{extra:{nextPageToken:'next'}},{extra:{incompleteSearch:true}}])assert.throws(discovery(args),/FOLDER_NOT_PRIVATE|AMBIGUOUS_REPORT|DISCOVERY_INCOMPLETE/);});
test('daily discovery rejects missing checksum and wrong parent',()=>{for(const files of [[{sha256Checksum:null}],[{parents:['other-folder']}],[{mimeType:'text/plain'}]])assert.throws(discovery({files}),/DISCOVERY_METADATA/);});

// Opt-in v1.0 autonomous recruitment worker. Install only after DEV acceptance.
// Uses existing mdIdentity/mdCheck; secrets belong in Script Properties, never in source.
const MD_AUTO_V10_CONTRACT='risk-v1-bound-1';
const MD_AUTO_V10_RETAINED_CONTRACT='risk-v1-bound-2';
const MD_AUTO_V10_INDEXED_CONTRACT='risk-v1-bound-3';
const MD_AUTO_V10_RETAINED_DEV_ORIGIN='https://marketlist-git-fix-autonomous-operations-stab-1210a1-milubanban.vercel.app';
const MD_AUTO_V10_ORIGINS=Object.freeze({
 'dev-preview':'https://marketlist-git-qa-market-days-v11-sender-binding-milubanban.vercel.app',
 'production':'https://marketlist-git-main-milubanban.vercel.app'
});
const MD_AUTO_V10_HANDLER='runMarketDaysAutonomousV10';
const MD_AUTO_V10_PENDING='MD_AUTO_V10_PENDING';
const MD_AUTO_V10_LIMIT=4*1024*1024;
function mdAutoHash_(v){return typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)}
function mdAutoId_(v){return typeof v==='string'&&/^[A-Za-z0-9_-]{10,200}$/.test(v)}
function mdAutoVersion_(v){return typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&(v.length<19||v<='9223372036854775807')}
function mdAutoSha_(bytes){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>(b&255).toString(16).padStart(2,'0')).join('')}
function mdAutoBytes_(s){return Utilities.newBlob(s,'application/json').getBytes()}
function mdAutoDigest_(v){
 const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
 return mdAutoSha_(mdAutoBytes_(JSON.stringify(stable(v))));
}
function mdAutoConfig_(store){
 const target=store.getProperty('MD_AUTO_V10_TARGET');
 mdCheck(store.getProperty('MD_AUTO_V10_ENABLED')==='1'&&Object.prototype.hasOwnProperty.call(MD_AUTO_V10_ORIGINS,target),'AUTO_V10_DISABLED');
 const prefix=target==='production'?'MD_AUTO_V10_PROD_':'MD_AUTO_V10_DEV_';
 const token=store.getProperty(prefix+'TOKEN'),folder=store.getProperty(prefix+'FOLDER_ID');
 mdCheck(typeof token==='string'&&token.length>=32&&!/[\r\n]/.test(token)&&mdAutoId_(folder),'AUTO_V10_CONFIG_MISSING');
 const identity=mdIdentity();
 mdCheck(identity.iss===store.getProperty('MD_GOOGLE_ISS')&&identity.aud===store.getProperty('MD_GOOGLE_AUD')&&identity.sub===store.getProperty('MD_GOOGLE_SUB'),'AUTO_V10_IDENTITY_MISMATCH');
 const dev=store.getProperty('MD_AUTO_V10_DEV_CONTRACT'),prod=store.getProperty('MD_AUTO_V10_PROD_CONTRACT');
 mdCheck(target==='dev-preview'?(!prod&&(!dev||[MD_AUTO_V10_CONTRACT,MD_AUTO_V10_RETAINED_CONTRACT,MD_AUTO_V10_INDEXED_CONTRACT].includes(dev))):(!dev&&(!prod||[MD_AUTO_V10_CONTRACT,MD_AUTO_V10_INDEXED_CONTRACT].includes(prod))),'AUTO_V10_CONTRACT_CONFIG');
 const contract=(target==='production'?prod:dev)||MD_AUTO_V10_CONTRACT;
 return {target,contract,origin:target==='dev-preview'&&[MD_AUTO_V10_RETAINED_CONTRACT,MD_AUTO_V10_INDEXED_CONTRACT].includes(contract)?MD_AUTO_V10_RETAINED_DEV_ORIGIN:MD_AUTO_V10_ORIGINS[target],token,folder,oidc:identity.token,oauth:ScriptApp.getOAuthToken()};
}
function mdAutoApi_(cfg,path,method,doc){
 const statusPath=/^\/api\/v1\/imports\/[a-f0-9]{64}\/status$/.test(path);
 const base=path==='/api/v1/imports/base',post=path==='/api/v1/imports';
 mdCheck((method==='get'&&(statusPath||base||path==='/api/v1/summary'))||(method==='post'&&post&&doc),'AUTO_V10_API_PATH');
 const headers={Accept:'application/json','Cache-Control':'no-cache','x-vercel-trusted-oidc-idp-token':cfg.oidc};
 if(path!=='/api/v1/summary')headers.Authorization='Bearer '+cfg.token;
 if(base||post)headers['X-Intake-Contract']=cfg.contract||MD_AUTO_V10_CONTRACT;
 const payload=doc==null?null:JSON.stringify(doc);
 mdCheck(payload===null||mdAutoBytes_(payload).length<=MD_AUTO_V10_LIMIT,'AUTO_V10_PAYLOAD_TOO_LARGE');
 const r=UrlFetchApp.fetch(cfg.origin+path,{method,headers,muteHttpExceptions:true,followRedirects:false,
  ...(payload===null?{}:{contentType:'application/json',payload})});
 const status=r.getResponseCode();
 if(statusPath&&status===404)return null;
 mdCheck(status===200||(post&&status===201),'AUTO_V10_API_HTTP_'+status);
 mdCheck(r.getBlob().getBytes().length<=MD_AUTO_V10_LIMIT,'AUTO_V10_API_SIZE');
 return JSON.parse(r.getContentText('UTF-8'));
}
function mdAutoDriveGet_(cfg,path,query){
 const r=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/'+path+'?'+query,{headers:{Authorization:'Bearer '+cfg.oauth},muteHttpExceptions:true,followRedirects:false});
 mdCheck(r.getResponseCode()===200,'AUTO_V10_DRIVE_HTTP_'+r.getResponseCode());
 return r;
}
function mdAutoFolder_(cfg){
 const d=JSON.parse(mdAutoDriveGet_(cfg,'files/'+cfg.folder,'fields=id,mimeType,trashed,shared').getContentText());
 mdCheck(d.id===cfg.folder&&d.mimeType==='application/vnd.google-apps.folder'&&d.trashed===false&&d.shared===false,'AUTO_V10_FOLDER_NOT_PRIVATE');
}
function mdAutoList_(cfg,condition){
 const q="'"+cfg.folder+"' in parents and trashed = false and "+condition;
 const d=JSON.parse(mdAutoDriveGet_(cfg,'files','pageSize=100&fields=nextPageToken,incompleteSearch,files(id,name,mimeType,parents,trashed,shared,size,sha256Checksum)&q='+encodeURIComponent(q)).getContentText());
 mdCheck(!d.nextPageToken&&d.incompleteSearch!==true&&Array.isArray(d.files),'AUTO_V10_DRIVE_LIST_INCOMPLETE');
 return d.files;
}
function mdAutoRead_(cfg,id,name,sha,size,max=MD_AUTO_V10_LIMIT){
 mdCheck(mdAutoId_(id)&&mdAutoHash_(sha)&&Number.isSafeInteger(size)&&size>0&&size<=max,'AUTO_V10_FILE_REF');
 const m=JSON.parse(mdAutoDriveGet_(cfg,'files/'+id,'fields=id,name,mimeType,parents,trashed,shared,size,sha256Checksum').getContentText());
 mdCheck(m.id===id&&m.name===name&&m.mimeType==='application/json'&&m.trashed===false&&m.shared===false&&
  Array.isArray(m.parents)&&m.parents.length===1&&m.parents[0]===cfg.folder&&Number(m.size)===size&&m.sha256Checksum===sha,'AUTO_V10_FILE_METADATA');
 const r=mdAutoDriveGet_(cfg,'files/'+id,'alt=media'),bytes=r.getBlob().getBytes();
 mdCheck(bytes.length===size&&mdAutoSha_(bytes)===sha,'AUTO_V10_FILE_HASH');
 return JSON.parse(r.getContentText('UTF-8'));
}
function mdAutoReadBase_(cfg){
 const d=mdAutoApi_(cfg,'/api/v1/imports/base','get');
 mdCheck(d?.contract===(cfg.contract||MD_AUTO_V10_CONTRACT)&&d.target===cfg.target&&['commission','active'].includes(d.autonomyMode)&&mdAutoVersion_(d.baseVersion)&&mdAutoVersion_(d.baseEpoch)&&
  mdAutoHash_(d.baseHash)&&d.snapshot?.schemaVersion==='1.0.0'&&mdAutoDigest_(d.snapshot)===d.baseHash,'AUTO_V10_BASE_BINDING');
 const s=mdAutoApi_(cfg,'/api/v1/summary','get');
 mdCheck(s?.schemaVersion==='1.0.0'&&s.versionHash===d.baseHash,'AUTO_V10_SITE_BASE_MISMATCH');
 return d;
}
function mdAutoSaveBase_(cfg,base){
 // Append-only checkpoint, no replacement of existing approved bases or research.
 const prefix=cfg.contract===MD_AUTO_V10_INDEXED_CONTRACT?'market-days-approved-base-'+cfg.target+'-bound-3-':'market-days-approved-base-'+cfg.target+'-';
 const name=prefix+base.baseVersion+'-'+base.baseEpoch+'-'+base.baseHash+'.json';
 const {autonomyMode,...checkpoint}=base;
 const raw=JSON.stringify(checkpoint),bytes=mdAutoBytes_(raw),sha=mdAutoSha_(bytes);
 mdCheck(bytes.length>0&&bytes.length<=MD_AUTO_V10_LIMIT,'AUTO_V10_BASE_SIZE');
 const matches=mdAutoList_(cfg,"name = '"+name+"'");
 mdCheck(matches.length<=1,'AUTO_V10_BASE_DUPLICATE');
 let id;
 if(matches.length){
  const m=matches[0],saved=mdAutoRead_(cfg,m.id,name,m.sha256Checksum,Number(m.size));
  mdCheck(mdAutoDigest_(saved)===mdAutoDigest_(checkpoint),'AUTO_V10_BASE_CHECKPOINT_CONFLICT');
  return m.id;
 }
 const boundary='md_'+Utilities.getUuid().replace(/-/g,'');
 const payload='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name,mimeType:'application/json',parents:[cfg.folder]})+
  '\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+raw+'\r\n--'+boundary+'--\r\n';
 const r=UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'post',
  headers:{Authorization:'Bearer '+cfg.oauth},contentType:'multipart/related; boundary='+boundary,payload,
  muteHttpExceptions:true,followRedirects:false});
 mdCheck([200,201].includes(r.getResponseCode()),'AUTO_V10_BASE_SAVE_HTTP_'+r.getResponseCode());
 id=JSON.parse(r.getContentText()).id;
 const saved=mdAutoRead_(cfg,id,name,sha,bytes.length);
 mdCheck(mdAutoDigest_(saved)===mdAutoDigest_(checkpoint),'AUTO_V10_BASE_SAVE_UNCONFIRMED');
 return id;
}
function mdAutoDiscover_(cfg,day){
 mdCheck(/^\d{4}-\d{2}-\d{2}$/.test(day),'AUTO_V10_DAY');
 const prefix='validation-report-'+day+'-auto-v10-';
 const matches=mdAutoList_(cfg,"name contains '"+prefix+"'").filter(f=>f.name?.startsWith(prefix)&&f.name.endsWith('-REVIEW-ONLY.json'));
 if(!matches.length)return null;
 mdCheck(matches.length===1,'AUTO_V10_AMBIGUOUS_HANDOFF');
 const f=matches[0],r=mdAutoRead_(cfg,f.id,f.name,f.sha256Checksum,Number(f.size),128*1024);
 mdCheck(r?.date===day&&typeof r.runId==='string'&&/^auto-v10-[A-Za-z0-9_-]{1,55}$/.test(r.runId)&&
  f.name==='validation-report-'+day+'-'+r.runId+'-REVIEW-ONLY.json'&&r.mode==='RESEARCH_ONLY'&&
  r.policyRevision===(cfg.contract||MD_AUTO_V10_CONTRACT)&&r.target===cfg.target&&r.execution?.status==='NOT_SENT','AUTO_V10_REPORT_CONTRACT');
 if(['BLOCKED','UNCONFIRMED'].includes(r.handoff?.status))return {status:'blocked'};
 const binding={baseVersion:r.baseVersion,baseEpoch:r.baseEpoch,baseHash:r.baseHash};
 mdCheck(mdAutoVersion_(binding.baseVersion)&&mdAutoVersion_(binding.baseEpoch)&&mdAutoHash_(binding.baseHash),'AUTO_V10_REPORT_BASE');
 if(r.handoff?.status==='NO_CHANGE')return {status:'no_change',binding};
 mdCheck(r.handoff?.status==='COMPLETE','AUTO_V10_HANDOFF_NOT_COMPLETE');
 const c=r.handoff.files?.candidate,e=r.handoff.files?.evidence,suffix=day+'-'+r.runId+'-REVIEW-ONLY.json';
 mdCheck(c?.name==='market-days-candidate-'+suffix&&e?.name==='source-evidence-'+suffix&&new Set([f.id,c.id,e.id]).size===3,'AUTO_V10_HANDOFF_FILE_BINDING');
 const candidate=mdAutoRead_(cfg,c.id,c.name,c.sha256,c.sizeBytes),evidence=mdAutoRead_(cfg,e.id,e.name,e.sha256,e.sizeBytes);
 mdCheck(candidate?.schemaVersion==='1.0.0'&&candidate.asOfDate===day&&Array.isArray(candidate.events)&&candidate.events.length>0&&
  evidence?.schema==='market-days-source-proof-v1'&&evidence.date===day&&evidence.runId===r.runId&&
  evidence.baseHash===binding.baseHash&&evidence.candidateHash===mdAutoDigest_(candidate)&&Array.isArray(evidence.observations),'AUTO_V10_CANDIDATE_BINDING');
 return {status:'complete',envelope:{contract:cfg.contract||MD_AUTO_V10_CONTRACT,binding,candidate,evidence}};
}
function mdAutoMark_(target,doc,contract=MD_AUTO_V10_CONTRACT){
 const mark={target,...doc.binding,candidateHash:mdAutoDigest_(doc.candidate),evidenceHash:mdAutoDigest_(doc.evidence)};
 const id=mdAutoDigest_([contract,target,mark.baseVersion,mark.baseEpoch,mark.baseHash,mark.candidateHash]);
 return {mark,id,...(contract!==MD_AUTO_V10_CONTRACT?{contract}:{})};
}
function mdAutoMatchesReceipt_(r,p,contract=MD_AUTO_V10_CONTRACT){
 return r?.id===p.id&&r.mode==='automatic'&&r.summary?.autonomousContract===contract&&
  mdAutoDigest_(r.summary.binding)===mdAutoDigest_(p.mark)&&mdAutoHash_(r.summary.proposalHash);
}
function mdAutoSameBase_(mark,b){return ['baseVersion','baseEpoch','baseHash'].every(k=>mark[k]===b[k])}
function mdAutoRun_(deps,day,target){
 const {store,refresh,discover,status,post,contract=MD_AUTO_V10_CONTRACT}=deps;
 const output=(stage,extra={})=>{console.info(JSON.stringify({stage,...extra}));return stage};
 const pendingText=store.getProperty(MD_AUTO_V10_PENDING),pending=pendingText?JSON.parse(pendingText):null;
 const clear=()=>store.deleteProperty(MD_AUTO_V10_PENDING);
 const finish=(r,p)=>{
  mdCheck(mdAutoMatchesReceipt_(r,p,contract),'AUTO_V10_RECEIPT_BINDING');
  if(r.state==='published'){
   const latest=refresh(); // authenticated current full base, verified site summary and saved Drive checkpoint
   mdCheck(latest.baseEpoch.length>p.mark.baseEpoch.length||
    (latest.baseEpoch.length===p.mark.baseEpoch.length&&latest.baseEpoch>p.mark.baseEpoch),'AUTO_V10_PUBLICATION_NOT_VISIBLE');
   clear();
   return output(latest.baseHash===r.summary.proposalHash?'AUTO_V10_PUBLISHED_VERIFIED':'AUTO_V10_PUBLISHED_CURRENT_ADVANCED',
    {receipt:p.id,baseVersion:latest.baseVersion,baseEpoch:latest.baseEpoch});
  }
  if(['stale','expired','rejected'].includes(r.state)){refresh();clear();return output('AUTO_V10_TERMINAL_NOT_PUBLISHED',{state:r.state,receipt:p.id})}
  mdCheck(r.state==='pending_review','AUTO_V10_RECEIPT_STATE');
  return null;
 };
 if(pending){
  mdCheck((pending.contract||MD_AUTO_V10_CONTRACT)===contract&&pending.mark?.target===target&&mdAutoHash_(pending.id)&&/^\d{4}-\d{2}-\d{2}$/.test(pending.day),'AUTO_V10_PENDING_BINDING');
  const prior=status(pending.id);
  if(prior){const done=finish(prior,pending);if(done)return done}
  if(pending.day!==day)return output('AUTO_V10_PRIOR_OUTCOME_REQUIRES_REVIEW',{receipt:pending.id});
 }
 const base=refresh();
 if(base.autonomyMode!=='active')return output('AUTO_V10_COMMISSION_READY');
 const h=discover(day);
 if(!h||h.status==='blocked'||h.status==='no_change'){
  if(pending)return output('AUTO_V10_PENDING_HANDOFF_UNAVAILABLE',{receipt:pending.id});
  if(h?.status==='no_change')mdCheck(mdAutoSameBase_(h.binding,base),'AUTO_V10_STALE_REPORT');
  return output(h?.status==='no_change'?'AUTO_V10_RESEARCH_NO_CHANGE':h?.status==='blocked'?'AUTO_V10_RESEARCH_BLOCKED':'AUTO_V10_NO_HANDOFF');
 }
 const doc=h.envelope;
 mdCheck(doc.contract===contract,'AUTO_V10_HANDOFF_CONTRACT');
 const p={...mdAutoMark_(target,doc,contract),day};
 if(pending)mdCheck(mdAutoDigest_(pending)===mdAutoDigest_(p),'AUTO_V10_PENDING_HANDOFF_CHANGED');
 const existing=status(p.id);
 if(existing){const done=finish(existing,p);if(done)return done}
 mdCheck(mdAutoSameBase_(p.mark,base),'AUTO_V10_STALE_REPORT');
 // Durable local checkpoint BEFORE request. On any exception leave it intact.
 store.setProperty(MD_AUTO_V10_PENDING,JSON.stringify(p));
 const out=post(doc);
 if(out?.id===null){
  mdCheck(!existing&&out.mode==='automatic'&&out.published===false&&out.writes===false&&
   ['no_change','blocked'].includes(out.state)&&out.summary?.autonomousContract===contract&&
   mdAutoDigest_(out.summary.binding)===mdAutoDigest_(p.mark),'AUTO_V10_NO_RECEIPT_RESPONSE');
  clear();return output(out.state==='no_change'?'AUTO_V10_NO_CHANGE':'AUTO_V10_RISK_BLOCKED');
 }
 mdCheck(mdAutoMatchesReceipt_(out,p,contract),'AUTO_V10_POST_BINDING');
 const verified=status(p.id);
 if(!verified)return output('AUTO_V10_OUTCOME_UNCONFIRMED',{receipt:p.id});
 const done=finish(verified,p);
 return done||output('AUTO_V10_PENDING_STATUS',{receipt:p.id});
}
function mdAutoWithLock_(fn){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return 'AUTO_V10_BUSY';
 try{return fn()}finally{lock.releaseLock()}
}
function mdAutoDeps_(store,cfg){
 const refresh=()=>{const base=mdAutoReadBase_(cfg);mdAutoSaveBase_(cfg,base);return base};
 return {store,refresh,contract:cfg.contract||MD_AUTO_V10_CONTRACT,discover:day=>mdAutoDiscover_(cfg,day),
  status:id=>mdAutoApi_(cfg,'/api/v1/imports/'+id+'/status','get'),
  post:doc=>mdAutoApi_(cfg,'/api/v1/imports','post',doc)};
}
// Private, bounded daily heartbeat. Never serialize configuration, raw responses,
// stack traces, source URLs or tokens. The publication path is unchanged.
function mdAutoHealthError_(e){
 const value=String(e?.message||'');
 return /^AUTO_V10_[A-Z0-9_]{1,100}$/.test(value)?value:'AUTO_V10_UNCLASSIFIED_ERROR';
}
function mdAutoHealthDoc_(target,day,started,finished,base,stage,error){
 const validTarget=Object.prototype.hasOwnProperty.call(MD_AUTO_V10_ORIGINS,target);
 mdCheck(validTarget&&/^\d{4}-\d{2}-\d{2}$/.test(day),'AUTO_V10_HEALTH_TARGET');
 return {schema:'market-days-worker-health-v1',target,date:day,startedAt:started,finishedAt:finished,
  mode:['commission','active'].includes(base?.autonomyMode)?base.autonomyMode:null,
  baseVersion:mdAutoVersion_(base?.baseVersion)?base.baseVersion:null,
  baseEpoch:mdAutoVersion_(base?.baseEpoch)?base.baseEpoch:null,
  baseHash:mdAutoHash_(base?.baseHash)?base.baseHash:null,
  stage:typeof stage==='string'&&/^AUTO_V10_[A-Z0-9_]{1,100}$/.test(stage)?stage:'AUTO_V10_UNCLASSIFIED_STAGE',
  error:error?mdAutoHealthError_(error):null};
}
function mdAutoSaveHealth_(cfg,doc){
 // Only this worker-owned daily health file may be replaced. All candidate,
 // report, evidence and approved base files remain append-only.
 const name='worker-health-'+cfg.target+'-'+doc.date+'.json';
 const raw=JSON.stringify(doc),bytes=mdAutoBytes_(raw),sha=mdAutoSha_(bytes);
 mdCheck(doc.schema==='market-days-worker-health-v1'&&doc.target===cfg.target&&bytes.length<=8192,'AUTO_V10_HEALTH_CONTRACT');
 const matches=mdAutoList_(cfg,"name = '"+name+"'");
 mdCheck(matches.length<=1,'AUTO_V10_HEALTH_DUPLICATE');
 let id;
 if(matches.length){
  const m=matches[0];
  const prior=mdAutoRead_(cfg,m.id,name,m.sha256Checksum,Number(m.size),8192);
  mdCheck(prior?.schema===doc.schema&&prior.target===doc.target&&prior.date===doc.date,'AUTO_V10_HEALTH_FILE_CONFLICT');
  // Do not replace a newer result if a clock discrepancy is detected.
  mdCheck(typeof prior.finishedAt==='string'&&prior.finishedAt<=doc.finishedAt,'AUTO_V10_HEALTH_CLOCK');
  const r=UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files/'+m.id+'?uploadType=media&fields=id',{
   method:'patch',headers:{Authorization:'Bearer '+cfg.oauth},contentType:'application/json; charset=UTF-8',
   payload:raw,muteHttpExceptions:true,followRedirects:false});
  mdCheck(r.getResponseCode()===200,'AUTO_V10_HEALTH_UPDATE_HTTP_'+r.getResponseCode());
  id=JSON.parse(r.getContentText()).id;
  mdCheck(id===m.id,'AUTO_V10_HEALTH_ID');
 }else{
  const boundary='md_health_'+Utilities.getUuid().replace(/-/g,'');
  const payload='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name,mimeType:'application/json',parents:[cfg.folder]})+
   '\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+raw+'\r\n--'+boundary+'--\r\n';
  const r=UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'post',
   headers:{Authorization:'Bearer '+cfg.oauth},contentType:'multipart/related; boundary='+boundary,payload,
   muteHttpExceptions:true,followRedirects:false});
  mdCheck([200,201].includes(r.getResponseCode()),'AUTO_V10_HEALTH_CREATE_HTTP_'+r.getResponseCode());
  id=JSON.parse(r.getContentText()).id;
 }
 mdAutoRead_(cfg,id,name,sha,bytes.length,8192);
 return id;
}
function mdAutoRunObserved_(deps,day,target,save,clock=()=>new Date().toISOString()){
 const started=clock();let base=null,stage='AUTO_V10_RUN_FAILED',failure=null;
 try{
  stage=mdAutoRun_({...deps,refresh:()=>{base=deps.refresh();return base}},day,target);
  return stage;
 }catch(e){failure=e;throw e}
 finally{
  // Best-effort telemetry must not replace the original error, change a receipt,
  // or cause the sender to retry a completed publication.
  try{save(mdAutoHealthDoc_(target,day,started,clock(),base,stage,failure))}
  catch(e){console.warn(JSON.stringify({stage:'AUTO_V10_HEALTH_WRITE_FAILED',error:mdAutoHealthError_(e)}))}
 }
}
function runMarketDaysAutonomousV10(){
 return mdAutoWithLock_(()=>{
  const store=PropertiesService.getScriptProperties(),cfg=mdAutoConfig_(store);
  mdAutoFolder_(cfg);
  return mdAutoRunObserved_(mdAutoDeps_(store,cfg),Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd'),cfg.target,doc=>mdAutoSaveHealth_(cfg,doc));
 });
}
function installMarketDaysAutonomousV10(){
 return mdAutoWithLock_(()=>{
  const store=PropertiesService.getScriptProperties(),cfg=mdAutoConfig_(store);
  mdAutoFolder_(cfg);
  mdAutoDeps_(store,cfg).refresh(); // Verify endpoint and Drive readback before registration.
  const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===MD_AUTO_V10_HANDLER);
  mdCheck(triggers.length<=1,'AUTO_V10_DUPLICATE_TRIGGER');
  if(!triggers.length)ScriptApp.newTrigger(MD_AUTO_V10_HANDLER).timeBased().everyMinutes(30).create();
  console.info('AUTO_V10_TRIGGER_INSTALLED');
  return 'AUTO_V10_TRIGGER_INSTALLED';
 });
}

 // Explicit read-only commissioning entry: never sends or clears pending receipts.
function verifyMarketDaysProdCommission(){
 return mdAutoWithLock_(()=>{
  const store=PropertiesService.getScriptProperties(),cfg=mdAutoConfig_(store);
  mdCheck(cfg.target==='production'&&cfg.contract===MD_AUTO_V10_INDEXED_CONTRACT,'AUTO_V10_CONTRACT_CONFIG');
  mdCheck(!store.getProperty(MD_AUTO_V10_PENDING),'AUTO_V10_PRIOR_OUTCOME_REQUIRES_REVIEW');
  mdAutoFolder_(cfg);
  const clock=()=>new Date().toISOString(),started=clock(),day=Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd');
  let base=null,stage='AUTO_V10_RUN_FAILED',failure=null;
  try{
   base=mdAutoReadBase_(cfg);
   mdCheck(base.autonomyMode==='commission','AUTO_V10_EXPECT_COMMISSION');
   mdAutoSaveBase_(cfg,base);
   stage='AUTO_V10_COMMISSION_READY';console.info(stage);return stage;
  }catch(e){failure=e;throw e}
  finally{try{mdAutoSaveHealth_(cfg,mdAutoHealthDoc_(cfg.target,day,started,clock(),base,stage,failure))}
  catch(e){console.warn(JSON.stringify({stage:'AUTO_V10_HEALTH_WRITE_FAILED',error:mdAutoHealthError_(e)}))}}
 });
}

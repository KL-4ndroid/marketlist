import {checkDatabaseBinding} from './database-binding.mjs';
import {timingSafeEqual} from 'node:crypto';
import {autonomousContract,readAutonomousBase,runAutonomousIntake,INDEXED_AUTONOMOUS_CONTRACT} from './autonomous-intake.mjs';
import {isAnnouncementDelivery,previewAnnouncementDelivery} from './announcement-delivery.mjs';
import {prepareImport,validateCandidate,validateIndexedCandidate,digest} from '../intake/engine.mjs';
import {autoGate} from '../intake/publication.mjs';
import {prepareRiskImport,prepareIndexedRiskImport,riskGate,RISK_POLICY} from '../intake/risk-policy.mjs';
import {todayTW,publicSnapshot} from '../../public/data.js';
import {retentionPreview} from './retention.mjs';
import {compareVersions} from '../intake/history.mjs';
const DIRECT_REVIEW='direct-review-v1';
const MAX=4*1024*1024,hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const validVersion=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const equalToken=(req,token)=>{if(typeof token!=='string'||token.length<32)return false;const a=Buffer.from(req.headers.authorization||''),b=Buffer.from('Bearer '+token);return a.length===b.length&&timingSafeEqual(a,b)};
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))}
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))fail(415,'需要 application/json');
 if(Number(req.headers['content-length'])>MAX)fail(413,'JSON 超過 4 MiB');
 // Vercel may already have parsed req.body.
 if(req.body!==undefined){let raw=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body);if(Buffer.byteLength(raw)>MAX)fail(413,'JSON 超過 4 MiB');try{return JSON.parse(raw.replace(/^\uFEFF/,''))}catch{fail(400,'JSON 格式錯誤')}}
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>MAX)fail(413,'JSON 超過 4 MiB');chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''))}catch{fail(400,'JSON 格式錯誤')}
}
export function createRemoteRpc({environment,url,secretKey,fetcher=fetch}){
 if(!checkDatabaseBinding({VERCEL_ENV:environment,SUPABASE_URL:url,SUPABASE_SECRET_KEY:secretKey}).ok)throw Error('database binding invalid');
 let u;try{u=new URL(url)}catch{throw Error('database configuration invalid')}
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||typeof secretKey!=='string'||!secretKey.startsWith('sb_secret_'))throw Error('database configuration invalid');
 return async(name,args={})=>{
  if(!['market_read_bundle','market_receive','market_receipt','market_receipt_list','market_decide','market_cleanup_receipts','market_admin_status','market_admin_version','market_admin_rollback','market_admin_pause','market_bootstrap','market_ads_read','market_ads_save'].includes(name))throw Error('unsupported database operation');
  const r=await fetcher(u.origin+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:secretKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store'});
  if(!r.ok)fail(503,'資料庫操作未確認成功，請查詢接收紀錄後重試');
  const data=await r.json();
  if(data?.error)fail(({stale_base:409,decision_conflict:409,not_found:404,unresolved_candidate:422,auto_paused:409})[data.error]||503,data.error);
  return data;
 };
}
export function createRemoteIntakeHandler({env=process.env,fetcher=fetch,rpc:injected,now=()=>new Date()}={}){
 return async(req,res)=>{
  try{
   if(typeof req.url!=='string'||req.url.length>4096)return send(res,414,{error:'request_uri_too_long'});
   const url=new URL(req.url,'https://market.invalid');
   let path=url.pathname;
   if(path==='/api/market-intake'||path==='/api/market-intake.js')path='/api/v1'+(url.searchParams.get('_marketRoute')||'');
   const previewHeader=req.headers['x-intake-preview'];
   // Manual review mode: existing administrator upload only, with exact target binding.
   const directReview=env.MARKET_AUTONOMOUS_V10==='review';
   if(directReview&&(env.INTAKE_AUTO_PUBLISH!=='false'||env.INTAKE_AUTO_POLICY!==RISK_POLICY||
    autonomousContract(env)!==INDEXED_AUTONOMOUS_CONTRACT))return send(res,503,{error:'direct_review_configuration_invalid'});
   const commissionRead=env.MARKET_AUTONOMOUS_V10==='commission'&&env.INTAKE_AUTO_PUBLISH==='false'&&
    path==='/api/v1/imports/base'&&req.method==='GET'&&typeof req.headers['x-intake-contract']==='string'&&req.headers['x-intake-contract']===autonomousContract(env)&&previewHeader===undefined;
   if(env.MARKET_DATA_BACKEND!=='supabase'||(env.MARKET_REMOTE_INTAKE!=='true'&&!commissionRead))return send(res,503,{error:'remote_intake_disabled'});
   if(!checkDatabaseBinding(env).ok)return send(res,503,{error:'remote_intake_configuration_invalid'});
   const receiver=env.INTAKE_TOKEN,adminKey=env.INTAKE_ADMIN_TOKEN;
   if(typeof adminKey!=='string'||adminKey.length<32||receiver===adminKey||(!directReview&&(typeof receiver!=='string'||receiver.length<32)))return send(res,503,{error:'remote_intake_configuration_invalid'});
   const admin=equalToken(req,adminKey),received=equalToken(req,receiver);
   if(!admin&&!received)return send(res,401,{error:'unauthorized'});
   if(directReview&&!admin)return send(res,403,{error:'admin_required'});

   if(previewHeader!==undefined&&(path!=='/api/v1/imports'||req.method!=='POST'))return send(res,405,{error:'announcement_preview_requires_import_post'});
   const rpc=injected||createRemoteRpc({environment:env.VERCEL_ENV,url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher});
   const autonomousHeader=req.headers['x-intake-contract'];
   if(directReview&&(autonomousHeader!==undefined||path==='/api/v1/imports/base'||previewHeader!==undefined))
    return send(res,422,{error:'direct_review_requires_plain_candidate'});
   if(autonomousHeader!==undefined||path==='/api/v1/imports/base'){
    if(!received||admin)fail(403,'autonomous_receiver_required');
    if(typeof autonomousHeader!=='string'||autonomousHeader!==autonomousContract(env)||previewHeader!==undefined)fail(422,'autonomous_contract_required');
    if(path==='/api/v1/imports/base'&&req.method==='GET')return send(res,200,await readAutonomousBase({env,rpc}));
    if(path==='/api/v1/imports'&&req.method==='POST'){
     const result=await runAutonomousIntake({envelope:await body(req),env,rpc,now:now()});
     return send(res,result.status,result.body);
    }
    fail(405,'autonomous_path_refused');
   }
   if(env.MARKET_AUTONOMOUS_V10==='1'&&received&&!admin&&previewHeader===undefined&&path==='/api/v1/imports'&&req.method==='POST')
    fail(422,'autonomous_contract_required');
   if(path==='/api/v1/imports'&&req.method==='POST'){
    const mode=admin?'manual':'automatic',candidate=await body(req);
    if(isAnnouncementDelivery(candidate,previewHeader)){
     const preview=await previewAnnouncementDelivery({candidate,previewHeader,env,rpc,now:now()});
     return send(res,200,preview);
    }
    const risk=directReview||mode==='automatic'&&env.INTAKE_AUTO_POLICY===RISK_POLICY;
    try{(directReview?validateIndexedCandidate:validateCandidate)(candidate);if(candidate.asOfDate>todayTW(now()))throw Error('不可接收未來日期快照');if(directReview&&candidate.asOfDate!==todayTW(now()))throw Error('手動上傳須使用當日資料日期')}catch(e){fail(422,e.message)}
    let result;const bundle=await rpc('market_read_bundle');
    if(!bundle?.current||!bundle.versionId||!bundle.epoch)fail(409,'請先初始化已審核基準快照');
    if(directReview&&(candidate.asOfDate<bundle.current.asOfDate||digest(candidate.labels)!==digest(bundle.current.labels)))fail(422,'手動上傳不得回退資料日期或變更標籤');
    try{result=directReview?prepareIndexedRiskImport(bundle.current,candidate):risk?prepareRiskImport(bundle.current,candidate):prepareImport(bundle.current,candidate)}catch(e){fail(422,e.message)}
    if(directReview)result.report={...result.report,directReviewContract:DIRECT_REVIEW};
    const id=digest([bundle.versionId,bundle.epoch,result.candidateHash,...(risk?[RISK_POLICY]:[]),...(directReview?[DIRECT_REVIEW]:[])]);
    const retention=retentionPreview(result.proposed,now());
    const gate=risk?riskGate(bundle.current,{...result,candidate},now()):autoGate(bundle.current,{...result,candidate},now());
    const noChange=!directReview&&risk&&gate.reasons.length===1&&gate.reasons[0]==='no_safe_change'&&!gate.quarantined.length&&candidate.events.every(e=>e.application.checkedOn===candidate.asOfDate);
    const summary={counts:result.report.counts,held:result.report.held,quarantined:result.report.quarantined||[],policy:risk?RISK_POLICY:'conservative',outcome:noChange?'no_change':null,autoGate:gate,appliedCount:result.report.applied.length,activeEvents:retention.activeEvents,activeSessions:retention.activeSessions,retiredMarkets:retention.retiredMarkets.length,retiredSessions:retention.retiredSessions.length};
    const receipt=await rpc('market_receive',{rid:id,chash:result.candidateHash,phash:result.proposedHash,bver:bundle.versionId,bepoch:bundle.epoch,mode_name:mode,candidate_doc:candidate,proposal_doc:result.proposed,review_doc:result.report,summary_doc:summary});
    if(directReview)return send(res,receipt.duplicate?200:201,{...receipt,autoGate:gate,reviewOnly:true});
    if(noChange&&receipt.state==='pending_review'&&receipt.mode==='automatic'&&mode==='automatic'&&env.INTAKE_AUTO_PUBLISH==='true'){
     try{const decision=await rpc('market_decide',{rid:id,decision:'reject',actor_name:'automatic',reason_text:'無實際資料異動，正常結束收件',verified_hash:null});return send(res,receipt.duplicate?200:201,{...decision,duplicate:receipt.duplicate,summary:receipt.summary,autoGate:gate})}
     catch{return send(res,receipt.duplicate?200:201,{...receipt,autoGate:gate,publicationUnconfirmed:true})}
    }
    if((!receipt.duplicate||risk)&&receipt.state==='pending_review'&&receipt.mode==='automatic'&&mode==='automatic'&&env.INTAKE_AUTO_PUBLISH==='true'&&gate.eligible){
     try{const decision=await rpc('market_decide',{rid:id,decision:'publish',actor_name:'automatic',reason_text:risk?'符合風險分級自動發布門檻':'符合保守重新查核門檻',verified_hash:result.proposedHash});return send(res,receipt.duplicate?200:201,{...decision,duplicate:receipt.duplicate,summary:receipt.summary,autoGate:gate})}
     catch{return send(res,receipt.duplicate?200:201,{...receipt,autoGate:gate,publicationUnconfirmed:true})}
    }
    return send(res,receipt.duplicate?200:201,{...receipt,autoGate:gate});
   }
   // A sender can query only a known automatic receipt by opaque id; never candidate, proposal or admin history.
   const senderStatus=path.match(/^\/api\/v1\/imports\/([a-f0-9]{64})\/status$/);
   if(senderStatus&&req.method==='GET'){
    const r=await rpc('market_receipt',{rid:senderStatus[1],include_payload:false});
    if(!r||(!admin&&r.mode!=='automatic'))fail(404,'找不到收件');
    return send(res,200,{id:r.id,state:r.state,mode:r.mode,receivedAt:r.receivedAt,decidedAt:r.decidedAt,purgedAt:r.purgedAt,summary:r.summary});
   }
   if(!admin)return send(res,403,{error:'admin_required'});
   if(path==='/api/v1/admin/status'&&req.method==='GET'){
    const status=await rpc('market_admin_status'),autoEnabled=env.INTAKE_AUTO_PUBLISH==='true',autoPolicy=env.INTAKE_AUTO_POLICY===RISK_POLICY?RISK_POLICY:'conservative',bootstrapEnabled=env.INTAKE_BOOTSTRAP_ENABLED==='true';
    if(status===null)return send(res,200,{initialized:false,bootstrapEnabled,autoEnabled,autoPolicy,version:null,epoch:null,asOfDate:null,publishedAt:null,autoPaused:false,controlRevision:'0',counts:{pending:0,stale:0,published:0,rejected:0,expired:0},history:[],versions:[],controlHistory:[],retention:{activeEvents:0,activeSessions:0,retiredMarkets:[],retiredSessions:[]}});
    if(!status?.snapshot)fail(503,'無法確認初始化狀態');
    const {snapshot,...meta}=status;return send(res,200,{...meta,initialized:true,bootstrapEnabled:false,asOfDate:snapshot.asOfDate,retention:retentionPreview(snapshot,now()),autoEnabled,autoPolicy});
   }
   if(path==='/api/v1/admin/bootstrap'&&req.method==='POST'){
    if(env.INTAKE_BOOTSTRAP_ENABLED!=='true')fail(403,'首次初始化功能尚未啟用');
    const input=await body(req),candidate=input?.candidate,at=now();
    let active;try{validateCandidate(candidate);if(candidate.asOfDate>todayTW(at))throw Error('不可初始化未來日期快照');active=publicSnapshot(candidate,at);if(!active.events.length)throw Error('沒有有效市集')}catch(e){fail(422,e.message)}
    const confirmation=digest(candidate),existing=await rpc('market_read_bundle');
    if(existing){
     if(!existing.current||digest(existing.current)!==confirmation)fail(409,'已存在正式版本，請使用一般接收流程');
     return send(res,200,{alreadyInitialized:true,version:existing.versionId,applied:false});
    }
    const preview={asOfDate:candidate.asOfDate,eventCount:candidate.events.length,activeEvents:active.events.length,activeSessions:active.coverage.sessionDateCount,confirmation,applied:false};
    if(input.confirmation===undefined)return send(res,200,preview);
    const reason=typeof input.reason==='string'?input.reason.trim():'';
    if(input.confirmation!==confirmation||!reason||reason.length>500)fail(400,'需確認候選雜湊與 1–500 字理由');
    const applied=await rpc('market_bootstrap',{candidate_doc:candidate,candidate_hash:confirmation,reason_text:reason});
    if(!applied?.version||(!applied.applied&&!applied.alreadyInitialized))fail(503,'初始化結果未確認');
    return send(res,applied.alreadyInitialized?200:201,{...preview,...applied});
   }
   if(path==='/api/v1/admin/versions/compare'&&req.method==='GET'){
    const from=url.searchParams.get('from'),to=url.searchParams.get('to');
    if(!validVersion(from)||!validVersion(to))fail(400,'無效版本');
    const [a,b]=await Promise.all([rpc('market_admin_version',{version_id:from}),rpc('market_admin_version',{version_id:to})]);if(!a||!b)fail(404,'找不到已發布版本');
    return send(res,200,compareVersions(a,b));
   }
   const version=path.match(/^\/api\/v1\/admin\/versions\/([1-9][0-9]{0,18})$/);
   if(version&&req.method==='GET'){
    if(!validVersion(version[1]))fail(400,'無效版本');
    const d=await rpc('market_admin_version',{version_id:version[1]});if(!d)fail(404,'找不到已發布版本');return send(res,200,d);
   }
   if(['/api/v1/admin/rollback','/api/v1/admin/pause'].includes(path)&&req.method==='POST'){
    const d=await body(req),reason=typeof d?.reason==='string'?d.reason.trim():'';
    if(!reason||reason.length>500||!validVersion(d.expectedEpoch))fail(400,'需要有效版本及 1–500 字理由');
    if(path.endsWith('/rollback')){
     if(!validVersion(d.targetVersion)||!validVersion(d.expectedVersion))fail(400,'無效版本');
     return send(res,200,await rpc('market_admin_rollback',{target_version:d.targetVersion,expected_version:d.expectedVersion,expected_epoch:d.expectedEpoch,reason_text:reason}));
    }
    if(typeof d.paused!=='boolean'||!(d.expectedControl==='0'||validVersion(d.expectedControl)))fail(400,'無效控制版本');
    if(!d.paused&&env.INTAKE_AUTO_PUBLISH!=='true')fail(409,'環境設定尚未啟用自動發布');
    return send(res,200,await rpc('market_admin_pause',{paused_value:d.paused,expected_epoch:d.expectedEpoch,expected_control:d.expectedControl,reason_text:reason}));
   }
   if(path==='/api/v1/imports'&&req.method==='GET')return send(res,200,{items:await rpc('market_receipt_list')});
   const m=path.match(/^\/api\/v1\/imports\/([a-f0-9]{64})(?:\/(preview|review|publish|reject))?$/);
   if(m){
    const [,id,action]=m;
    if(req.method==='GET'&&(!action||action==='preview'||action==='review')){
     const r=await rpc('market_receipt',{rid:id,include_payload:action==='preview'||action==='review'});
     if(!r)fail(404,'找不到收件');if((action==='preview'||action==='review')&&!r.proposal)fail(410,'預覽已依保存期限清理');
     if(action==='review'){const base=await rpc('market_admin_version',{version_id:r.baseVersion});if(!base)fail(409,'原基準已不可用');return send(res,200,{id:r.id,state:r.state,report:r.report,diff:compareVersions(base,r.proposal)});}
     return send(res,200,action==='preview'?r.proposal:r);
    }
    if(req.method==='POST'&&['publish','reject'].includes(action)){
     const input=await body(req),reason=typeof input?.reason==='string'?input.reason.trim():'';
     if(!reason||reason.length>500)fail(400,'需要 1–500 字審核理由');
     const r=await rpc('market_receipt',{rid:id,include_payload:true});if(!r)fail(404,'找不到收件');
     if(r.state===(action==='publish'?'published':'rejected'))return send(res,200,await rpc('market_receipt',{rid:id,include_payload:false}));
     if(r.state!=='pending_review'&&!(action==='reject'&&r.state==='stale'))fail(409,'收件狀態已變更');
     let verified=null;
     if(action==='publish'){
      const b=await rpc('market_read_bundle');if(b?.versionId!==r.baseVersion||b?.epoch!==r.baseEpoch)fail(409,'基準已變更，請重新接收');
      let p;try{p=r.report?.directReviewContract===DIRECT_REVIEW?prepareIndexedRiskImport(b.current,r.candidate):r.report?.riskPolicy===RISK_POLICY?prepareRiskImport(b.current,r.candidate):prepareImport(b.current,r.candidate)}catch{fail(422,'候選資料驗證失敗')}
      if(p.report.held.length||!p.report.applied.length||p.candidateHash!==r.candidateHash||p.proposedHash!==r.proposalHash||digest(r.proposal)!==p.proposedHash||p.proposed.asOfDate>todayTW(now()))fail(422,'候選資料有衝突或預覽已變更');
      verified=p.proposedHash;
     }
     return send(res,200,await rpc('market_decide',{rid:id,decision:action,actor_name:'administrator',reason_text:reason,verified_hash:verified}));
    }
   }
   if(path==='/api/v1/maintenance/receipts'&&req.method==='POST'){
    const input=await body(req);if(typeof input?.apply!=='boolean')fail(400,'必須明確指定 apply true 或 false');
    return send(res,200,await rpc('market_cleanup_receipts',{apply_changes:input.apply}));
   }
   return send(res,404,{error:'not_found'});
  }catch(e){if(!res.headersSent)send(res,e.status||503,{error:e.status?e.message:'資料接收服務暫時不可用'});else res.end()}
 };
}

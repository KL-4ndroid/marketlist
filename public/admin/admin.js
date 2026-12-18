import {operationHealth} from './operation-health.js';
import {createAdvertisingPanel} from './advertising.js';
const $=id=>document.getElementById(id);
const receiptLabel=r=>r.state==='rejected'&&r.summary?.outcome==='no_change'?'無異動（正常結束）':labels[r.state]||r.state;
const labels={pending_review:'待審核',stale:'基準已變更',published:'已發布',rejected:'已拒絕',expired:'已過期'};
let uploading=false,fileCheckSerial=0;
let token='',controller=new AbortController(),busy=false,status=null,receipts=[],selected=null,comparison=null,cleanupPreview=null,bootstrapDraft=null;
const set=(id,v)=>{$(id).textContent=v??'—'};
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const displayTime=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'}).format(new Date(v)):'未提供';
const message=v=>set('message',v);
function uploadFeedback(value,kind='info'){
 const el=$('receiptResult');el.textContent=value;el.dataset.kind=kind;
}
function syncUploadControls(){
 const initial=status?.initialized===false;
 $('uploadButton').disabled=uploading||(initial&&!status.bootstrapEnabled);
 $('file').disabled=uploading;
 $('uploadButton').textContent=uploading?'處理中…':initial?'預覽首次初始化':'接收並產生預覽';
}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
async function readCandidate(file){
 if(!file)throw Error('請選擇 JSON 檔案');
 if(file.size>4*1024*1024)throw Error('檔案超過 4 MiB');
 let data;try{data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))}catch{throw Error('無法解析 JSON 檔案')}
 if(!object(data))throw Error('候選 JSON 必須為物件');
 if(data.uploadReady===false)throw Error('此檔案標示為研究草稿，不能直接上傳；請使用正式候選 JSON');
 if(data.schemaVersion!=='1.0.0')throw Error('缺少或不支援 schemaVersion，請使用 1.0.0 正式候選 JSON');
 if(!object(data.labels)||!object(data.coverage)||!Array.isArray(data.events)||!data.events.length||typeof data.asOfDate!=='string'||data.locale!=='zh-TW'||data.timezone!=='Asia/Taipei')throw Error('候選 JSON 缺少必要資料或格式不符（labels、coverage、events、asOfDate、locale、timezone）');
 return data;
}
function clearReview(){selected=null;$('reviewDetail').hidden=true;$('reviewReason').value='';$('diffList').replaceChildren();$('conflicts').replaceChildren();set('diffRaw','');set('reviewTitle','');$('reviewMetrics').replaceChildren()}
function clearComparison(){comparison=null;$('versionComparison').hidden=true;$('rollbackReason').value='';set('versionDiff','');set('versionSummary','')}
function clearBootstrap(){bootstrapDraft=null;$('bootstrapApply').disabled=true;$('bootstrapReason').value='';set('bootstrapPreview','')}
function clearCleanup(){cleanupPreview=null;$('cleanup').disabled=true;set('cleanupResult','')}
function logout(note='已離開管理中心'){
 controller.abort();controller=new AbortController();token='';status=null;receipts=[];busy=false;uploading=false;fileCheckSerial++;syncUploadControls();uploadFeedback('');
 $('workspace').hidden=true;$('login').hidden=false;$('logout').hidden=true;$('token').value='';$('file').value='';$('controlReason').value='';
 for(const id of ['metrics','receipts','version','history','controlHistory'])$(id).replaceChildren();
 for(const id of ['publication','autoStatus','operationStatus','healthStatus','lastSuccess','retention','retired','receiptResult'])set(id,'');
 advertisingPanel.clear();clearReview();clearComparison();clearCleanup();clearBootstrap();message(note);$('token').focus();
}
async function request(path,{method='GET',body}={}){
 const session=controller,headers={Authorization:'Bearer '+token,Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 // Keep the deployment's same-origin access cookie; the admin bearer remains memory-only.
 const r=await fetch(path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',mode:'same-origin',credentials:'same-origin',redirect:'error',signal:session.signal});
 if(session!==controller)throw new DOMException('session ended','AbortError');
 let data;try{data=await r.json()}catch{throw Error('無法讀取服務回應')}
 if(session!==controller)throw new DOMException('session ended','AbortError');
 if(r.status===401||r.status===403){logout('管理權限驗證失敗，請重新輸入管理權杖');throw new DOMException('session ended','AbortError')}
 if(!r.ok){const known={remote_intake_disabled:'遠端接收尚未啟用',remote_intake_configuration_invalid:'後端管理設定尚未完成',stale_base:'版本已變更，請重新整理',decision_conflict:'此操作已被處理或狀態已變更',not_found:'找不到指定資料',auto_paused:'自動發布已暫停',unresolved_candidate:'候選資料仍有衝突'};throw Error(known[data?.error]||data?.error||'服務暫時不可用')}
 return data;
}
async function run(fn){
 if(busy)return;busy=true;const session=controller;$('workspace').setAttribute('aria-busy','true');
 try{await fn()}catch(e){if(e.name!=='AbortError'&&session===controller)message(e.message+'。請確認操作狀態後再重試。')}
 finally{if(session===controller){busy=false;$('workspace').removeAttribute('aria-busy')}}
}
function metricList(id,items){
 const parent=$(id);parent.replaceChildren();for(const [label,n] of items){const el=node('div',undefined,'metric');el.append(node('strong',n??'—'),node('span',label));parent.append(el)}
}
const countSummary=c=>'新增 '+(c.added??0)+' · 移出 '+(c.removed??0)+' · 異動 '+(c.changed??0)+' · 重新查核 '+(c.rechecked??0);
function renderReceipts(){
 const parent=$('receipts');parent.replaceChildren();const filter=$('filter').value;
 const rows=receipts.filter(r=>filter==='all'||(filter==='quarantined'?(r.summary?.quarantined?.length||0)>0:r.state===filter));
 if(!rows.length){parent.append(node('p','目前沒有符合條件的接收紀錄。','muted'));return}
 for(const r of rows){
  const el=node('article',undefined,'entry');
  el.append(node('p',(r.mode==='manual'?'手動上傳':'排程接收')+' · '+receiptLabel(r),'state'),node('p',displayTime(r.receivedAt)+' · '+r.id.slice(0,12),'muted'),node('p','新增 '+(r.summary?.counts?.added??'—')+' · 異動 '+(r.summary?.counts?.changed??'—')+' · 待確認 '+(r.summary?.held?.length??'—')+' · 隔離 '+(r.summary?.quarantined?.length??0)));
  if(r.summary?.autoGate?.reasons?.length)el.append(node('p','自動發布門檻：'+r.summary.autoGate.reasons.join('、'),'muted'));
  if(r.reason)el.append(node('p','審核：'+r.reason,'muted'));
  if(r.purgedAt)el.append(node('p','完整接收副本已清理。','muted'));
  else{const b=node('button','查看審核差異','secondary');b.type='button';b.addEventListener('click',()=>run(()=>review(r)));el.append(b)}
  parent.append(el)
 }
}
function renderStatus(){
 const r=status.retention,c=status.counts,initial=status.initialized===false;
 set('publication',initial?'尚未發布第一份市集資料。':'快照 '+status.asOfDate+' · 版本 '+status.version+' · 發布 '+displayTime(status.publishedAt));
 $('bootstrapPanel').hidden=!initial||!status.bootstrapEnabled;syncUploadControls();
 if(initial&&!status.bootstrapEnabled)set('receiptResult','首次初始化需由管理者啟用或透過可信操作端完成。');
 metricList('metrics',[['有效市集',r.activeEvents],['有效場次',r.activeSessions],['待審核',c.pending],['近期隔離',receipts.reduce((n,x)=>n+(x.summary?.quarantined?.length||0),0)],['基準已變更',c.stale],['已退出活動',r.retiredMarkets.length]]);
 set('autoStatus','自動發布：'+(!status.autoEnabled?'環境未啟用':status.autoPaused?'已暫停':'已啟用')+' · '+(status.autoPolicy==='risk-v1'?'風險分級':'保守模式')+'。手動接收一律待審核。');
 const health=operationHealth({initialized:!initial,autoEnabled:status.autoEnabled,autoPaused:status.autoPaused,publishedAt:status.publishedAt,receipts});
 set('healthStatus',health.alerts.length?'營運提醒：'+health.alerts.join('；'):'最近自動更新正常（近期紀錄）');
 set('lastSuccess',health.lastSuccessfulAutomaticAt?'最近確認自動更新：'+displayTime(health.lastSuccessfulAutomaticAt):'尚無已確認自動更新。');
 const latest=receipts.find(x=>x.mode==='automatic');set('operationStatus',latest?'最近自動接收：'+displayTime(latest.receivedAt)+' · '+receiptLabel(latest)+' · 隔離 '+(latest.summary?.quarantined?.length||0)+' 筆。':'尚無自動接收紀錄。');
 set('retention','當前完整快照中已退出有效集合：'+r.retiredMarkets.length+' 場、'+r.retiredSessions.length+' 筆場次。公開 API 已排除這些資料。');
 set('retired',JSON.stringify({markets:r.retiredMarkets,sessions:r.retiredSessions},null,2));
 $('pause').textContent=status.autoPaused?'恢復自動發布':'暫停自動發布';
 $('pause').disabled=initial||status.autoPaused&&!status.autoEnabled;$('previewCleanup').disabled=initial;
 $('version').replaceChildren();
 for(const v of status.versions){const option=node('option',v.asOfDate+' · v'+v.id+' · 原快照 '+v.eventCount+' 場'+(v.current?'（目前）':''));option.value=v.id;$('version').append(option)}
 if(status.versions.some(v=>!v.current))$('version').value=status.versions.find(v=>!v.current).id;
 $('compareVersion').disabled=!status.versions.length;$('downloadVersion').disabled=!status.versions.length;
 const h=$('history');h.replaceChildren();
 for(const item of status.history){const el=node('article',undefined,'entry');el.append(node('p',(item.action==='rollback'?'回復':'發布')+' · v'+item.version+' · '+displayTime(item.at),'state'),node('p',item.reason||'未提供理由','muted'));h.append(el)}
 const ch=$('controlHistory');ch.replaceChildren();
 for(const item of status.controlHistory||[])ch.append(node('p',(item.paused?'暫停':'恢復')+' · '+displayTime(item.at)+' · '+item.reason,'entry muted'));
}
async function refresh(){
 const session=controller;const [s,l]=await Promise.all([request('/api/v1/admin/status'),request('/api/v1/imports')]);
 if(session!==controller)throw new DOMException('session ended','AbortError');
 status=s;receipts=l.items;clearReview();clearComparison();clearCleanup();clearBootstrap();renderStatus();renderReceipts();
}
async function review(r){
 clearReview();const result=await request('/api/v1/imports/'+r.id+'/review');
 selected={...r,state:result.state};$('reviewDetail').hidden=false;
 set('reviewTitle',receiptLabel({...r,state:result.state})+' · '+r.id.slice(0,12));
 const c=result.diff.counts;metricList('reviewMetrics',[['新增',c.added],['移出',c.removed],['內容異動',c.changed],['重新查核',c.rechecked],['待確認',result.report.held.length],['隔離',result.report.quarantined?.length||0]]);
 const conflicts=$('conflicts');if(result.report.held.length){conflicts.append(node('p','有待確認項目，請修正原始候選並重新上傳。','notice'));for(const x of result.report.held)conflicts.append(node('p',x.id+'：'+x.reasons.join('、'),'muted'))}
 if(result.report.quarantined?.length){conflicts.append(node('p','隔離資料未納入發布，原始候選仍保留於收件保存期限內。','notice'));for(const x of result.report.quarantined)conflicts.append(node('p',x.id+'：'+x.reasons.join('、'),'muted'))}
 const diff=$('diffList');for(const x of result.diff.changes.filter(x=>x.kind!=='rechecked')){
  const el=node('article',undefined,'entry');el.append(node('p',x.name+' · '+({added:'新增',removed:'移出',changed:'異動'}[x.kind]||x.kind),'state'),node('p',x.fields.map(f=>f.path).join('、')||'活動資料增減','muted'));diff.append(el)
 }
 if(!diff.children.length)diff.append(node('p','無實質內容異動。','muted'));
 set('diffRaw',JSON.stringify(result,null,2));
 $('publish').disabled=result.state!=='pending_review'||result.report.held.length>0||!result.report.applied.length;
 $('reject').disabled=!['pending_review','stale'].includes(result.state);
 $('reviewTitle').scrollIntoView({block:'nearest'});
}
function reason(id){const v=$(id).value.trim();if(!v||v.length>500)throw Error('請填寫 1–500 字理由');return v}
function download(doc,filename){const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const advertisingPanel=createAdvertisingPanel({request,run});
$('loginForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{token=$('token').value.trim();try{await refresh()}catch(e){token='';$('token').value='';throw e}$('token').value='';$('login').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;message('管理權限驗證成功')})});
$('logout').addEventListener('click',()=>logout());
$('refresh').addEventListener('click',()=>run(async()=>{await refresh();message('已重新整理')}));
$('filter').addEventListener('change',()=>{clearReview();renderReceipts()});
$('uploadButton').addEventListener('click',()=>run(async()=>{
 const session=controller,f=$('file').files[0];fileCheckSerial++;uploading=true;syncUploadControls();uploadFeedback('正在讀取並檢查候選 JSON…');
 let received=null,submitted=false;
 try{
  const data=await readCandidate(f);
  if(session!==controller)throw new DOMException('session ended','AbortError');
  uploadFeedback('正在接收並驗證資料，請勿重複送出…');submitted=true;
  if(status.initialized===false){
   clearBootstrap();const p=await request('/api/v1/admin/bootstrap',{method:'POST',body:{candidate:data}});
   if(p.alreadyInitialized){await refresh();uploadFeedback('資料庫已初始化，請重新選擇候選檔案。');message('資料庫已初始化');return}
   bootstrapDraft={candidate:data,confirmation:p.confirmation};set('bootstrapPreview','資料日期 '+p.asOfDate+' · 有效市集 '+p.activeEvents+' · 有效場次 '+p.activeSessions+'。尚未寫入。');$('bootstrapApply').disabled=false;uploadFeedback('預覽完成，尚未寫入；確認資料後填寫理由。','success');message('預覽完成，確認資料後填寫理由');return
  }
  const r=await request('/api/v1/imports',{method:'POST',body:data});received=r;
  const label=(labels[r.state]||r.state),summary=(r.duplicate?'重複接收':'已接收')+' · '+label+' · '+r.id.slice(0,12);
  uploadFeedback(summary,'success');$('file').value='';await refresh();message(r.duplicate?'重複接收，沿用既有狀態：'+label:'手動接收結果：'+label);
  const item=receipts.find(x=>x.id===r.id);
  if(item&&!item.purgedAt){$('filter').value='all';renderReceipts();await review(item);$('reviewTitle').focus({preventScroll:true});}
  else uploadFeedback(summary+'；無法顯示完整預覽，請確認接收與審核紀錄。','info');
 }catch(e){
  if(e.name==='AbortError'||session!==controller)return;
  if(received)uploadFeedback('已接收 '+received.id.slice(0,12)+'，但預覽載入失敗：'+e.message+'。請重新整理審核紀錄，不要重複送出。','error');
  else if(submitted)uploadFeedback('接收未確認：'+e.message+'。請先確認接收紀錄，再決定是否重試。','error');
  else uploadFeedback('未送出：'+e.message+'。','error');
 }finally{
  if(session===controller){uploading=false;syncUploadControls()}
 }
}));
$('file').addEventListener('change',async()=>{
 clearBootstrap();const serial=++fileCheckSerial,session=controller,f=$('file').files[0];
 if(!f){uploadFeedback('');return}
 uploadFeedback('正在檢查檔案格式…');
 try{
  await readCandidate(f);
  if(serial===fileCheckSerial&&session===controller)uploadFeedback('基本格式檢查通過，尚未送出；仍須伺服器驗證。','info');
 }catch(e){
  if(serial===fileCheckSerial&&session===controller)uploadFeedback('未送出：'+e.message+'。','error');
 }
});
$('bootstrapApply').addEventListener('click',()=>run(async()=>{if(!bootstrapDraft)return;const why=reason('bootstrapReason');if(!confirm('確認首次發布？此操作只適用於尚未初始化的資料庫。'))return;const p=await request('/api/v1/admin/bootstrap',{method:'POST',body:{...bootstrapDraft,reason:why}});$('file').value='';await refresh();message('首次發布已確認，版本 '+p.version)}));
for(const action of ['publish','reject'])$(action).addEventListener('click',()=>run(async()=>{
 if(!selected)return;const why=reason('reviewReason');if(!confirm(action==='publish'?'確認核准並發布此候選？':'確認拒絕此候選？'))return;
 const r=await request('/api/v1/imports/'+selected.id+'/'+action,{method:'POST',body:{reason:why}});await refresh();message('審核結果：'+(labels[r.state]||r.state))
}));
$('downloadPreview').addEventListener('click',()=>run(async()=>{if(!selected)return;const id=selected.id;download(await request('/api/v1/imports/'+id+'/preview'),'market-preview-'+id.slice(0,12)+'.json')}));
$('version').addEventListener('change',clearComparison);
$('compareVersion').addEventListener('click',()=>run(async()=>{
 const target=$('version').value,base=status.version,epoch=status.epoch;clearComparison();
 const d=await request('/api/v1/admin/versions/compare?from='+encodeURIComponent(base)+'&to='+encodeURIComponent(target));
 comparison={target,base,epoch};$('versionComparison').hidden=false;set('versionSummary',countSummary(d.counts));set('versionDiff',JSON.stringify(d,null,2));$('rollback').disabled=target===base
}));
$('downloadVersion').addEventListener('click',()=>run(async()=>{const id=$('version').value;download(await request('/api/v1/admin/versions/'+id),'market-version-'+id+'.json')}));
$('rollback').addEventListener('click',()=>run(async()=>{
 if(!comparison)return;const why=reason('rollbackReason');if(!confirm('確認回復舊版本？自動發布將暫停。'))return;
 await request('/api/v1/admin/rollback',{method:'POST',body:{targetVersion:comparison.target,expectedVersion:comparison.base,expectedEpoch:comparison.epoch,reason:why}});await refresh();message('已回復，自動發布暫停')
}));
$('pause').addEventListener('click',()=>run(async()=>{
 const paused=!status.autoPaused,why=reason('controlReason');if(!confirm(paused?'暫停自動發布？':'確認已排除異常，恢復自動發布？'))return;
 await request('/api/v1/admin/pause',{method:'POST',body:{paused,expectedEpoch:status.epoch,expectedControl:status.controlRevision,reason:why}});$('controlReason').value='';await refresh();message(paused?'已暫停自動發布':'已恢復自動發布')
}));
$('previewCleanup').addEventListener('click',()=>run(async()=>{
 clearCleanup();const r=await request('/api/v1/maintenance/receipts',{method:'POST',body:{apply:false}});cleanupPreview=r.eligible;set('cleanupResult','目前可清理 '+r.eligible+' 筆接收副本。');$('cleanup').disabled=!r.eligible
}));
$('cleanup').addEventListener('click',()=>run(async()=>{
 if(!cleanupPreview)return;if(!confirm('清除目前所有符合七天期限的收件副本？此操作無法還原副本。'))return;
 const r=await request('/api/v1/maintenance/receipts',{method:'POST',body:{apply:true}});await refresh();message('已清理 '+r.eligible+' 筆收件副本，正式快照未刪除')
}));
addEventListener('pagehide',()=>{if(token)logout('離開頁面，管理權杖已清除')});

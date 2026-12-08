// Operational readiness from known recent receipts, not inferred from deployment or schedule.
export function operationHealth({initialized,autoEnabled,autoPaused,publishedAt,receipts,now=new Date()}){
 const automatic=receipts.filter(r=>r.mode==='automatic');
 const latest=automatic[0]||null;
 const successful=automatic.find(r=>r.state==='published'||(r.state==='rejected'&&r.summary?.outcome==='no_change'))||null;
 const age=v=>Number.isFinite(Date.parse(v))?Math.max(0,(now.getTime()-Date.parse(v))/3600000):null;
 const successAge=age(successful?.decidedAt||successful?.receivedAt),publishAge=age(publishedAt);
 const alerts=[];
 if(!initialized)alerts.push('尚未初始化');
 else if(!autoEnabled)alerts.push('自動發布未啟用');
 else if(autoPaused)alerts.push('自動發布已暫停');
 else {
  if(!latest)alerts.push('尚無自動接收紀錄');
  if(successAge===null&&publishAge!==null&&publishAge>36||successAge!==null&&successAge>36)alerts.push('超過 36 小時無已確認的自動更新');
  if(latest&&['pending_review','stale','expired'].includes(latest.state))alerts.push('最近自動接收尚未完成');
  if(latest?.state==='rejected'&&latest.summary?.outcome!=='no_change')alerts.push('最近自動接收被拒絕');
  if(latest?.summary?.quarantined?.length)alerts.push('最近收件有隔離項目');
 }
 return {state:alerts.length?'attention':'normal',alerts,latestAutomaticAt:latest?.receivedAt||null,lastSuccessfulAutomaticAt:successful?.decidedAt||successful?.receivedAt||null,successAgeHours:successAge===null?null:Math.floor(successAge),sampleSize:receipts.length};
}

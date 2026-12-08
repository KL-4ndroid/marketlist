import {readFile,writeFile,rename,unlink,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest,prepareImport,validateCandidate} from './engine.mjs';
import {todayTW} from '../../public/data.js';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
export function autoGate(base,receipt,now=new Date()){
 const r=receipt.report,c=r.counts,reasons=[];
 if(r.held.length)reasons.push('存在待確認衝突');
 if(c.added||c.changed)reasons.push('新增或內容異動需要人工審核');
 if(!c.rechecked)reasons.push('沒有重新查核的活動');
 if(c.missing>Math.floor(base.events.length*.2))reasons.push('候選缺漏超過 20%');
 if(receipt.candidate.asOfDate!==todayTW(now)||receipt.candidate.events.some(e=>e.application.checkedOn!==receipt.candidate.asOfDate))reasons.push('候選或查核日期不是今日');
 if(digest(receipt.proposed.labels)!==digest(base.labels))reasons.push('標籤定義變更');
 return {eligible:reasons.length===0,reasons};
}
// Local single-process journal. The pointer, decisions and audit history are written
// in one atomic rename. Never use this filesystem store on serverless or multiple workers.
export function createPublicationStore({inbox,baseFile,now=()=>new Date(),autoPublish=false}){
 const stateFile=join(inbox,'publication-state.json');let tail=Promise.resolve();
 const exclusive=fn=>{const result=tail.then(fn);tail=result.catch(()=>{});return result};
 async function read(){
  let state;try{state=JSON.parse(await readFile(stateFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;return {current:validateCandidate(JSON.parse(await readFile(baseFile,'utf8'))),history:[],decisions:{}}}
  validateCandidate(state.current);
  if(!Array.isArray(state.history)||!state.decisions||typeof state.decisions!=='object')throw Error('發布紀錄損毀');
  return state;
 }
 async function save(state){
  await mkdir(inbox,{recursive:true,mode:0o700});
  const tmp=join(inbox,'.publication-'+randomUUID()+'.tmp');
  try{await writeFile(tmp,JSON.stringify(state),{flag:'wx',mode:0o600,flush:true});await rename(tmp,stateFile)}finally{await unlink(tmp).catch(()=>{})}
 }
 function status(state,receipt){
  const decision=state.decisions[receipt.id];
  const stale=receipt.baseHash!==digest(state.current);
  return {...receipt,state:decision?.state||(stale?'stale':'pending_review'),decision:decision||null,autoGate:stale?{eligible:false,reasons:['基準版本已變更']} :autoGate(state.current,receipt,now())};
 }
 async function decide(receipt,action,reason,actor){
  const state=await read(),prior=state.decisions[receipt.id];
  if(prior){if(prior.state===(action==='publish'?'published':'rejected'))return status(state,receipt);fail(409,'此收件已有審核決定')}
  if(action==='publish'){
   if(receipt.baseHash!==digest(state.current))fail(409,'基準版本已變更，請重新接收候選 JSON');
   let check;try{check=prepareImport(state.current,receipt.candidate)}catch{fail(422,'候選資料已無法通過驗證')}
   if(check.candidateHash!==receipt.candidateHash||check.proposedHash!==receipt.proposedHash||digest(receipt.proposed)!==check.proposedHash)fail(409,'預覽內容與重新驗證結果不一致');
   if(check.report.held.length)fail(422,'仍有待確認衝突，請修正候選後重新接收');
   if(check.proposed.asOfDate>todayTW(now()))fail(422,'不可發布未來日期的快照');
   if(!check.report.applied.length)fail(422,'沒有實際活動新增、修改或重新查核');
   if(actor==='automatic'&&(!autoPublish||!autoGate(state.current,receipt,now()).eligible))fail(422,'未通過自動發布安全門檻');
   state.history.push({receiptId:receipt.id,previousHash:digest(state.current),versionHash:check.proposedHash,at:now().toISOString(),actor,reason});
   state.current=check.proposed;
  }
  state.decisions[receipt.id]={state:action==='publish'?'published':'rejected',at:now().toISOString(),actor,reason};
  await save(state);
  return status(state,receipt);
 }
 return {read,status,exclusive,autoPublish,decide,async tryAuto(receipt){
  return exclusive(async()=>{const state=await read();if(!autoPublish||receipt.mode!=='automatic'||state.decisions[receipt.id]||receipt.baseHash!==digest(state.current)||!autoGate(state.current,receipt,now()).eligible)return status(state,receipt);return decide(receipt,'publish','通過保守自動發布門檻','automatic')});
 }};
}

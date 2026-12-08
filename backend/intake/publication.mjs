import {readFile,writeFile,rename,unlink,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest,prepareImport,validateCandidate} from './engine.mjs';
import {todayTW,publicSnapshot} from '../../public/data.js';
import {currentRevision} from './history.mjs';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
export function autoGate(base,receipt,now=new Date()){
 const r=receipt.report,c=r.counts,reasons=[];
 if(r.held.length)reasons.push('存在待確認衝突');
 if(c.added||c.changed)reasons.push('新增或內容異動需要人工審核');
 if(!c.rechecked)reasons.push('沒有重新查核的活動');
 const active=publicSnapshot(base,now).events,missing=new Set(r.missing);
 if(active.filter(e=>missing.has(e.id)).length>Math.floor(active.length*.2))reasons.push('有效候選缺漏超過 20%');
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
  let state;try{state=JSON.parse(await readFile(stateFile,'utf8'))}catch(e){
   if(e.code!=='ENOENT')throw e;
   const current=validateCandidate(JSON.parse(await readFile(baseFile,'utf8')));
   return {current,history:[],decisions:{},versions:{[digest(current)]:current},autoPaused:false};
  }
  validateCandidate(state.current);
  if(!Array.isArray(state.history)||!state.decisions||typeof state.decisions!=='object')throw Error('發布紀錄損毀');
  // Reconstruct v0.3 history only from verifiable original receipts.
  if(!state.versions){
   const initial=validateCandidate(JSON.parse(await readFile(baseFile,'utf8')));
   state.versions={[digest(initial)]:initial};let previous=digest(initial);
   for(const h of state.history){
    if(h.previousHash!==previous||! /^[a-f0-9]{64}$/.test(h.receiptId))throw Error('舊版本歷史無法驗證');
    const r=JSON.parse(await readFile(join(inbox,h.receiptId+'.json'),'utf8'));
    if(digest(validateCandidate(r.proposed))!==h.versionHash)throw Error('舊版本收件內容不符');
    state.versions[h.versionHash]=r.proposed;h.action='publish';previous=h.versionHash;
   }
   if(previous!==digest(state.current))throw Error('舊版快照與歷史不一致');
   state.autoPaused=false;
  }
  for(const [hash,payload] of Object.entries(state.versions))if(digest(validateCandidate(payload))!==hash)throw Error('歷史快照驗證失敗');
  const hash=digest(state.current);
  if(!Object.hasOwn(state.versions,hash)||(state.history.length&&state.history.at(-1).versionHash!==hash))throw Error('目前版本與歷史不一致');
  let previous=state.history[0]?.previousHash||hash;
  for(const h of state.history){if(h.previousHash!==previous||!Object.hasOwn(state.versions,h.versionHash)||!Object.hasOwn(state.versions,previous))throw Error('版本歷史鏈不一致');previous=h.versionHash}
  return state;
 }
 async function save(state){
  await mkdir(inbox,{recursive:true,mode:0o700});
  const tmp=join(inbox,'.publication-'+randomUUID()+'.tmp');
  try{await writeFile(tmp,JSON.stringify(state),{flag:'wx',mode:0o600,flush:true});await rename(tmp,stateFile)}finally{await unlink(tmp).catch(()=>{})}
 }
 function status(state,receipt){
  const decision=state.decisions[receipt.id];
  const stale=receipt.baseHash!==digest(state.current)||(receipt.baseRevision??0)!==currentRevision(state);
  return {...receipt,state:decision?.state||(stale?'stale':'pending_review'),decision:decision||null,autoGate:stale?{eligible:false,reasons:['基準版本已變更']} :autoGate(state.current,receipt,now())};
 }
 async function decide(receipt,action,reason,actor){
  const state=await read(),prior=state.decisions[receipt.id];
  if(prior){if(prior.state===(action==='publish'?'published':'rejected'))return status(state,receipt);fail(409,'此收件已有審核決定')}
  if(action==='publish'){
   if(receipt.baseHash!==digest(state.current)||(receipt.baseRevision??0)!==currentRevision(state))fail(409,'基準版本已變更，請重新接收候選 JSON');
   let check;try{check=prepareImport(state.current,receipt.candidate)}catch{fail(422,'候選資料已無法通過驗證')}
   if(check.candidateHash!==receipt.candidateHash||check.proposedHash!==receipt.proposedHash||digest(receipt.proposed)!==check.proposedHash)fail(409,'預覽內容與重新驗證結果不一致');
   if(check.report.held.length)fail(422,'仍有待確認衝突，請修正候選後重新接收');
   if(check.proposed.asOfDate>todayTW(now()))fail(422,'不可發布未來日期的快照');
   if(!check.report.applied.length)fail(422,'沒有實際活動新增、修改或重新查核');
   if(actor==='automatic'&&(!autoPublish||state.autoPaused||!autoGate(state.current,{...receipt,...check},now()).eligible))fail(422,'未通過自動發布安全門檻');
   state.history.push({action:'publish',receiptId:receipt.id,previousHash:digest(state.current),versionHash:check.proposedHash,at:now().toISOString(),actor,reason});
   state.versions[check.proposedHash]=check.proposed;
   state.current=check.proposed;
  }
  state.decisions[receipt.id]={state:action==='publish'?'published':'rejected',at:now().toISOString(),actor,reason};
  await save(state);
  return status(state,receipt);
 }
 async function rollback(targetHash,expectedRevision,reason){
  return exclusive(async()=>{const state=await read();
   if(expectedRevision!==currentRevision(state))fail(409,'版本已變更，請重新確認');
   if(!Object.hasOwn(state.versions,targetHash))fail(404,'找不到歷史版本');
   const previousHash=digest(state.current);if(targetHash===previousHash)fail(409,'目前已是此版本');
   state.current=validateCandidate(state.versions[targetHash]);state.autoPaused=true;
   state.history.push({action:'rollback',previousHash,versionHash:targetHash,at:now().toISOString(),actor:'administrator',reason});
   await save(state);return {versionHash:targetHash,revision:currentRevision(state),autoPaused:true};
  });
 }
 async function resume(expectedRevision,reason){
  return exclusive(async()=>{const state=await read();
   if(expectedRevision!==currentRevision(state))fail(409,'版本已變更，請重新確認');
   if(!state.autoPaused||!autoPublish)fail(409,'自動發布未啟用或沒有暫停');
   const hash=digest(state.current);state.autoPaused=false;
   state.history.push({action:'resume',previousHash:hash,versionHash:hash,at:now().toISOString(),actor:'administrator',reason});
   await save(state);return {versionHash:hash,revision:currentRevision(state),autoPaused:false};
  });
 }
 return {read,status,exclusive,autoPublish,decide,rollback,resume,async tryAuto(receipt){
  return exclusive(async()=>{const state=await read();if(!autoPublish||state.autoPaused||receipt.mode!=='automatic'||state.decisions[receipt.id]||receipt.baseHash!==digest(state.current)||(receipt.baseRevision??0)!==currentRevision(state)||!autoGate(state.current,receipt,now()).eligible)return status(state,receipt);return decide(receipt,'publish','通過保守自動發布門檻','automatic')});
 }};
}

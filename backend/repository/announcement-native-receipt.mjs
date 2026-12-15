// Operator-side serialization only. No RPC, credentials, DB client or publication authority.
import {digest} from '../intake/engine.mjs';
import {prepareStrictReleaseRehearsal,bytes,rawHash} from '../intake/strict-release-rehearsal.mjs';
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>Buffer.from(JSON.stringify(stable(v)),'utf8');
const need=(b,m)=>{if(!b)throw Error(m)};
export async function prepareNativeReviewReceipt(input){
 for(const k of ['baseBytes','candidateBytes','evidenceBytes'])need(Buffer.isBuffer(input[k]),'raw_document_required');
 const copy={...input,baseBytes:Buffer.from(input.baseBytes),candidateBytes:Buffer.from(input.candidateBytes),evidenceBytes:Buffer.from(input.evidenceBytes),approvedBinding:structuredClone(input.approvedBinding),now:new Date(input.now)};
 need(input.now instanceof Date&&Number.isFinite(+input.now),'actual_clock_required');
 const r=await prepareStrictReleaseRehearsal(copy),m=r.manifest;
 need(m.hypothetical===false,'live_v10_baseline_required');
 const manifestBytes=canonical(m),deltaBytes=bytes(r.delta),proposalBytes=bytes(r.proposed);
 need(rawHash(manifestBytes)===r.planHash&&digest(r.proposed)===m.proposalHash&&rawHash(deltaBytes)===m.deltaRawSha256&&rawHash(proposalBytes)===m.proposalRawSha256,'serialization_mismatch');
 const files=[copy.baseBytes,copy.candidateBytes,copy.evidenceBytes,deltaBytes,proposalBytes,manifestBytes];
 need(files.every(b=>b.length>0&&b.length<=4*1024*1024)&&files.reduce((n,b)=>n+b.length,0)<=16*1024*1024,'receipt_size_limit');
 return {contract:'announcement-native-receipt-dev-v1',planHash:r.planHash,manifest:structuredClone(m),files:{base:files[0],candidate:files[1],evidence:files[2],delta:files[3],proposal:files[4],manifest:files[5]},stageEligible:false,publishable:false,writes:false,receipt:null,confirmation:null};
}

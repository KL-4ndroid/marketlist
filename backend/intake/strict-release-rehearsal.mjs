// OFFLINE REHEARSAL ONLY. No database grants, operator approval, or live intake eligibility.
import {createHash} from 'node:crypto';
import {digest,validateCandidate,validateRetainedLegacyBaseline} from './engine.mjs';
import {validateAnnouncementSnapshot} from './announcement-review.mjs';
import {reviewIntegrated} from './unified-announcement-review.mjs';
import {validateDisplaySnapshot} from '../../public/data.js';
export const CONTRACT='announcement-strict-delta-rehearsal-v1';
const need=(b,m)=>{if(!b)throw Error(m)};
export const rawHash=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>digest(a)===digest(b);
export const bytes=x=>Buffer.from(JSON.stringify(x)+'\n','utf8');
const parse=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
function counted(d,events){const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));for(const e of events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}return {...structuredClone(d),events:structuredClone(events),coverage:{...d.coverage,eventCount:events.length,sessionDateCount:events.reduce((n,e)=>n+e.sessions.length,0),regions}}}
export async function prepareStrictReleaseRehearsal(input){
 // Snapshot mutable caller-owned buffers before the asynchronous review.
 need(input.now instanceof Date&&Number.isFinite(+input.now),'actual_clock_required');
 for(const k of ['baseBytes','candidateBytes','evidenceBytes'])need(Buffer.isBuffer(input[k])&&input[k].length>0&&input[k].length<=4*1024*1024,'invalid_raw_document');
 input={...input,baseBytes:Buffer.from(input.baseBytes),candidateBytes:Buffer.from(input.candidateBytes),evidenceBytes:Buffer.from(input.evidenceBytes),approvedBinding:structuredClone(input.approvedBinding),now:new Date(input.now)};
 // Re-run the authoritative review. Never accept a client-supplied report or approval flag.
 const review=await reviewIntegrated(input),base=parse(input.baseBytes).snapshot,candidate=parse(input.candidateBytes),proposed=review.proposed;
 need(review.status==='REVIEW_ONLY_INTEGRATED_PASS','no_delta');
 need(!review.lanes.lifecycle.length,'lifecycle_dossier_not_releaseable');
 const old=new Map(base.events.map(e=>[e.id,e])),retained=base.events.filter(e=>e.application.status!=='announced'&&e.application.checkedOn===null);
 const changed=candidate.events.filter(e=>!old.has(e.id)||!same(old.get(e.id),e));
 need(changed.length>0,'no_delta');
 need(changed.every(e=>e.application.status==='announced'?e.announcement?.verification==='direct':e.application.checkedOn!==null),'unsupported_indirect_record');
 need(!changed.some(e=>retained.some(r=>r.id===e.id)),'retained_update_requires_operator');
 const delta=counted(candidate,changed);
 // Mirrors the strict *candidate shape* boundary of 010–012, not their release authorization.
 validateAnnouncementSnapshot(delta,validateCandidate);
 validateAnnouncementSnapshot(proposed,validateRetainedLegacyBaseline);
 validateDisplaySnapshot(proposed);
 const expected=new Map(base.events.map(e=>[e.id,e]));for(const e of changed)expected.set(e.id,e);
 need(proposed.events.length===expected.size&&proposed.events.every(e=>expected.has(e.id)&&same(e,expected.get(e.id))),'proposal_not_exact_merge');
 need(retained.every(e=>proposed.events.some(n=>n.id===e.id&&same(e,n))),'retained_record_changed');
 const manifest={contract:CONTRACT,...review.reviewBinding,deltaHash:digest(delta),deltaRawSha256:rawHash(bytes(delta)),proposalRawSha256:rawHash(bytes(proposed)),retained:Object.fromEntries(retained.map(e=>[e.id,digest(e)])),changedIds:changed.map(e=>e.id),hypothetical:parse(input.baseBytes).researchOnly===true};
 return {manifest,planHash:digest(manifest),delta,proposed,reviewOnly:true,stageEligible:false,publishable:false,writes:false,receipt:null,confirmation:null};
}

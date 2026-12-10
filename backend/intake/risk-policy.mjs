// Versioned remote-only autonomous policy. Source labels are claims, not independent proof.
// Deterministic plan: use candidate date for event eligibility; real clock gates automatic publication.
import {digest,prepareImport,validateCandidate} from './engine.mjs';
import {isIP} from 'node:net';
import {publicSnapshot,todayTW,isPublicSession} from '../../public/data.js';
export const RISK_POLICY='risk-v1';
export const RISK_REVISION='public-index-1';
const officialKinds=new Set(['organizer_announcement','organizer_platform_listing','organizer_form']);
const evidenceKinds=new Set(['organizer_status','platform_accepting_applications','form_accepting_responses']);
const indexKinds=new Set([...officialKinds,'public_recruitment_listing']);
const https=u=>{
 try{
  const url=new URL(u),host=url.hostname.replace(/\.$/,'');
  return url.protocol==='https:'&&!url.username&&!url.password&&host.includes('.')&&!isIP(host)&&
   !/\.(localhost|local|internal|test|invalid|example|onion)$/i.test(host);
 }catch{return false}
};
const days=(a,b)=>Math.abs(Date.parse(a+'T12:00:00+08:00')-Date.parse(b+'T12:00:00+08:00'))/86400000;
const normalize=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
function feeJump(old,e){
 const options=f=>new Map(f.options.filter(x=>Number.isFinite(x.amountTwd)).map(x=>[x.unit+'|'+normalize(x.label),x.amountTwd]));
 const prior=options(old.fees),next=options(e.fees);
 for(const [k,v] of next){const p=prior.get(k);if(p!==undefined&&Math.abs(v-p)>500&&Math.max(v,p)>2*Math.max(1,Math.min(v,p)))return true}
 const a=old.fees.depositTwd,b=e.fees.depositTwd;
 return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)>500&&Math.max(a,b)>2*Math.max(1,Math.min(a,b));
}
function eventRisk(e,old,asOf){
 const reasons=[],a=e.application;
 const unverified=a.status==='unverified'&&a.checkedOn===null&&a.evidence===null;
 const safeLinks=e.sources.every(s=>https(s.url))&&(a.url===null||https(a.url));
 if(unverified){
  if(!safeLinks||!e.sources.some(s=>indexKinds.has(s.kind)&&s.recruitmentSummary?.trim()))reasons.push('source_evidence_insufficient');
  if(a.waitlistFrom!==null||e.sessions.some(s=>s.availability!=='not_reported'))reasons.push('unverified_status_claim');
 }else{
  if(a.checkedOn!==asOf)reasons.push('verification_not_current');
  if(!safeLinks||!e.sources.some(s=>officialKinds.has(s.kind))||!evidenceKinds.has(a.evidence))reasons.push('source_evidence_insufficient');
 }
 if(!old&&!unverified&&!['open','waitlist','upcoming'].includes(a.status))reasons.push('new_event_not_recruiting');
 if(!old&&!e.sessions.some(s=>isPublicSession(e,s,new Date(asOf+'T00:00:00+08:00'))))reasons.push('new_event_not_active');
 if(old){
  if(normalize(old.organizer)!==normalize(e.organizer)||normalize(old.name)!==normalize(e.name)||normalize(old.location.city)!==normalize(e.location.city))reasons.push('identity_changed');
  if(days(old.startsOn,e.startsOn)>14||days(old.endsOn,e.endsOn)>14)reasons.push('large_date_change');
  if(feeJump(old,e))reasons.push('large_fee_change');
  const cancelling=a.status==='cancelled'||e.sessions.some(s=>s.availability==='cancelled'&&!old.sessions.some(o=>o.id===s.id&&o.availability==='cancelled'));
  if(cancelling&&(a.evidence!=='organizer_status'||!e.sources.some(s=>s.kind==='organizer_announcement'&&https(s.url))))reasons.push('cancellation_evidence_insufficient');
 }
 return reasons;
}
export function prepareRiskImport(base,candidate){
 validateCandidate(base,{allowEmpty:true});validateCandidate(candidate);
 const full=prepareImport(base,candidate),old=new Map(base.events.map(e=>[e.id,e])),applied=new Set(full.report.applied),isolated=new Map(full.report.held.map(x=>[x.id,[...x.reasons]]));
 for(const e of candidate.events){
  if(!applied.has(e.id))continue;
  const reasons=eventRisk(e,old.get(e.id),candidate.asOfDate);
  if(reasons.length)isolated.set(e.id,reasons);
 }
 const filtered={...candidate,events:candidate.events.filter(e=>!isolated.has(e.id))};
 // Keep the original candidate intact in storage. Selected events alone are merged.
 let result;
 while(filtered.events.length){
  result=prepareImport(base,filtered);
  if(!result.report.held.length)break;
  for(const h of result.report.held)isolated.set(h.id,h.reasons);
  filtered.events=filtered.events.filter(e=>!isolated.has(e.id));
  result=null;
 }
 if(!result)result={...full,proposed:structuredClone(base),proposedHash:digest(base),report:{...full.report,counts:{previous:base.events.length,candidate:0,added:0,missing:base.events.length,changed:0,rechecked:0,unchanged:0},added:[],changed:[],rechecked:[],unchanged:[],missing:base.events.map(e=>e.id),possibleIdChanges:[],retainedMissing:base.events.map(e=>e.id),applied:[],held:[],proposedCount:base.events.length}};
 const quarantined=[...isolated].map(([id,reasons])=>({id,reasons}));
 return {...result,candidateHash:full.candidateHash,report:{...result.report,riskPolicy:RISK_POLICY,riskRevision:RISK_REVISION,originalCounts:full.report.counts,originalMissing:full.report.missing,quarantined}};
}
export function riskGate(base,receipt,now=new Date()){
 const {report:r,candidate}=receipt,reasons=[];
 if(r.riskPolicy!==RISK_POLICY)reasons.push('unknown_policy');
 if(r.held.length)reasons.push('remaining_conflict');
 if(!r.applied.length)reasons.push('no_safe_change');
 if(candidate.asOfDate!==todayTW(now))reasons.push('candidate_not_today');
 const active=publicSnapshot(base,now).events;
 if(digest(receipt.proposed.labels)!==digest(base.labels))reasons.push('label_change');
 if((r.quarantined?.length||0)>Math.max(3,Math.floor(candidate.events.length*.25)))reasons.push('excessive_quarantine');
 // Large changes require review even if each record appears plausible.
 const changed=r.counts.changed||0;
 if(active.length>=10&&changed>Math.max(10,Math.ceil(active.length*.5)))reasons.push('mass_change');
 return {eligible:reasons.length===0,reasons,policy:RISK_POLICY,quarantined:r.quarantined||[]};
}

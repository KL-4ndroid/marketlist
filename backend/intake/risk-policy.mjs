// Versioned remote-only autonomous policy. Source labels are claims, not independent proof.
// Deterministic plan: use candidate date for event eligibility; real clock gates automatic publication.
import {digest,prepareImport,prepareBoundRetainedImport,prepareIndexedImport,validateCandidate,validateRetainedLegacyBaseline,validateIndexedCandidate} from './engine.mjs';
import {publicSnapshot,todayTW,isRecruitmentWindowSession} from '../../public/data.js';
export const RISK_POLICY='risk-v1';
const officialKinds=new Set(['organizer_announcement','organizer_platform_listing','organizer_form']);
const evidenceKinds=new Set(['organizer_status','platform_accepting_applications','form_accepting_responses']);
const https=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password&&x.hostname.includes('.')}catch{return false}};
const days=(a,b)=>Math.abs(Date.parse(a+'T12:00:00+08:00')-Date.parse(b+'T12:00:00+08:00'))/86400000;
const normalize=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
function feeJump(old,e){
 const options=f=>new Map(f.options.filter(x=>Number.isFinite(x.amountTwd)).map(x=>[x.unit+'|'+normalize(x.label),x.amountTwd]));
 const prior=options(old.fees),next=options(e.fees);
 for(const [k,v] of next){const p=prior.get(k);if(p!==undefined&&Math.abs(v-p)>500&&Math.max(v,p)>2*Math.max(1,Math.min(v,p)))return true}
 const a=old.fees.depositTwd,b=e.fees.depositTwd;
 return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)>500&&Math.max(a,b)>2*Math.max(1,Math.min(a,b));
}
const indexKinds=new Set([...officialKinds,'public_recruitment_listing']);
export function basicPublicLink(u){
 try{
  if(typeof u!=='string'||u.length>2048||/[\x00-\x20\x7f\\]/.test(u))return false;
  const x=new URL(u),h=x.hostname.toLowerCase();
  // Syntactic defense only. No server fetch, private IP access, or malware guarantee.
  if(x.protocol!=='https:'||x.username||x.password||x.port||!h.includes('.')||h.endsWith('.')||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(h)||h.startsWith('[')||h.split('.').some(p=>p.startsWith('xn--'))||
    /\.(?:localhost|local|internal|lan|test|invalid|example|onion|home|arpa)$/.test(h)||
    /^(?:localhost|127\.|169\.254\.|10\.|192\.168\.)/.test(h)||
    ['bit.ly','tinyurl.com','t.co','goo.gl','is.gd','cutt.ly','rebrand.ly'].includes(h))return false;
  const path=decodeURIComponent(x.pathname);
  if(/\.(?:exe|msi|apk|bat|cmd|scr|ps1|dmg|js|vbs|jar|zip|rar)(?:$|\/)/i.test(path)||/[\x00-\x1f\x7f\\]/.test(path))return false;
  return true;
 }catch{return false}
}
export const indexedSource=e=>e.sources.find(s=>indexKinds.has(s.kind)&&basicPublicLink(s.url)&&typeof s.recruitmentSummary==='string'&&s.recruitmentSummary.trim().length>=12&&s.recruitmentSummary.length<=4000);
function eventRisk(e,old,asOf,indexed=false){
 const reasons=[],a=e.application;
 const indirect=indexed&&!old&&a.status==='unverified'&&a.checkedOn===null&&a.evidence===null;
 if(indexed&&(!e.sources.every(s=>basicPublicLink(s.url))||a.url!==null&&!basicPublicLink(a.url)))reasons.push('unsafe_public_link');
 if(indirect){
  if(!indexedSource(e)||!a.url||typeof e.location.venue!=='string'||!e.location.venue.trim()||
     !e.sources.some(s=>s.url===a.url))reasons.push('index_evidence_insufficient');
 }else{
  if(a.checkedOn!==asOf)reasons.push('verification_not_current');
  if(!e.sources.some(s=>officialKinds.has(s.kind)&&https(s.url))||!evidenceKinds.has(a.evidence)||e.sources.some(s=>!https(s.url))||a.url!==null&&!https(a.url))reasons.push('source_evidence_insufficient');
  if(!old&&!['open','waitlist','upcoming'].includes(a.status))reasons.push('new_event_not_recruiting');
 }
 if(!old&&!e.sessions.some(s=>isRecruitmentWindowSession(e,s,new Date(asOf+'T00:00:00+08:00'))))reasons.push('new_event_not_active');
 if(old){
  if(normalize(old.organizer)!==normalize(e.organizer)||normalize(old.name)!==normalize(e.name)||normalize(old.location.city)!==normalize(e.location.city))reasons.push('identity_changed');
  if(days(old.startsOn,e.startsOn)>14||days(old.endsOn,e.endsOn)>14)reasons.push('large_date_change');
  if(feeJump(old,e))reasons.push('large_fee_change');
  const cancelling=a.status==='cancelled'||e.sessions.some(s=>s.availability==='cancelled'&&!old.sessions.some(o=>o.id===s.id&&o.availability==='cancelled'));
  if(cancelling&&(a.evidence!=='organizer_status'||!e.sources.some(s=>s.kind==='organizer_announcement'&&https(s.url))))reasons.push('cancellation_evidence_insufficient');
 }
 return reasons;
}
// Read-only diagnostic entry point; merge and gate decisions remain in prepareIndexedRiskImport/riskGate.
export function indexedRiskReasons(e,old,asOf){return eventRisk(e,old,asOf,true)}
export function prepareRiskImport(base,candidate){return prepareRiskImportInternal(base,candidate,false)}
export function prepareBoundRetainedRiskImport(base,candidate){return prepareRiskImportInternal(base,candidate,true)}
export function prepareIndexedRiskImport(base,candidate){return prepareRiskImportInternal(base,candidate,true,true)}
function prepareRiskImportInternal(base,candidate,retained,indexed=false){
 (retained?validateRetainedLegacyBaseline:validateCandidate)(base,{allowEmpty:true});
 (indexed?validateIndexedCandidate:validateCandidate)(candidate);
 const prepare=indexed?prepareIndexedImport:retained?prepareBoundRetainedImport:prepareImport;
 const full=prepare(base,candidate),old=new Map(base.events.map(e=>[e.id,e])),applied=new Set(full.report.applied),isolated=new Map(full.report.held.map(x=>[x.id,[...x.reasons]]));
 for(const e of candidate.events){
  if(!applied.has(e.id))continue;
  const reasons=eventRisk(e,old.get(e.id),candidate.asOfDate,indexed);
  if(reasons.length)isolated.set(e.id,reasons);
 }
 const filtered={...candidate,events:candidate.events.filter(e=>!isolated.has(e.id))};
 // Keep the original candidate intact in storage. Selected events alone are merged.
 let result;
 while(filtered.events.length){
  result=prepare(base,filtered);
  if(!result.report.held.length)break;
  for(const h of result.report.held)isolated.set(h.id,h.reasons);
  filtered.events=filtered.events.filter(e=>!isolated.has(e.id));
  result=null;
 }
 if(!result)result={...full,proposed:structuredClone(base),proposedHash:digest(base),report:{...full.report,counts:{previous:base.events.length,candidate:0,added:0,missing:base.events.length,changed:0,rechecked:0,unchanged:0},added:[],changed:[],rechecked:[],unchanged:[],missing:base.events.map(e=>e.id),possibleIdChanges:[],retainedMissing:base.events.map(e=>e.id),applied:[],held:[],proposedCount:base.events.length}};
 const quarantined=[...isolated].map(([id,reasons])=>({id,reasons}));
 return {...result,candidateHash:full.candidateHash,report:{...result.report,riskPolicy:RISK_POLICY,originalCounts:full.report.counts,originalMissing:full.report.missing,quarantined}};
}
export function riskGate(base,receipt,now=new Date()){
 const {report:r,candidate}=receipt,reasons=[];
 if(r.riskPolicy!==RISK_POLICY)reasons.push('unknown_policy');
 if(r.held.length)reasons.push('remaining_conflict');
 if(!r.applied.length)reasons.push('no_safe_change');
 if(candidate.asOfDate!==todayTW(now))reasons.push('candidate_not_today');
 const active=publicSnapshot(base,now).events,missing=new Set(r.originalMissing||r.missing);
 if(active.filter(e=>missing.has(e.id)).length>Math.floor(active.length*.2))reasons.push('active_coverage_drop');
 if(digest(receipt.proposed.labels)!==digest(base.labels))reasons.push('label_change');
 if((r.quarantined?.length||0)>Math.max(3,Math.floor(candidate.events.length*.25)))reasons.push('excessive_quarantine');
 // Large changes require review even if each record appears plausible.
 const changed=r.counts.changed||0;
 if(active.length>=10&&changed>Math.max(10,Math.ceil(active.length*.5)))reasons.push('mass_change');
 return {eligible:reasons.length===0,reasons,policy:RISK_POLICY,quarantined:r.quarantined||[]};
}

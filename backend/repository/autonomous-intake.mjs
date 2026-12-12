// Bound v1.0 autonomous recruitment intake. Opt-in, separate from v1.1 review.
// Reuses existing receipt and publication RPCs; no new grants or database tables.
import {digest,validateCandidate,validateRetainedLegacyBaseline,validateBoundRetainedProposal,validateIndexedCandidate,validateIndexedProposal} from '../intake/engine.mjs';
import {prepareRiskImport,prepareBoundRetainedRiskImport,prepareIndexedRiskImport,indexedSource,basicPublicLink,riskGate,RISK_POLICY} from '../intake/risk-policy.mjs';
import {todayTW} from '../../public/data.js';
export const AUTONOMOUS_CONTRACT='risk-v1-bound-1';
export const RETAINED_AUTONOMOUS_CONTRACT='risk-v1-bound-2';
export const INDEXED_AUTONOMOUS_CONTRACT='risk-v1-bound-3';
const targets={'dev-preview':['preview','https://cfmheaxlhyelkedafmul.supabase.co'],'production':['production','https://fvdufmvoaiypgaxnuixz.supabase.co']};
export function autonomousContract(env){
 if(env.MARKET_AUTONOMOUS_CONTRACT===undefined||env.MARKET_AUTONOMOUS_CONTRACT===AUTONOMOUS_CONTRACT)return AUTONOMOUS_CONTRACT;
 if([RETAINED_AUTONOMOUS_CONTRACT,INDEXED_AUTONOMOUS_CONTRACT].includes(env.MARKET_AUTONOMOUS_CONTRACT)&&env.MARKET_AUTONOMOUS_TARGET==='dev-preview'&&env.VERCEL_ENV==='preview'&&env.SUPABASE_URL===targets['dev-preview'][1])return env.MARKET_AUTONOMOUS_CONTRACT;
 // Production bound-3 is explicitly opted in; bound-2 remains DEV-only.
 if(env.MARKET_AUTONOMOUS_CONTRACT===INDEXED_AUTONOMOUS_CONTRACT&&env.MARKET_AUTONOMOUS_PROD_BOUND3==='1'&&env.MARKET_AUTONOMOUS_TARGET==='production'&&env.VERCEL_ENV==='production'&&env.SUPABASE_URL===targets.production[1])return INDEXED_AUTONOMOUS_CONTRACT;
 return null;
}
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const version=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const same=(a,b)=>a&&b&&digest(a)===digest(b);
const official=new Set(['organizer_announcement','organizer_platform_listing','organizer_form']);
const supported=new Set(['organizer_status','platform_accepting_applications','form_accepting_responses']);
export function autonomousTarget(env,{write=true}={}){
 const target=env.MARKET_AUTONOMOUS_TARGET,t=Object.hasOwn(targets,target)?targets[target]:null;
 const active=env.MARKET_AUTONOMOUS_V10==='1'&&env.MARKET_REMOTE_INTAKE==='true'&&env.INTAKE_AUTO_PUBLISH==='true';
 const commissioning=env.MARKET_AUTONOMOUS_V10==='commission'&&env.INTAKE_AUTO_PUBLISH==='false';
 if(!autonomousContract(env)||(write?!active:!active&&!commissioning)||env.MARKET_DATA_BACKEND!=='supabase'||env.INTAKE_AUTO_POLICY!==RISK_POLICY||
    !t||env.VERCEL_ENV!==t[0]||env.SUPABASE_URL!==t[1])fail(503,'autonomous_intake_disabled');
 return target;
}
function baseline(bundle,contract){
 if(!bundle?.current||!version(bundle.versionId)||!version(bundle.epoch)||bundle.action!=='publish'||
    bundle.current.schemaVersion!=='1.0.0')fail(409,'autonomous_baseline_unavailable');
 try{(contract===INDEXED_AUTONOMOUS_CONTRACT?validateIndexedCandidate:contract===RETAINED_AUTONOMOUS_CONTRACT?validateRetainedLegacyBaseline:validateCandidate)(bundle.current,{allowEmpty:true})}catch{fail(409,'autonomous_baseline_invalid')}
 return {baseVersion:bundle.versionId,baseEpoch:bundle.epoch,baseHash:digest(bundle.current)};
}
export async function readAutonomousBase({env,rpc}){
 const target=autonomousTarget(env,{write:false}),contract=autonomousContract(env),bundle=await rpc('market_read_bundle'),binding=baseline(bundle,contract);
 return {contract,target,autonomyMode:env.MARKET_AUTONOMOUS_V10==='commission'?'commission':'active',...binding,snapshot:bundle.current};
}
function checkProof(envelope,result,now){
 const {candidate,evidence,binding}=envelope;
 if(evidence?.schema!=='market-days-source-proof-v1'||evidence.date!==candidate.asOfDate||
    evidence.baseHash!==binding.baseHash||evidence.candidateHash!==digest(candidate)||
    typeof evidence.runId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(evidence.runId)||
    !Array.isArray(evidence.observations)||evidence.observations.length>5000)fail(422,'autonomous_evidence_contract');
 const observations=new Map();
 for(const o of evidence.observations){
  if(!o||typeof o.id!=='string'||observations.has(o.id))fail(422,'autonomous_duplicate_evidence');
  observations.set(o.id,o);
 }
 const events=new Map(candidate.events.map(e=>[e.id,e]));
 for(const id of result.report.applied){
  const e=events.get(id),o=observations.get(id),a=e?.application,t=new Date(o?.checkedAt);
  if(envelope.contract===INDEXED_AUTONOMOUS_CONTRACT){
   const links=new Set([...e.sources.map(s=>s.url),...(a.url?[a.url]:[])]);
   if(!o||!Array.isArray(o.linkChecks)||o.linkChecks.length!==links.size||
      new Set(o.linkChecks.map(l=>l?.url)).size!==links.size||
      o.linkChecks.some(l=>!l||!links.has(l.url)||l.result!=='basic_pass'||!basicPublicLink(l.url)))fail(422,'autonomous_basic_link_review_missing');
   if(a.status==='unverified'&&a.checkedOn===null){
    const source=indexedSource(e),observed=new Date(o.observedAt);
    if(!source||o.directVerified!==false||o.checkedAt!==null||o.status!=='unverified'||o.evidence!==null||
       !['public_index','public_listing','organizer_page'].includes(o.sourceMethod)||
       typeof o.observedAt!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(o.observedAt)||
       !Number.isFinite(+observed)||+observed>+now||todayTW(observed)!==candidate.asOfDate||
       !e.sources.some(s=>['organizer_announcement','organizer_platform_listing','organizer_form','public_recruitment_listing'].includes(s.kind)&&s.url===o.url&&s.recruitmentSummary===o.facts&&typeof o.facts==='string'&&o.facts.trim().length>=12&&o.facts.length<=4000))
     fail(422,'autonomous_index_evidence_missing');
    continue;
   }
  }
  // These are verified assertions in the research handoff, not independent
  // server-side scraping. Only directly checked, same-day recruitment may pass.
  if(!a||!o||o.directVerified!==true||typeof o.checkedAt!=='string'||
     !/(?:Z|[+-]\d{2}:\d{2})$/.test(o.checkedAt)||!Number.isFinite(+t)||+t>+now||
     todayTW(t)!==candidate.asOfDate||a.checkedOn!==candidate.asOfDate||
     !supported.has(a.evidence)||o.evidence!==a.evidence||o.status!==a.status||
     typeof o.facts!=='string'||!o.facts.trim()||o.facts.length>4000||
     !e.sources.some(s=>official.has(s.kind)&&s.url===o.url))fail(422,'autonomous_applied_evidence_missing');
 }
}
function receiptMatches(r,id,mark,contract){
 return r?.id===id&&r.mode==='automatic'&&r.summary?.autonomousContract===contract&&
  same(r.summary.binding,mark)&&r.baseVersion===mark.baseVersion&&r.baseEpoch===mark.baseEpoch&&
  r.candidateHash===mark.candidateHash&&hash(r.proposalHash)&&r.summary.proposalHash===r.proposalHash;
}
const stateResponse=(r,extra={})=>({id:r.id,state:r.state,mode:'automatic',summary:r.summary,
 published:r.state==='published',...extra});
export async function runAutonomousIntake({envelope,env,rpc,now}){
 const target=autonomousTarget(env);
 const {contract,binding,candidate,evidence}=envelope??{};
 if(contract!==autonomousContract(env)||!version(binding?.baseVersion)||!version(binding?.baseEpoch)||
    !hash(binding?.baseHash)||candidate?.schemaVersion!=='1.0.0'||!evidence)fail(422,'autonomous_contract_required');
 try{(contract===INDEXED_AUTONOMOUS_CONTRACT?validateIndexedCandidate:validateCandidate)(candidate)}catch{fail(422,'autonomous_candidate_invalid')}
 if(evidence.schema!=='market-days-source-proof-v1'||evidence.date!==candidate.asOfDate||
    evidence.baseHash!==binding.baseHash||evidence.candidateHash!==digest(candidate))fail(422,'autonomous_evidence_contract');
 const mark={target,baseVersion:binding.baseVersion,baseEpoch:binding.baseEpoch,baseHash:binding.baseHash,
   candidateHash:digest(candidate),evidenceHash:digest(evidence)};
 // A sender can compute the ID before POST. Evidence mismatch for the same
 // candidate/base is a conflict, never a second receipt.
 const id=digest([contract,target,mark.baseVersion,mark.baseEpoch,mark.baseHash,mark.candidateHash]);
 // Never create a second receipt for the same delivery under a different revision.
 for(const prior of contract===INDEXED_AUTONOMOUS_CONTRACT?[AUTONOMOUS_CONTRACT,RETAINED_AUTONOMOUS_CONTRACT]:contract===RETAINED_AUTONOMOUS_CONTRACT?[AUTONOMOUS_CONTRACT]:[]){
  const priorId=digest([prior,target,mark.baseVersion,mark.baseEpoch,mark.baseHash,mark.candidateHash]);
  if(await rpc('market_receipt',{rid:priorId,include_payload:false}))fail(409,'autonomous_prior_contract_receipt');
 }
 const existing=await rpc('market_receipt',{rid:id,include_payload:false});
 if(existing&&!receiptMatches(existing,id,mark,contract))fail(409,'autonomous_receipt_binding_mismatch');
 if(existing&&['published','rejected','expired','stale'].includes(existing.state))return {status:200,body:stateResponse(existing,{duplicate:true})};
 if(existing&&existing.state!=='pending_review')fail(409,'autonomous_receipt_state_unknown');
 if(candidate.asOfDate!==todayTW(now))fail(409,'autonomous_candidate_not_today');
 const bundle=await rpc('market_read_bundle'),actual=baseline(bundle,contract);
 if(!same(actual,{baseVersion:mark.baseVersion,baseEpoch:mark.baseEpoch,baseHash:mark.baseHash}))fail(409,'autonomous_stale_base');
 let result;
 try{result=(contract===INDEXED_AUTONOMOUS_CONTRACT?prepareIndexedRiskImport:contract===RETAINED_AUTONOMOUS_CONTRACT?prepareBoundRetainedRiskImport:prepareRiskImport)(bundle.current,candidate);
  if(contract===INDEXED_AUTONOMOUS_CONTRACT)validateIndexedProposal(bundle.current,result.proposed);
  else if(contract===RETAINED_AUTONOMOUS_CONTRACT)validateBoundRetainedProposal(bundle.current,result.proposed)
 }catch{fail(422,'autonomous_candidate_invalid')}
 checkProof(envelope,result,now);
 const gate=riskGate(bundle.current,{...result,candidate},now);
 // Initial autonomy is more conservative than risk-v1: a quarantined record
 // stops the batch. Retain the private original handoff for review.
 if(!gate.eligible||gate.quarantined?.length||result.report.held.length){
  if(existing)fail(409,'autonomous_pending_requires_review');
  const noChange=gate.reasons.length===1&&gate.reasons[0]==='no_safe_change'&&
   !gate.quarantined?.length&&!result.report.held.length;
  return {status:200,body:{id:null,state:noChange?'no_change':'blocked',mode:'automatic',
   published:false,writes:false,summary:{autonomousContract:contract,binding:mark,autoGate:gate}}};
 }
 if(existing&&existing.proposalHash!==result.proposedHash)fail(409,'autonomous_proposal_changed');
 const summary={autonomousContract:contract,binding:mark,proposalHash:result.proposedHash,
   policy:RISK_POLICY,autoGate:gate,counts:result.report.counts,appliedCount:result.report.applied.length};
 const report={...result.report,autonomousContract:contract,binding:mark};
 if(!existing){
  const received=await rpc('market_receive',{rid:id,chash:mark.candidateHash,phash:result.proposedHash,
   bver:mark.baseVersion,bepoch:mark.baseEpoch,mode_name:'automatic',candidate_doc:candidate,
   proposal_doc:result.proposed,review_doc:report,summary_doc:summary});
  if(received?.id!==id||received.mode!=='automatic'||!same(received.summary,summary))fail(503,'autonomous_receipt_unconfirmed');
 }
 // Re-read authoritative receipt, including after a concurrent matching send.
 const receipt=await rpc('market_receipt',{rid:id,include_payload:false});
 if(!receiptMatches(receipt,id,mark,contract)||receipt.proposalHash!==result.proposedHash)fail(503,'autonomous_receipt_unconfirmed');
 if(receipt.state==='published')return {status:200,body:stateResponse(receipt,{duplicate:true})};
 if(receipt.state!=='pending_review')return {status:200,body:stateResponse(receipt,{duplicate:true})};
 try{
  const decision=await rpc('market_decide',{rid:id,decision:'publish',actor_name:'automatic',
   reason_text:contract===INDEXED_AUTONOMOUS_CONTRACT?'符合當日來源索引／直接證據及既有風險規則':'符合當日來源證據及既有風險規則',verified_hash:result.proposedHash});
  if(!receiptMatches(decision,id,mark,contract)||decision.state!=='published')fail(503,'autonomous_publication_unconfirmed');
  return {status:existing?200:201,body:stateResponse(decision,{duplicate:!!existing})};
 }catch{
  // Never imply the write did not happen. The next execution polls the
  // deterministic receipt before considering another publication attempt.
  return {status:200,body:stateResponse(receipt,{publicationUnconfirmed:true})};
 }
}

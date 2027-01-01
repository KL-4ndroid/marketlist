import {changedPaths,digest,validateCandidate,validateIndexedCandidate,validateRetainedLegacyBaseline} from './engine.mjs';
import {indexedRiskReasons,prepareIndexedRiskImport,riskGate} from './risk-policy.mjs';
import {todayTW} from '../../public/data.js';

const messageOf=e=>e instanceof Error?e.message:String(e);
const attempt=fn=>{try{return {ok:true,value:fn()}}catch(e){return {ok:false,error:messageOf(e)}}};
const projectionField=path=>/^sources\[\d+\]\.recruitmentSummary$/.test(path);

// Pure read-only preflight. An exact base is the authenticated market_read_bundle.current snapshot.
// public-projection mode can diagnose public fields and new records, but cannot prove hidden evidence fields.
export function preflightIndexedCandidate({base,candidate,now=new Date(),baseMode='exact'}={}){
 if(!['exact','public-projection'].includes(baseMode))throw Error('baseMode must be exact or public-projection');
 const strict=attempt(()=>validateCandidate(candidate));
 const indexed=attempt(()=>validateIndexedCandidate(candidate));
 const baseChecked=attempt(()=>validateRetainedLegacyBaseline(base,{allowEmpty:true}));
 const report={readOnly:true,writes:false,baseMode,candidateAsOfDate:candidate?.asOfDate,todayTaipei:todayTW(now),validation:{strict:{ok:strict.ok,...(strict.ok?{}:{error:strict.error})},indexed:{ok:indexed.ok,...(indexed.ok?{}:{error:indexed.error})},base:{ok:baseChecked.ok,...(baseChecked.ok?{}:{error:baseChecked.error})}},blockers:[],projectionWarnings:[],downstream:null,riskGate:null,status:'invalid'};
 if(!baseChecked.ok||!indexed.ok)return report;

 const oldById=new Map(base.events.map(e=>[e.id,e]));
 for(const e of candidate.events){
  const old=oldById.get(e.id);if(!old||e.application.checkedOn!==null||digest(old)===digest(e))continue;
  const paths=changedPaths(old,e),projectionOnly=baseMode==='public-projection'&&old.application.checkedOn===null&&paths.length>0&&paths.every(projectionField);
  const item={id:e.id,name:e.name,code:'indexed_existing_unknown_changed',classification:old.application.checkedOn===null?'existing_unknown_changed':'verified_downgraded_to_unknown',paths,...(projectionOnly?{projectionOnly:true}:{})};
  (projectionOnly?report.projectionWarnings:report.blockers).push(item);
 }

 // Exact mode checks the user's repaired shape: immutable unknown records are restored first.
 // Public projection checks downstream risk on new IDs using candidate copies for existing IDs because
 // the public API deliberately strips recruitmentSummary. It never claims the result is upload-ready.
 let diagnosticBase=base,diagnosticCandidate=structuredClone(candidate);
 if(baseMode==='exact'){
  diagnosticCandidate.events=diagnosticCandidate.events.map(e=>{const old=oldById.get(e.id);return old&&e.application.checkedOn===null?structuredClone(old):e});
 }else{
  const candidateById=new Map(candidate.events.map(e=>[e.id,e]));
  diagnosticBase={...base,events:base.events.map(old=>candidateById.has(old.id)?structuredClone(candidateById.get(old.id)):old)};
 }
 const originalAttempt=baseMode==='exact'?attempt(()=>prepareIndexedRiskImport(base,candidate)):null;
 report.enginePreview=originalAttempt?(originalAttempt.ok?{ok:true}:{ok:false,error:originalAttempt.error}):{ok:null,reason:'public projection cannot reproduce private evidence digests'};
 report.newEventRisk=candidate.events.filter(e=>!oldById.has(e.id)).map(e=>({id:e.id,name:e.name,reasons:indexedRiskReasons(e,undefined,candidate.asOfDate)}));
 const prepared=attempt(()=>prepareIndexedRiskImport(diagnosticBase,diagnosticCandidate));
 if(prepared.ok){
  const gate=riskGate(diagnosticBase,{...prepared.value,candidate:diagnosticCandidate},now);
  report.riskGate={eligible:gate.eligible,reasons:gate.reasons};
  const applied=new Set(prepared.value.report.applied||[]),quarantined=new Map((prepared.value.report.quarantined||[]).map(x=>[x.id,x.reasons]));
  report.downstream={approximate:baseMode==='public-projection',applied:[...applied],held:prepared.value.report.held||[],quarantined:prepared.value.report.quarantined||[],counts:prepared.value.report.counts,newEvents:candidate.events.filter(e=>!oldById.has(e.id)).map(e=>{const reasons=quarantined.get(e.id)||[];return {id:e.id,name:e.name,outcome:applied.has(e.id)?'safe':reasons.length?'quarantined':'not_applied',reasons}})};
 }else report.downstream={error:prepared.error};

 const available=prepared.ok?(prepared.value.report.applied||[]).length:0;
 report.status=report.blockers.length?'blocked':baseMode==='public-projection'&&report.projectionWarnings.length?'needs-exact-base':!prepared.ok?'blocked':report.riskGate.eligible?'automatic-eligible':available?'manual-review-only':'no-safe-change';
 report.manualReviewPossible=baseMode==='exact'&&!report.blockers.length&&available>0;
 return report;
}

export function formatPreflight(report,{verbose=false}={}){
 const brief=list=>{const p=list?.paths||[];return p.length>4?p.slice(0,4).join(', ')+' (+'+(p.length-4)+' more)':p.join(', ')};
 const lines=['Indexed candidate preflight (read-only)', 'Candidate '+report.candidateAsOfDate+' · today '+report.todayTaipei+' · base '+report.baseMode,
  'Strict validator: '+(report.validation.strict.ok?'PASS':'FAIL - '+report.validation.strict.error),
  'Indexed validator: '+(report.validation.indexed.ok?'PASS':'FAIL - '+report.validation.indexed.error),
  'Status: '+report.status];
 if(report.blockers.length){const kinds=Object.entries(report.blockers.reduce((a,b)=>{(a[b.classification||b.code]??=[]).push(b);return a},{}));lines.push('','Merge blockers ('+report.blockers.length+'): '+kinds.map(([k,v])=>k+' '+v.length).join(' · '));for(const b of (verbose?report.blockers:report.blockers.slice(0,12)))lines.push('- '+b.id+' '+b.name+' · '+b.code+' · '+(b.classification||'')+' · '+brief(b));if(!verbose&&report.blockers.length>12)lines.push('  …另有 '+(report.blockers.length-12)+' 筆；使用 --verbose 或 --json 查看全部。');}
 if(report.projectionWarnings.length){lines.push('','Projection-dependent differences ('+report.projectionWarnings.length+'):');for(const b of (verbose?report.projectionWarnings:report.projectionWarnings.slice(0,5)))lines.push('- '+b.id+' · '+brief(b));if(!verbose&&report.projectionWarnings.length>5)lines.push('  …另有 '+(report.projectionWarnings.length-5)+' 筆。');lines.push('  Public API strips these source fields; rerun with an exact authenticated base before judging them.');}
 if(report.downstream?.newEvents){lines.push('','New records after restoring immutable unknowns:');for(const e of report.downstream.newEvents)lines.push('- '+e.id+' '+e.name+' · '+e.outcome+(e.reasons.length?' · '+e.reasons.join(', '):''));lines.push('Counts: '+JSON.stringify(report.downstream.counts));}
 if(report.enginePreview?.error)lines.push('','Actual indexed merge error: '+report.enginePreview.error);
 if(report.riskGate)lines.push('Risk gate: '+JSON.stringify(report.riskGate));
 if(report.baseMode==='public-projection')lines.push('','This public diagnostic is not upload-ready proof; private recruitmentSummary fields require an exact base.');
 return lines.join('\n');
}

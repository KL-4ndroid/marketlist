// Offline preflight using unmodified repository modules. Never performs network I/O.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {validateCandidate,digest} from '../../backend/intake/engine.mjs';
import {prepareRiskImport,riskGate,RISK_REVISION} from '../../backend/intake/risk-policy.mjs';
import {todayTW,publicSnapshot} from '../../public/data.js';
export const SHA=b=>createHash('sha256').update(b).digest('hex');
const requireOk=(b,c)=>{if(!b)throw Error(c)};
export function previewOrigin(value){
 const url=new URL(value);
 requireOk(/^https:\/\/marketlist-[a-z0-9]+-milubanban\.vercel\.app$/.test(url.origin)&&
  !url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash,'DEV_PREVIEW_REQUIRED');
 return url.origin;
}
export function prepare({base,candidateBytes,evidenceBytes,summary,origin,now=new Date()}){
 const dev=previewOrigin(origin);
 requireOk(summary?.senderTarget==='dev-preview'&&summary.intakeRevision===RISK_REVISION,'DEV_POLICY_MISMATCH');
 const day=todayTW(now);requireOk(candidateBytes.length>0&&candidateBytes.length<=4*1024*1024&&evidenceBytes.length<=4*1024*1024,'SIZE_LIMIT');
 const candidate=JSON.parse(candidateBytes),evidence=JSON.parse(evidenceBytes);validateCandidate(base);validateCandidate(candidate);
 requireOk(summary?.versionHash===digest(base)&&summary.asOfDate===base.asOfDate,'BASE_NOT_CURRENT_FULL_SNAPSHOT');
 requireOk(candidate.asOfDate===day,'CANDIDATE_NOT_TODAY');
 const result=prepareRiskImport(base,candidate),gate=riskGate(base,{...result,candidate},now);
 requireOk(gate.eligible,'RISK_BLOCKED:'+gate.reasons.join(','));
 requireOk(evidence.schema==='market-days-source-proof-v1'&&evidence.date===day&&Array.isArray(evidence.observations),'EVIDENCE_CONTRACT');
 const byId=new Map(candidate.events.map(e=>[e.id,e])), supported=new Set();
 for(const o of evidence.observations){
  const e=byId.get(o?.id);
  if(!e||!result.report.applied.includes(e.id))continue;
  requireOk(!supported.has(e.id),'DUPLICATE_SOURCE_EVIDENCE');
  const {application:a}=e;
  if(a.checkedOn===null){
   requireOk(o.directVerified===false&&o.checkedAt===null&&o.status==='unverified'&&o.evidence===null&&
    e.sources.some(s=>s.url===o.url&&s.recruitmentSummary&&s.recruitmentSummary===o.facts),'INDEX_EVIDENCE_MISMATCH');
  }else{
   const t=new Date(o.checkedAt);
   requireOk(o.directVerified===true&&typeof o.checkedAt==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(o.checkedAt)&&
    Number.isFinite(+t)&&+t<=+now&&todayTW(t)===day&&a.checkedOn===day&&o.status===a.status&&o.evidence===a.evidence&&
    typeof o.facts==='string'&&o.facts.trim()&&e.sources.some(s=>s.url===o.url),'DIRECT_EVIDENCE_MISMATCH');
  }
  supported.add(e.id);
 }
 requireOk(result.report.applied.every(id=>supported.has(id)),'APPLIED_EVIDENCE_MISSING');
 const report={schema:'market-days-worker-preflight-v1',date:day,origin:dev,revision:RISK_REVISION,policy:'risk-v1',eligible:true,baseHash:digest(base),candidateSha256:SHA(candidateBytes),evidenceSha256:SHA(evidenceBytes),candidateHash:digest(candidate),proposedHash:result.proposedHash,supportedCount:supported.size,appliedCount:result.report.applied.length,quarantined:gate.quarantined.length,checkedAt:now.toISOString()};
 const reportBytes=Buffer.from(JSON.stringify(report,null,2)+'\n');
 const manifest={schema:'market-days-dev-ready-v1',date:day,origin:dev,revision:RISK_REVISION,baseHash:report.baseHash,candidateSha256:report.candidateSha256,evidenceSha256:report.evidenceSha256,reportSha256:SHA(reportBytes),proposedHash:report.proposedHash};
 return {report,reportBytes,manifest};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{
 const [baseFile,candidateFile,evidenceFile,summaryFile,out]=process.argv.slice(2);requireOk(out&&summaryFile,'USAGE: node prepare-ready.mjs BASE CANDIDATE EVIDENCE DEV_SUMMARY NEW_OUTPUT_DIR');
 const candidateBytes=readFileSync(candidateFile),evidenceBytes=readFileSync(evidenceFile);const {report,reportBytes,manifest}=prepare({base:JSON.parse(readFileSync(baseFile)),candidateBytes,evidenceBytes,summary:JSON.parse(readFileSync(summaryFile)),origin:process.env.MARKET_DEV_PREVIEW_ORIGIN});
 mkdirSync(out);const d=report.date;for(const [name,b] of [[`candidate-${d}.json`,candidateBytes],[`evidence-${d}.json`,evidenceBytes],[`preflight-${d}.json`,reportBytes],[`READY-${d}.json`,JSON.stringify(manifest,null,2)+'\n']])writeFileSync(join(out,name),b,{flag:'wx'});
 console.log(JSON.stringify({outcome:'READY_LOCAL_ONLY',date:d,appliedCount:report.appliedCount,supportedCount:report.supportedCount}));
}catch(e){console.error(String(e.message).split('\n')[0]);process.exitCode=1}}

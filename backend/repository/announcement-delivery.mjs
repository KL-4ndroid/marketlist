import {prepareAnnouncementDraft} from '../intake/announcement-draft.mjs';
import {verifyRetainedBaseline,prepareRetainedAnnouncementDraft} from '../intake/retained-announcement-draft.mjs';
import {validateCandidate} from '../intake/engine.mjs';
import {validateAnnouncementSnapshot} from '../intake/announcement-review.mjs';

// A review-only delivery path, deliberately restricted to the existing DEV project.
export const ANNOUNCEMENT_PREVIEW='announcement-v1.1';
export const RETAINED_REVIEW_PREVIEW='announcement-v1.1-retained-review';
const DEV_ORIGIN='https://cfmheaxlhyelkedafmul.supabase.co';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const version=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
export function isAnnouncementDelivery(candidate,previewHeader){
 return candidate?.schemaVersion==='1.1.0'||previewHeader!==undefined;
}
export async function previewAnnouncementDelivery({candidate,previewHeader,env,rpc,now=new Date()}){
 // Never allow an explicit preview request to fall through to ordinary legacy intake.
 if(![ANNOUNCEMENT_PREVIEW,RETAINED_REVIEW_PREVIEW].includes(previewHeader)||candidate?.schemaVersion!=='1.1.0')fail(422,'announcement_preview_contract_required');
 if(env.MARKET_ANNOUNCEMENT_PREFLIGHT!=='1'||env.VERCEL_ENV!=='preview'||env.SUPABASE_URL!==DEV_ORIGIN)fail(503,'announcement_preview_disabled');
 const bundle=await rpc('market_read_bundle');
 if(!bundle?.current||!version(bundle.versionId)||!version(bundle.epoch)||!['publish','rollback'].includes(bundle.action))fail(409,'announcement_baseline_unavailable');
 if(previewHeader===RETAINED_REVIEW_PREVIEW){
  try{verifyRetainedBaseline(bundle)}catch{fail(409,'retained_baseline_binding_mismatch')}
  let p;try{p=prepareRetainedAnnouncementDraft(bundle,candidate,now)}catch{fail(422,'announcement_candidate_invalid')}
  return {mode:'preview',outcome:'review_only',schemaVersion:'1.1.0',writes:false,published:false,receipt:null,stageEligible:false,reviewReady:p.reviewReady,blockers:p.blockers,counts:{applied:p.applied.length,held:p.held.length,retainedMissing:p.retainedMissing.length,retained:p.retained.length},confirmation:null,reviewBinding:{baseVersion:p.baseVersion,baseEpoch:p.baseEpoch,baseHash:p.baseHash,candidateHash:p.candidateHash,proposalHash:p.proposalHash}};
 }
 // A broken published baseline requires operator review, not sender retries.
 try{if(bundle.current.schemaVersion==='1.0.0')validateCandidate(bundle.current,{allowEmpty:true});else validateAnnouncementSnapshot(bundle.current,validateCandidate,{allowEmpty:true})}catch{fail(409,'announcement_baseline_invalid')}
 let p;try{p=prepareAnnouncementDraft(bundle.current,candidate,now)}catch{fail(422,'announcement_candidate_invalid')}
 // A successful response is not a persistent receipt or approval. No raw JSON, secrets or private notes.
 return {mode:'preview',outcome:'review_only',schemaVersion:'1.1.0',writes:false,published:false,receipt:null,stageEligible:p.stageEligible,blockers:p.blockers,counts:{applied:p.applied.length,held:p.held.length,retainedMissing:p.retainedMissing.length},confirmation:{baseVersion:bundle.versionId,baseEpoch:bundle.epoch,baseHash:p.baseHash,candidateHash:p.candidateHash,proposalHash:p.proposalHash}};
}

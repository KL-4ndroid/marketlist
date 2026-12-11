import {digest,validateCandidate,validateRetainedLegacyBaseline} from './engine.mjs';
import {previewBaselineMigration} from './baseline-migration-review.mjs';
import {validateAnnouncementSnapshot} from './announcement-review.mjs';
import {prepareAnnouncementDraft} from './announcement-draft.mjs';
import {DEV_RETAINED_BASE,retainedReviewInputs,finishRetainedReview} from './retained-review-policy.mjs';
import {todayTW,isPublicSession} from '../../public/data.js';

// Internal operator preview only. HTTP callers always use the pinned manifest.
export function verifyRetainedBaseline(bundle,approved=DEV_RETAINED_BASE){
 if(bundle?.action!=='publish'||bundle.versionId!==approved.versionId||bundle.epoch!==approved.epoch)throw Error('retained review: baseline version or epoch mismatch');
 let p;
 if(approved.schemaVersion==='1.1.0'){
  if(digest(bundle.current)!==approved.baseHash)throw Error('baseline hash mismatch');
  validateAnnouncementSnapshot(bundle.current,validateRetainedLegacyBaseline);
  const retained=bundle.current.events.filter(e=>e.application.status!=='announced'&&e.application.checkedOn===null)
   .map(e=>({id:e.id,eventHash:digest(e),sessionCount:e.sessions.length}));
  p={retained};
 }else{
  p=previewBaselineMigration(bundle.current,approved.baseHash);
 }
 const manifest=Object.fromEntries(p.retained.map(e=>[e.id,e.eventHash]));
 if(digest(manifest)!==digest(approved.retained))throw Error('retained review: historical manifest mismatch');
 return p;
}
export function prepareRetainedAnnouncementDraft(bundle,candidate,now=new Date(),approved=DEV_RETAINED_BASE){
 verifyRetainedBaseline(bundle,approved);
 // Validate the complete incoming document BEFORE excluding any held records.
 validateAnnouncementSnapshot(candidate,validateCandidate);
 if(candidate.asOfDate!==todayTW(now))throw Error('candidate must be checked today');
 const input=retainedReviewInputs(bundle,candidate,approved);
 const strictPlan=input.strictCandidate.events.length?prepareAnnouncementDraft(input.strictBase,input.strictCandidate,now):null;
 const result=finishRetainedReview(input,strictPlan,e=>e.sessions.some(s=>isPublicSession(e,s,now)));
 validateAnnouncementSnapshot(result.proposed,validateRetainedLegacyBaseline);
 for(const e of result.proposed.events.filter(e=>e.application.status!=='announced'&&e.application.checkedOn===null)){
  if(!Object.hasOwn(approved.retained,e.id)||digest(e)!==approved.retained[e.id])throw Error('retained review: unexpected unknown in merged proposal');
 }
 return {...result,baseVersion:bundle.versionId,baseEpoch:bundle.epoch};
}

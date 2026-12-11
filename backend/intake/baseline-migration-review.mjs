import {digest,validateCandidate,validateRetainedLegacyBaseline} from './engine.mjs';
import {migrateAnnouncementBase,validateAnnouncementSnapshot} from './announcement-review.mjs';

// Operator review only. This is NOT an intake validator, publication or staging authorization.
export function previewBaselineMigration(base,expectedHash){
 if(!/^[a-f0-9]{64}$/.test(expectedHash||'')||digest(base)!==expectedHash)throw Error('baseline hash mismatch');
 validateRetainedLegacyBaseline(base);
 const retained=base.events.filter(e=>e.application.checkedOn===null).map(e=>({id:e.id,eventHash:digest(e),sessionCount:e.sessions.length}));
 const proposed=migrateAnnouncementBase(base,validateRetainedLegacyBaseline);
 validateAnnouncementSnapshot(proposed,validateRetainedLegacyBaseline);
 if(digest(proposed.events)!==digest(base.events)||proposed.asOfDate!==base.asOfDate||digest(proposed.coverage)!==digest(base.coverage))throw Error('historical content changed');
 // Historical records remain unverified; no synthetic check date or evidence.
 const blockers=['versioned_retained_unknown_contract_requires_approval','release_gate_not_enabled'];
 return {policy:'retained-unknown-migration-review-v1',baseHash:expectedHash,proposalHash:digest(proposed),retained,eventCount:base.events.length,sessionCount:base.events.reduce((n,e)=>n+e.sessions.length,0),blockers,stageEligible:false,publishable:false,writes:false,proposed};
}

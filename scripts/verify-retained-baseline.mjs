// Offline verification only. Keep the approved JSON outside the repo and public build.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {digest} from '../backend/intake/engine.mjs';
import {prepareRetainedAnnouncementDraft,verifyRetainedBaseline} from '../backend/intake/retained-announcement-draft.mjs';
import {DEV_RETAINED_BASE} from '../backend/intake/retained-review-policy.mjs';
import {previewAnnouncementDelivery,RETAINED_REVIEW_PREVIEW,ANNOUNCEMENT_PREVIEW} from '../backend/repository/announcement-delivery.mjs';
const file=process.argv[2];
if(!file)throw Error('Usage: node scripts/verify-retained-baseline.mjs /private/path/approved-base.json');
const base=JSON.parse(readFileSync(file,'utf8'));
const bundle={current:base,versionId:DEV_RETAINED_BASE.versionId,epoch:DEV_RETAINED_BASE.epoch,action:'publish'};
const migration=verifyRetainedBaseline(bundle);
assert.equal(migration.eventCount,42);assert.equal(migration.sessionCount,117);assert.equal(migration.retained.length,7);assert.equal(migration.retained.reduce((n,e)=>n+e.sessionCount,0),19);
const candidate=structuredClone(migration.proposed);
// Fixed historical reproduction date, not a new research or verification date.
candidate.asOfDate='2026-12-11';candidate.events=candidate.events.filter(e=>e.application.checkedOn!==null);
const now=new Date('2026-12-11T12:00:00+08:00'),env={MARKET_ANNOUNCEMENT_PREFLIGHT:'1',VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co'};
let calls=[];const rpc=async name=>{calls.push(name);assert.equal(name,'market_read_bundle');return bundle};
const check=await previewAnnouncementDelivery({candidate,previewHeader:RETAINED_REVIEW_PREVIEW,env,rpc,now});
assert.deepEqual(calls,['market_read_bundle']);assert.equal(check.reviewReady,false);assert.equal(check.writes,false);assert.equal(check.published,false);assert.equal(check.stageEligible,false);assert.equal(check.confirmation,null);assert.equal(check.receipt,null);assert.ok(check.blockers.includes('no_safe_change'));
const p=prepareRetainedAnnouncementDraft(bundle,candidate,now);assert.equal(digest(p.proposed.events),digest(base.events));assert.equal(p.proposed.coverage.eventCount,42);assert.equal(p.proposed.coverage.sessionDateCount,117);
console.log('PASS actual private baseline: 42 events / 117 sessions / 7 retained events / 19 retained sessions; unchanged event content; no fabricated verification.');console.log('PASS real delivery module, mocked read-only RPC: '+JSON.stringify({outcome:check.outcome,reviewReady:check.reviewReady,blockers:check.blockers,counts:check.counts,confirmation:check.confirmation,writes:check.writes,published:check.published}));
await assert.rejects(previewAnnouncementDelivery({candidate,previewHeader:ANNOUNCEMENT_PREVIEW,env,rpc,now}),{status:409,message:'announcement_baseline_invalid'});console.log('PASS ordinary strict preview remains 409');
await assert.rejects(previewAnnouncementDelivery({candidate,previewHeader:RETAINED_REVIEW_PREVIEW,env,rpc:async()=>({...bundle,epoch:'12'}),now}),{status:409,message:'retained_baseline_binding_mismatch'});console.log('PASS stale epoch 409');
const before=calls.length;await assert.rejects(previewAnnouncementDelivery({candidate,previewHeader:RETAINED_REVIEW_PREVIEW,env:{...env,VERCEL_ENV:'production'},rpc,now}),{status:503});assert.equal(calls.length,before);console.log('PASS production refused before RPC');
const invalid=structuredClone(candidate);invalid.events.push(structuredClone(base.events.find(e=>e.application.checkedOn===null)));await assert.rejects(previewAnnouncementDelivery({candidate:invalid,previewHeader:RETAINED_REVIEW_PREVIEW,env,rpc,now}),{status:422});console.log('PASS copied historical unknown candidate rejected 422');
console.log('All checks are local; no HTTP POST, no DB write, no publication.');

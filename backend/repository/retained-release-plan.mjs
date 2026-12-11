import { digest } from '../intake/engine.mjs';
import { prepareRetainedAnnouncementDraft } from '../intake/retained-announcement-draft.mjs';
import { DEV_RETAINED_BASE } from '../intake/retained-review-policy.mjs';

// Operator candidate only. No credentials, HTTP route or implicit database connection.
export function planRetainedRelease(bundle, binding, candidate, now = new Date(), approvedOrigin = DEV_RETAINED_BASE) {
 const { versionId, epoch, baseHash, original, retained } = binding;
 if (!original || digest(original.retained ?? {}) !== digest(retained) ||
     !['versionId','epoch','baseHash'].every(key => original[key] === approvedOrigin[key]) ||
     digest(retained) !== digest(approvedOrigin.retained)) {
  throw Error('unknown retained provenance');
 }
 const plan = prepareRetainedAnnouncementDraft(bundle, candidate, now, {
  versionId, epoch, baseHash, retained, schemaVersion: bundle.current.schemaVersion
 });
 const proposed = structuredClone(plan.proposed);
 proposed.coverage.notes = '未重新收錄的活動保留原始查核狀態與日期。涵蓋範圍以實際公開資料為準。';
 const proposalHash = digest(proposed);
 const confirmation = { baseVersion: versionId, baseEpoch: epoch, baseHash, candidateHash: plan.candidateHash, proposalHash };
 return { ...plan, proposed, proposalHash, confirmation, retention: original };
}

export async function stageRetainedRelease({ query, candidate, now = new Date(), approvedOrigin = DEV_RETAINED_BASE, confirmation }) {
 if (typeof query !== 'function') throw Error('trusted isolated operator query required');
 const { rows } = await query(`
  select p.payload as current, p.version_id::text as "versionId", h.id::text as epoch, h.action,
   a.content_sha256 as "baseHash", a.event_hashes as retained,
   jsonb_build_object('versionId',a.original_version_id::text,'epoch',a.original_epoch::text,
    'baseHash',a.original_sha256,'retained',a.event_hashes) as original
  from public.market_snapshot p
  join market_private.publication_history h on h.id=(select max(id) from market_private.publication_history)
   and h.version_id=p.version_id
  join market_private.announcement_retention_bindings a on a.version_id=p.version_id and a.publication_epoch=h.id
  where p.singleton
 `);
 if (rows.length !== 1) throw Error('trusted retention binding unavailable');
 const binding = rows[0];
 const plan = planRetainedRelease(binding, binding, candidate, now, approvedOrigin);
 // Merely computing the plan never grants staging. The operator must confirm
 // the reviewed binding again and run through the existing SQL staging guard.
 if (!confirmation) return { ...plan, draftId: null };
 if (!plan.reviewReady || Object.keys(plan.confirmation).some(key => plan.confirmation[key] !== confirmation[key])) {
  throw Error('retained release is blocked or confirmation changed');
 }
 const report = {
  policy: 'announcement-intake-dev-v1', publishable: false, writes: false,
  retention: plan.retention,
  draft: { stageEligible: true, held: plan.held, blockers: [], applied: plan.applied, confirmation: plan.confirmation }
 };
 const { rows: staged } = await query(`
  select market_private.stage_validated_snapshot(
   $1::jsonb,$2::jsonb,$3,$4,$5::bigint,$6::bigint,'announcement_dev_preflight',$7::jsonb
  )::text as "draftId"
 `, [JSON.stringify(candidate), JSON.stringify(plan.proposed), plan.candidateHash, plan.proposalHash,
       binding.versionId, binding.epoch, JSON.stringify(report)]);
 return { ...plan, draftId: staged[0].draftId, writes: true, publishable: false };
}

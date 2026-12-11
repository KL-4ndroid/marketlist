import { digest } from '../intake/engine.mjs';
import { prepareRetainedAnnouncementDraft } from '../intake/retained-announcement-draft.mjs';
import { DEV_RETAINED_BASE } from '../intake/retained-review-policy.mjs';

const validDraftId = v => typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;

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
 const args = [JSON.stringify(candidate), JSON.stringify(plan.proposed), plan.candidateHash, plan.proposalHash,
       binding.versionId, binding.epoch, JSON.stringify(report)];
 // Reconcile only an exact, unpurged draft bound to the still-current baseline.
 // A matching digest alone is insufficient: verify both payloads and review report.
 const reconcile = async () => {
  const { rows: matches } = await query(`
   select d.id::text as "draftId"
   from market_private.snapshot_versions d
   join market_private.import_batches b on b.id=d.batch_id
   join public.market_snapshot p on p.singleton and p.version_id=d.parent_version_id
   join market_private.publication_history h on h.id=(select max(id) from market_private.publication_history)
     and h.version_id=p.version_id
   join market_private.announcement_retention_bindings a on a.version_id=p.version_id and a.publication_epoch=h.id
   where b.payload=$1::jsonb and d.payload=$2::jsonb
    and b.content_sha256=$3 and d.content_sha256=$4
    and p.version_id=$5::bigint and h.id=$6::bigint
    and b.review_report=$7::jsonb
    and d.schema_version='1.1.0' and d.review_state='draft'
    and b.source_label='announcement_dev_preflight' and b.state='validated'
    and b.purged_at is null and d.purged_at is null
    and a.content_sha256=$7::jsonb#>>'{draft,confirmation,baseHash}'
    and a.event_hashes=$7::jsonb#>'{retention,retained}'
    and a.original_version_id::text=$7::jsonb#>>'{retention,versionId}'
    and a.original_epoch::text=$7::jsonb#>>'{retention,epoch}'
    and a.original_sha256=$7::jsonb#>>'{retention,baseHash}'
  `, args);
  if (!Array.isArray(matches) || matches.length > 1) throw Error('ambiguous retained draft receipt');
  if (!matches.length) return null;
  const id = matches[0]?.draftId;
  if (!validDraftId(id)) throw Error('invalid retained draft receipt');
  return id;
 };
 const result = (draftId, receiptStatus) => ({ ...plan, draftId,
  writes: receiptStatus === 'created' ? true : receiptStatus === 'existing' ? false : null,
  duplicate: receiptStatus === 'existing' ? true : receiptStatus === 'created' ? false : null,
  receiptStatus, publishable: false, published: false });
 const existing = await reconcile();
 if (existing) return result(existing, 'existing');
 // Do not blindly retry a write after a transport failure. Query authoritative
 // state once; only report success when the exact draft is confirmed.
 let draftId;
 try {
  const { rows: staged } = await query(`
   select market_private.stage_validated_snapshot(
    $1::jsonb,$2::jsonb,$3,$4,$5::bigint,$6::bigint,'announcement_dev_preflight',$7::jsonb
   )::text as "draftId"
  `, args);
  if (!Array.isArray(staged) || staged.length !== 1 || !validDraftId(staged[0]?.draftId)) {
   throw Error('invalid retained draft receipt');
  }
  draftId = staged[0].draftId;
 } catch (cause) {
  let recovered;
  try { recovered = await reconcile(); } catch {
   throw Error('retained draft outcome unconfirmed; stop and inspect authoritative state');
  }
  if (recovered) return result(recovered, 'reconciled_after_attempt');
  throw Error('retained draft outcome unconfirmed; stop and inspect authoritative state', { cause });
 }
 return result(draftId, 'created');
}

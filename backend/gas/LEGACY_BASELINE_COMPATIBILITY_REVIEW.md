# DEV historical baseline compatibility review — 2026-12-12

## Observed
- Real GAS DEV commission attempt at 07:34 Taipei: GET returned HTTP 409; private health file written, stage AUTO_V10_RUN_FAILED, no base accepted.
- DEV current approved V15 / epoch 16, asOfDate 2026-12-10, 41 events; 7 null checkedOn. All seven match the existing historicalUnknown predicate in validateRetainedLegacyBaseline (unverified, null checkedOn/evidence/deadlines/waitlist, unpublished deadline type, each session not_reported with null deadline). This is a predicate check, not full engine validation.
- DEV retained V11 has 42/7, V10 36/1, V3 35/0. Rolling back is not a valid commissioning fix: it discards current working-set changes and autonomous baseline requires action=publish. PROD V2/epoch2 has 34 events, zero null checkedOn; leave production untouched.
- Direct opening of the original three Jilight pages and four form URLs was unavailable in the research environment. Public search-index leads are not direct verification.

## Legacy IDs (do not edit, delete, or invent dates)
- jilight-yongchun-202701
- kunzhong-zhengang-20261219
- jilight-yongchun-202702
- jilight-xindian-ikea-202702
- youthquake-pingtung-christmas-20261219
- haveawalk-wutong-20270206
- tuho-gangshan-20261219

## Resolution decision required
Existing validateRetainedLegacyBaseline is explicitly review-only. Do not replace validateCandidate globally or enable an exception under risk-v1-bound-1 without a reviewed versioned contract. Prefer direct source re-verification and an authorized one-time baseline migration retaining all current IDs, history and evidence. If direct verification remains unavailable, propose a new explicit historical-retention revision: strict candidate validation remains unchanged; any historical unknown in proposal must be byte-canonically identical to an already approved base event, never new or modified; legacy eligibility independently verified, no date invention, no automatic legacy verification; preserve original coverage, held/quarantine, proof, age, receipt binding and authorization gates. Do not change the coverage denominator to pass tests. Use review fixtures and exact live baseline read-only verification, then DEV only and actual GAS acceptance. Update sender/research contract together, with rollback; separate production approval.

## Acceptance
- Reject any new unknown, modified unknown, fake date, stale binding, invalid source, invalid session state, invalid coverage, unauthorized or duplicate request.
- Preserve all unchanged legacy records, IDs, hashes and first-collection history.
- Full CI; real DEV commission baseline saved with hash and private file readback; then real active DEV handoff with evidence and receipt, no mock claimed as live.
- No DB mutation, new trigger, PROD config change or paid resource in this diagnostic.

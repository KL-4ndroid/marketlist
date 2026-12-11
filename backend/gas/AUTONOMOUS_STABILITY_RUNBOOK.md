# Autonomous operations stability — DEV acceptance

Scope: existing RESEARCH_ONLY → private Drive → GAS → Vercel → Supabase pipeline. No new service, credentials, schema, UI, risk thresholds, triggers, or production switch.

## Worker health contract
The existing autonomous trigger writes one worker-owned private `worker-health-<target>-<Taipei-date>.json` per day, replacing only this file with verified metadata and SHA-256 readback. The record has schema, target, date, startedAt, finishedAt, mode (commission/active/null), baseVersion, baseEpoch, baseHash, stage and allowlisted error. Never serialize credentials, HTTP response bodies, configuration, sources, candidate contents or raw exceptions. A missing/old file indicates unknown health, not successful sending. Config/identity/folder failures or a busy lock may prevent a heartbeat; use Apps Script executions to diagnose. Health write errors do not retry or modify a completed publication.

Stage semantics:
- COMMISSION_READY: authenticated base verified/saved; no sending.
- NO_HANDOFF / RESEARCH_BLOCKED / RESEARCH_NO_CHANGE: not published.
- PENDING_STATUS / OUTCOME_UNCONFIRMED: check receipt; do not resubmit blindly.
- PUBLISHED_VERIFIED / PUBLISHED_CURRENT_ADVANCED: worker verified a published receipt and refreshed the current base; may refer to an earlier receipt, not a new publication on every trigger.
- RUN_FAILED: safe error code, diagnose; STALE_REPORT means rebase, not permission to overwrite a final report.
A heartbeat is not proof of fresh data: verify receipt, publication history, snapshot date and public API independently. Native retention compaction is not new research publication.

## DEV rollout (existing authorized Apps Script editor)
1. Back up exact current AutonomousRecruitmentWorker.gs (no Script Properties export); compare with reviewed branch. Preserve other files, modes, tokens, triggers and identity binding.
2. In a DEV-configured worker only, replace this one source file with the reviewed version after CI succeeds. Never switch a production worker to DEV in-place or create duplicate triggers. If the only existing project targets production, stop and request an isolated DEV installation or explicit later production rollout approval.
3. Run existing handler in DEV commission mode: verify private health file created with mode=commission and correct base. Trigger a second run: same file ID, validated readback, no duplicates or receipts. Verify automatic time-driven run; use real DEV handoff for active acceptance, no synthetic production data.
4. Test stale binding, interrupted send and existing receipt recovery in disposable tests or DEV only. Do not overwrite a final handoff or bypass pending receipt safety. If a stale final handoff cannot be replaced under one-report-per-day contract, keep it for review, resume next day's fresh run or separately authorize a versioned replacement protocol.
5. Production source replacement requires separate approval after DEV acceptance. Rollback by restoring the exact prior source; leave existing triggers, private health files and pending receipt untouched.

## Three-day acceptance
Three consecutive real scheduled days: confirm scheduler run identity/time and actual result, private checkpoint and candidate/evidence/report SHA-256, live bound base, GAS mode/stage, receipt and publication record, current public API and NEW where applicable. Valid NO_CHANGE requires enough actual research and a valid bound report, not a missing file or blocked search. Record any missed run as failed/unconfirmed, not success. Verify at least one actual new-data publication and safe duplicate handling. Manual run or mock is not unattended acceptance.

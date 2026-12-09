# Hosted operations handoff — 2026-12-09

This record supersedes the hosted-state portions of AUTONOMOUS.md. No production website or deployment has been checked. Baseline main e8e3c99f4fea925b474e4cefaeec9e65765bb19d; three push CI checks successful (48125161711, 48125161895, 48125161567). 90 Node tests / 38 browser tests on final branch.

## Databases
- Dev cfmheaxlhyelkedafmul, version/epoch 3; migrations 20261208160942, 20261208172131, 20261208183650, 20261209001416.
- Prod fvdufmvoaiypgaxnuixz, version/epoch 1; migrations 20261208181018, 20261208183656, 20261209004248.
- Both have 35 events, 98 sessions, 2026-12-07 snapshot; canonical SHA-256 191c3cababe4bfd7bb87e4c29b3d22ab2dc0f7017f946f5d4725aefa8c8ca6ba.
- Both initialized; bootstrap must remain off. No new verified full candidate supplied. Original source unchanged. Anon/auth cannot read raw snapshot or market RPCs; cron and compaction protected; production advisor INFO only (RLS with no policy intentionally denies public access).
- Native maintenance definitions and exact current job commands are captured alongside this note. Not automatic install scripts. Do not replay on live databases. Dev and prod function definitions differ only in audit reason (DEV/PROD). Recovery SQL uses PROD reason; adjust only for intended dev target.

## Cron (Asia/Taipei)
03:00 read-only preview both; first actual runs 2026-12-09 succeeded. 03:05 reversible workset compaction both, 03:15 seven-day cleanup dev only. New schedules first due 2026-12-10, not yet observed. Manual/rollback tests completed; no test data persisted. Production permanent purge remains OFF. Do not run external maintenance job concurrently.
Canonical helper restricted to supported keys/numbers, fails closed for unsupported JSON or hash mismatch; use Node operator if needed. Compaction skips current pending review, preserves previous snapshot and asOfDate. Native retention does not replace a backup.

## Recovery
Private Google Drive folder MARKET DAYS Backups; snapshot file market-days-prod-v1-asof-2026-12-07.json, 96789 bytes, raw SHA-256 30a3851c6f3e4114048867e2886807f835b760ac1403f4993bb41e6803dfa02a. Exact canonical payload matches production. Single snapshot plus repo schema can reconstruct published market content, not full history or database roles/metadata. No recurring full offsite dump configured. Keep purge off until secure full dump and isolated restore test. Do not add paid resources. No credentials in files.

## Phase 2
Codex/authorized runtime: verify correct git ref and environment; check actual Supabase REST RPC using server-only key without displaying it; validate negative auth; test sender and receipt status in Preview with no fake data committed to production. Vercel last API returned 404, deployment creation rejected 402 daily free quota; check project binding/settings, avoid retries until eligible. Production currently configured SUPABASE_URL, SUPABASE_SECRET_KEY sensitive (presence only), MARKET_DATA_BACKEND=supabase, independent receiver/admin tokens, INTAKE_AUTO_POLICY=risk-v1, INTAKE_BOOTSTRAP_ENABLED=false, MARKET_REMOTE_INTAKE=false, INTAKE_AUTO_PUBLISH=false; MARKET_SNAPSHOT_API not enabled. Actual key HTTP not yet verified. Read API before frontend switch, enable live snapshot then intake then auto-publish only after acceptance, preserve static fallback until cutover; never expose keys. Full recurring backup and recovery test before prod purge. Check actual cron execution logs after first due. Latest JSON source verification must precede real new publication; never change checkedOn based on date alone. User creates ChatGPT search schedule later; authenticated transport not yet proven. No deployment validation by this chat. Do not add unnecessary features.

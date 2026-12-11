// Isolated PostgreSQL only. Pass the path to an existing PGlite installation.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest } from '../backend/intake/engine.mjs';
import { stageRetainedRelease } from '../backend/repository/retained-release-plan.mjs';
import { todayTW } from '../public/data.js';

if (!process.argv[2]) throw Error('Usage: node scripts/verify-retained-release-db.mjs /local/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])));
const sql = name => readFileSync(new URL('../backend/sql/' + name, import.meta.url), 'utf8');
const date = todayTW(new Date());
const eventDate = todayTW(new Date(Date.now() + 30 * 86400000));
const example = JSON.parse(readFileSync(new URL('../test/fixtures/markets-2026-12-07.json', import.meta.url), 'utf8'));
const oldEvent = {
 id: 'fixture-history', name: 'TEST ONLY history', organizer: 'TEST ONLY', categories: [],
 location: { region: 'south', city: '台南市', venue: 'TEST ONLY', address: null }, startsOn: eventDate, endsOn: eventDate,
 application: { status: 'unverified', url: 'https://example.com/history', checkedOn: null, evidence: null, deadlineDate: null, deadlineAt: null, waitlistFrom: null, method: null, loginProvider: null, deadlineType: 'unpublished', eligibleCategories: [] },
 fees: { currency: 'TWD', visibility: 'unpublished', options: [], depositTwd: null, depositRefundable: null, mandatoryExtraFees: null },
 sources: [{ kind: 'organizer_announcement', url: 'https://example.com/history' }],
 sessions: [{ id: 'fixture-history-session', date: eventDate, startTime: null, endTime: null, endDayOffset: 0, applicationDeadlineAt: null, availability: 'not_reported', groupId: null }]
};
function newEvent(id, status) {
 const event = structuredClone(oldEvent);
 Object.assign(event, { id, name: 'TEST ONLY ' + id });
 event.sessions[0].id = id + '-session';
 if (status === 'announced') {
  Object.assign(event.application, { status, url: null });
  event.announcement = { kind: 'organizer_announcement', verification: 'direct', url: event.sources[0].url, checkedOn: date, summary: 'Synthetic fixture', marketBasis: 'Synthetic fixture' };
 } else Object.assign(event.application, { status, checkedOn: date, evidence: 'organizer_status', method: 'web' });
 return event;
}
const base = { ...example, asOfDate: date, events: [oldEvent, ...Array.from({length: 4}, (_, index) => newEvent('fixture-open-' + index, 'open'))] };
const candidate = {
 ...base, schemaVersion: '1.1.0', labels: { ...base.labels, statuses: { ...base.labels.statuses, announced: '活動預告' } },
 events: [...base.events.slice(1), newEvent('fixture-first-announcement', 'announced')]
};
const pg = new PGlite();
const query = (text, values) => pg.query(text, values);
const publish = ({ draftId, confirmation }) => query(
 'select market_private.publish_retained_announcement($1,$2,$3,$4,$5,$6,$7)::text as version',
 [draftId, confirmation.baseVersion, confirmation.baseEpoch, confirmation.baseHash, confirmation.candidateHash, confirmation.proposalHash, 'TEST ONLY operator confirmation']
);
try {
 console.log((await query('select version()')).rows[0].version);
 await pg.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;');
 const dir = new URL('../backend/sql/', import.meta.url);
 for (const migration of readdirSync(dir).filter(name => /^00[1-9]_.*\.sql$/.test(name)).sort()) {
  await pg.exec(sql(migration));
 }
 await query('select public.market_bootstrap($1::jsonb,$2,$3)', [JSON.stringify(base), digest(base), 'TEST ONLY']);
 await pg.exec(sql('010_announcement_draft_gate.sql'));
 for (const check of ['announcement_draft_gate_smoke.sql', 'announcement_release_rehearsal.sql']) {
  const evidence = await pg.exec(sql('tests/' + check));
  console.log(evidence.at(-1).rows[0].result);
 }
 assert.equal((await query("select to_regprocedure('market_private.publish_announcement_operator(bigint,bigint,bigint,text,text,text,text)') is null as locked")).rows[0].locked, true);
 const { rows: [initial] } = await query('select public.market_read_bundle() as bundle');
 const origin = { versionId: initial.bundle.versionId, epoch: initial.bundle.epoch, baseHash: digest(base), retained: { [oldEvent.id]: digest(oldEvent) } };
 await pg.exec(sql('011_announcement_operator_release.sql'));
 await pg.exec(sql('candidates/012_announcement_retention_binding.sql'));
 await assert.rejects(query('select market_private.bind_announcement_retention($1,$2,$3,$4::jsonb,$5)',
  [origin.versionId, origin.epoch, origin.baseHash, '{}', 'TEST ONLY']), /retained event set mismatch/);
 await query('select market_private.bind_announcement_retention($1,$2,$3,$4::jsonb,$5)',
  [origin.versionId, origin.epoch, origin.baseHash, JSON.stringify(origin.retained), 'TEST ONLY']);
 const args = { query, candidate, approvedOrigin: origin };
 const preview = await stageRetainedRelease(args);
 assert.equal(preview.reviewReady, true);
 assert.equal(preview.draftId, null);
 await assert.rejects(stageRetainedRelease({ ...args, confirmation: { ...preview.confirmation, baseEpoch: '999' } }), /confirmation changed/);
 await assert.rejects(stageRetainedRelease({ ...args, candidate: { ...candidate, events: [...candidate.events, oldEvent] } }), /查核日期/);
 await assert.rejects(stageRetainedRelease({ ...args, candidate: { ...candidate, events: candidate.events.slice(-1) }, confirmation: preview.confirmation }), /blocked/);
 const privileges = await query(`select has_table_privilege('service_role','market_private.announcement_retention_bindings','SELECT') as table_read,
  has_function_privilege('service_role','market_private.publish_retained_announcement(bigint,bigint,bigint,text,text,text,text)','EXECUTE') as publish,
  has_function_privilege('authenticated','market_private.bind_announcement_retention(bigint,bigint,text,jsonb,text)','EXECUTE') as bind`);
 assert.deepEqual(privileges.rows[0], { table_read: false, publish: false, bind: false });
 console.log('PASS trusted private binding, role denial, stale approval, candidate validation and full coverage');

 // Exercise transport loss against the real isolated database, not only a mock.
 const beforeDrafts = (await query("select count(*)::text as n from market_private.snapshot_versions where schema_version='1.1.0'")).rows[0].n;
 const beforeWriteFailure = async (text, values) => {
  if (text.includes('select market_private.stage_validated_snapshot(')) throw Error('TEST ONLY disconnected before execution');
  return query(text, values);
 };
 await assert.rejects(stageRetainedRelease({ ...args, query: beforeWriteFailure, confirmation: preview.confirmation }), /outcome unconfirmed/);
 assert.equal((await query("select count(*)::text as n from market_private.snapshot_versions where schema_version='1.1.0'")).rows[0].n,beforeDrafts);
 let stageCalls = 0;
 const afterCommitFailure = async (text, values) => {
  if (text.includes('select market_private.stage_validated_snapshot(')) {
   stageCalls++;
   await query(text, values); // committed by the isolated PGlite connection
   throw Error('TEST ONLY response lost after commit');
  }
  return query(text, values);
 };
 const staged = await stageRetainedRelease({ ...args, query: afterCommitFailure, confirmation: preview.confirmation });
 assert.ok(staged.draftId);
 assert.equal(stageCalls,1);
 assert.equal(staged.receiptStatus,'reconciled_after_attempt');
 assert.equal(staged.writes,null);
 assert.equal(staged.duplicate,null);
 assert.equal(staged.published,false);
 const replay = await stageRetainedRelease({ ...args, confirmation: preview.confirmation });
 assert.equal(replay.draftId,staged.draftId);
 assert.equal(replay.receiptStatus,'existing');
 assert.equal(replay.writes,false);
 assert.equal(replay.duplicate,true);
 assert.equal((await query("select count(*)::text as n from market_private.snapshot_versions where schema_version='1.1.0'")).rows[0].n,
  (BigInt(beforeDrafts)+1n).toString());
 const stillBase=(await query('select public.market_read_bundle() as bundle')).rows[0].bundle;
 assert.equal(stillBase.versionId,origin.versionId);
 assert.equal(stillBase.epoch,origin.epoch);
 assert.equal(digest(stillBase.current),origin.baseHash);
 console.log('PASS isolated database pre-write failure, committed response loss, exact duplicate receipt and unchanged public pointer');
 await assert.rejects(publish({ ...staged, confirmation: { ...staged.confirmation, candidateHash: '0'.repeat(64) } }), /unconfirmed announcement draft/);
 const publishResult = await publish(staged);
 const first = publishResult.rows[0].version;
 assert.equal(first, staged.draftId);
 const post = (await query('select public.market_read_bundle() as bundle')).rows[0].bundle;
 assert.equal(post.current.schemaVersion, '1.1.0');
 assert.deepEqual(post.current.events.find(event => event.id === oldEvent.id), oldEvent);
 assert.equal(digest(post.current), staged.proposalHash);
 const ledger = (await query('select original_sha256, event_hashes from market_private.announcement_retention_bindings where version_id=$1 and publication_epoch=$2', [first,post.epoch])).rows[0];
 assert.deepEqual(ledger, { original_sha256: origin.baseHash, event_hashes: origin.retained });
 await assert.rejects(publish(staged), /stale retention binding/);
 console.log('PASS hash mismatch, atomic v1.1 publish, historical row equality and replay fence');

 const nextCandidate = { ...candidate, events: [...candidate.events, newEvent('fixture-second-announcement', 'announced')] };
 const nextArgs = { ...args, candidate: nextCandidate };
 const nextPreview = await stageRetainedRelease(nextArgs);
 assert.equal(nextPreview.confirmation.baseVersion, first);
 assert.equal(nextPreview.confirmation.baseEpoch, post.epoch);
 const next = await stageRetainedRelease({ ...nextArgs, confirmation: nextPreview.confirmation });
 const nextResult = await publish(next);
 assert.equal(nextResult.rows[0].version, next.draftId);
 const latest = (await query('select public.market_read_bundle() as bundle')).rows[0].bundle;
 assert.ok(latest.current.events.find(event => event.id === 'fixture-second-announcement'));
 await query('select market_private.rollback_published_version($1,$2,$3,$4,$5)',
  [origin.versionId, next.draftId, latest.epoch, 'test-only', 'TEST ONLY rollback']);
 const restored = (await query('select public.market_read_bundle() as bundle')).rows[0].bundle;
 assert.equal(restored.versionId, origin.versionId);
 assert.ok(BigInt(restored.epoch) > BigInt(latest.epoch));
 assert.deepEqual(restored.current, base);
 await assert.rejects(stageRetainedRelease(args), /trusted retention binding unavailable/);
 console.log('PASS v1.1 next incremental publication, v1.0 rollback and stale epoch blocked');
} finally {
 await pg.close();
}

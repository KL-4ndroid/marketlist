import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { digest } from '../backend/intake/engine.mjs';
import { migrateDevBaseline } from '../backend/intake/announcement-intake.mjs';
import { ANNOUNCEMENT_PREVIEW, RETAINED_REVIEW_PREVIEW } from '../backend/repository/announcement-delivery.mjs';
import { createRemoteIntakeHandler } from '../backend/repository/remote-intake.mjs';

const date = '2026-12-11';
const now = () => new Date(date + 'T12:00:00+08:00');
const receiver = 'fixture-receiver-token-for-loopback-only';
const admin = 'fixture-admin-token-for-loopback-only-1';
const devUrl = 'https://cfmheaxlhyelkedafmul.supabase.co';
const route = '/api/v1/imports';
const header = 'X-Intake-Preview';
const modes = [ANNOUNCEMENT_PREVIEW, RETAINED_REVIEW_PREVIEW];
const legacy = JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json', import.meta.url)));
legacy.events = [];
legacy.asOfDate = date;
const bundle = { current: legacy, versionId: '11', epoch: '11', action: 'publish' };
const env = {
  MARKET_DATA_BACKEND: 'supabase', MARKET_REMOTE_INTAKE: 'true',
  MARKET_ANNOUNCEMENT_PREFLIGHT: '1', VERCEL_ENV: 'preview', SUPABASE_URL: devUrl,
  INTAKE_AUTO_PUBLISH: 'true', INTAKE_AUTO_POLICY: 'risk-v1',
  INTAKE_TOKEN: receiver, INTAKE_ADMIN_TOKEN: admin, SUPABASE_SECRET_KEY: 'sb_secret_fixture-http-only'
};
const candidate = migrateDevBaseline(legacy);
candidate.events = [{
  id: 'preview-fixture', name: 'TEST ONLY preview', organizer: 'TEST ONLY', categories: [],
  location: { region: Object.keys(legacy.labels.regions)[0], city: '台北市', venue: 'TEST ONLY' },
  startsOn: '2027-01-09', endsOn: '2027-01-09',
  application: { status: 'announced', url: null, checkedOn: null, evidence: null, deadlineDate: null, deadlineAt: null, waitlistFrom: null, method: null, loginProvider: null, deadlineType: 'unpublished', eligibleCategories: [] },
  announcement: { kind: 'organizer_announcement', verification: 'direct', url: 'https://example.com/test-only', checkedOn: date, summary: 'Synthetic fixture', marketBasis: 'Synthetic fixture' },
  fees: { currency: 'TWD', visibility: 'unpublished', options: [], depositTwd: null, depositRefundable: null, mandatoryExtraFees: null },
  sources: [{ kind: 'organizer_announcement', url: 'https://example.com/test-only' }],
  sessions: [{ id: 'preview-fixture-session', date: '2027-01-09', startTime: null, endTime: null, endDayOffset: 0, applicationDeadlineAt: null, availability: 'not_reported' }]
}];

async function withServer(fn, options = {}) {
  const calls = [];
  let current = bundle;
  let unavailable = false;
  // Exercise the actual RPC transport mapping while containing all requests in the fixture.
  const fetcher = async (url, request) => {
    calls.push({ url, method: request.method, payload: JSON.parse(request.body) });
    assert.equal(url, devUrl + '/rest/v1/rpc/market_read_bundle');
    assert.equal(request.method, 'POST');
    assert.deepEqual(JSON.parse(request.body), {});
    return unavailable ? new Response(null, { status: 503 }) : Response.json(current);
  };
  const server = createServer(createRemoteIntakeHandler({ env: { ...env, ...options }, fetcher, now }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port;
  const call = async (mode, { path = route, method = 'POST', token = receiver, type = 'application/json', raw = JSON.stringify(candidate) } = {}) => {
    const headers = { Connection: 'close' };
    if (mode !== undefined) headers[header] = mode;
    if (token !== null) headers.Authorization = 'Bearer ' + token;
    if (type !== null) headers['Content-Type'] = type;
    if (raw.length > 4 * 1024 * 1024) {
      return await new Promise((resolve, reject) => {
        const req = request(root + path, { method, headers: { ...headers, 'Content-Length': raw.length, Expect: '100-continue' } }, response => {
          const chunks = [];
          response.on('data', chunk => chunks.push(chunk));
          response.on('end', () => resolve({ status: response.statusCode, data: JSON.parse(Buffer.concat(chunks)) }));
        });
        req.on('error', reject);
        req.flushHeaders();
      });
    }
    const r = await fetch(root + path, { method, headers, body: method === 'POST' ? raw : undefined });
    assert.equal(r.headers.get('cache-control'), 'no-store');
    return { status: r.status, data: method === 'HEAD' ? null : await r.json() };
  };
  try {
    await fn({ call, calls, setBundle: value => { current = value; }, setUnavailable: value => { unavailable = value; } });
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test('both preview headers require auth, work only on the import POST and never query a receipt route', async () => {
  await withServer(async ({ call, calls }) => {
    for (const mode of modes) {
      for (const token of [null, 'wrong-' + receiver]) assert.equal((await call(mode, { token })).status, 401);
      for (const method of ['GET', 'HEAD']) assert.equal((await call(mode, { method })).status, 405);
      assert.equal((await call(mode, { token: admin, path: '/api/v1/admin/pause' })).status, 405);
      assert.equal((await call(mode, { path: route + '/' + 'a'.repeat(64) + '/status', method: 'GET' })).status, 405);
    }
    assert.deepEqual(calls, []);
  });
});

test('both preview headers reject invalid content without reads or writes', async () => {
  await withServer(async ({ call, calls }) => {
    for (const mode of modes) {
      assert.equal((await call(mode, { type: 'text/plain' })).status, 415);
      assert.equal((await call(mode, { raw: '{' })).status, 400);
      assert.equal((await call(mode, { raw: ' '.repeat(4 * 1024 * 1024 + 1) })).status, 413);
      assert.equal((await call(mode, { raw: JSON.stringify(legacy) })).status, 422);
    }
    for (const mode of [undefined, '', 'unknown', modes.join(', ')]) {
      assert.equal((await call(mode)).status, 422);
    }
    assert.deepEqual(calls, []);
  });
});

test('strict preview is read-only and deterministic across retry, admin auth and the Vercel rewrite', async () => {
  await withServer(async ({ call, calls, setBundle }) => {
    const first = await call(ANNOUNCEMENT_PREVIEW);
    assert.equal(first.status, 200);
    assert.equal(first.data.outcome, 'review_only');
    assert.equal(first.data.writes, false);
    assert.equal(first.data.published, false);
    assert.equal(first.data.receipt, null);
    assert.equal(first.data.confirmation.candidateHash, digest(candidate));
    assert.deepEqual(await call(ANNOUNCEMENT_PREVIEW, { token: admin, path: '/api/market-intake?_marketRoute=%2Fimports' }), first);
    setBundle({ ...bundle, epoch: '12' });
    const retry = await call(ANNOUNCEMENT_PREVIEW);
    assert.equal(retry.data.confirmation.baseEpoch, '12');
    assert.equal(retry.data.confirmation.candidateHash, first.data.confirmation.candidateHash);
    assert.equal(calls.length, 3);
    assert.ok(calls.every(call => call.url.endsWith('/market_read_bundle')));
  });
});

test('both headers expose 409 and 503 safely; retained review rejects a different baseline before any write', async () => {
  await withServer(async ({ call, calls, setBundle, setUnavailable }) => {
    for (const mode of modes) {
      setBundle(null);
      assert.deepEqual(await call(mode), { status: 409, data: { error: 'announcement_baseline_unavailable' } });
      setUnavailable(true);
      assert.equal((await call(mode)).status, 503);
      setUnavailable(false);
    }
    setBundle(bundle);
    const retained = await call(RETAINED_REVIEW_PREVIEW);
    assert.deepEqual(retained, { status: 409, data: { error: 'retained_baseline_binding_mismatch' } });
    assert.deepEqual(await call(RETAINED_REVIEW_PREVIEW), retained);
    const invalid = structuredClone(candidate);
    invalid.events[0].announcement.url = 'http://example.com/invalid';
    assert.deepEqual(await call(ANNOUNCEMENT_PREVIEW, { raw: JSON.stringify(invalid) }), { status: 422, data: { error: 'announcement_candidate_invalid' } });
    assert.equal(calls.length, 7);
    assert.ok(calls.every(call => call.url.endsWith('/market_read_bundle')));
  });
  for (const environment of [{ VERCEL_ENV: 'production', SUPABASE_URL: 'https://fvdufmvoaiypgaxnuixz.supabase.co' }, { MARKET_ANNOUNCEMENT_PREFLIGHT: '0' }]) {
    await withServer(async ({ call, calls }) => {
      for (const mode of modes) assert.deepEqual(await call(mode), { status: 503, data: { error: 'announcement_preview_disabled' } });
      assert.deepEqual(calls, []);
    }, environment);
  }
});

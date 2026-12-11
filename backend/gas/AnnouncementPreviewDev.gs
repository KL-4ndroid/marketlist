// Manual DEV-only v1.1 checks. The existing scheduled entry point does not call these functions.
const MD_ANNOUNCEMENT_PROBE = Object.freeze({
  origin: 'https://marketlist-4yngl0m03-milubanban.vercel.app',
  baseHash: '74e6869b083d05aabae4a7bce91ae222d1a5572831df7f91a35607ba0c8f7943',
  preview: 'announcement-v1.1-retained-review'
});

function mdAnnouncementProbe_(store, path, payload) {
  mdCheck((path === '/api/v1/summary' && !payload) ||
    (path === '/api/v1/imports' && payload), 'ANNOUNCEMENT_DEV_PATH_REFUSED');
  const identity = mdIdentity();
  mdCheck(identity.iss === store.getProperty('MD_GOOGLE_ISS') &&
    identity.aud === store.getProperty('MD_GOOGLE_AUD') &&
    identity.sub === store.getProperty('MD_GOOGLE_SUB'), 'GOOGLE_BINDING_MISMATCH');
  const headers = {Accept: 'application/json', 'x-vercel-trusted-oidc-idp-token': identity.token};
  if (payload) {
    const token = store.getProperty('MD_DEV_INTAKE_TOKEN');
    mdCheck(token && token.length >= 32 && !/[\r\n]/.test(token), 'DEV_TOKEN_MISSING');
    headers.Authorization = 'Bearer ' + token;
    headers['X-Intake-Preview'] = MD_ANNOUNCEMENT_PROBE.preview;
  }
  const response = mdFetch(MD_ANNOUNCEMENT_PROBE.origin + path, {
    method: payload ? 'post' : 'get', headers,
    ...(payload ? {payload, contentType: 'application/json'} : {})
  }, 'ANNOUNCEMENT_DEV');
  const status = response.getResponseCode();
  mdCheck(status === 200, 'ANNOUNCEMENT_DEV_HTTP_' + status);
  try { return JSON.parse(response.getContentText()); }
  catch { mdCheck(false, 'ANNOUNCEMENT_DEV_JSON_INVALID'); }
}

function mdAnnouncementBase_(store) {
  const summary = mdAnnouncementProbe_(store, '/api/v1/summary');
  mdCheck(summary?.schemaVersion === '1.0.0' && summary.versionHash === MD_ANNOUNCEMENT_PROBE.baseHash,
    'ANNOUNCEMENT_DEV_BASE_CHANGED');
  return summary;
}

function verifyAnnouncementDevPreview() {
  const summary = mdAnnouncementBase_(PropertiesService.getScriptProperties());
  const result = {stage: 'ANNOUNCEMENT_DEV_GET_VERIFIED', schemaVersion: summary.schemaVersion,
    versionHash: summary.versionHash, events: summary.coverage?.eventCount};
  console.info(JSON.stringify(result));
  return result.stage;
}

// Match the intake engine's canonical digest, not the Drive file's raw-byte hash.
function mdAnnouncementDigest_(value) {
  const stable = v => Array.isArray(v) ? v.map(stable) :
    v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(stable(value)),
    Utilities.Charset.UTF_8).map(b => (b & 255).toString(16).padStart(2, '0')).join('');
}

function mdAnnouncementReviewBinding_(outcome, summary, candidate) {
  const b = outcome?.reviewBinding;
  const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  const id = v => typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) &&
    (v.length < 19 || v <= '9223372036854775807');
  mdCheck(b && id(b.baseVersion) && id(b.baseEpoch) && hash(b.baseHash) &&
    b.baseHash === summary.versionHash && hash(b.candidateHash) &&
    b.candidateHash === mdAnnouncementDigest_(candidate) && hash(b.proposalHash),
    'ANNOUNCEMENT_DEV_REVIEW_BINDING_MISMATCH');
}

function previewMarketDaysAnnouncement() {
  const store = PropertiesService.getScriptProperties();
  const summary = mdAnnouncementBase_(store);
  const now = new Date();
  const handoff = mdBundle(ScriptApp.getOAuthToken(), mdDay(now));
  if (!handoff) {
    console.info('ANNOUNCEMENT_DEV_NO_COMPLETE_HANDOFF');
    return 'ANNOUNCEMENT_DEV_NO_COMPLETE_HANDOFF';
  }
  mdCheck(handoff.handoffBaseHash === summary.versionHash, 'ANNOUNCEMENT_DEV_HANDOFF_STALE');
  const candidate = JSON.parse(handoff.candidateBytes.toString());
  mdCheck(candidate?.schemaVersion === '1.1.0' && candidate.asOfDate === mdDay(now),
    'ANNOUNCEMENT_DEV_CANDIDATE_CONTRACT');
  const outcome = mdAnnouncementProbe_(store, '/api/v1/imports', handoff.candidateBytes.raw);
  mdCheck(outcome?.mode === 'preview' && outcome.outcome === 'review_only' &&
    outcome.writes === false && outcome.published === false && outcome.stageEligible === false &&
    outcome.receipt === null && outcome.confirmation === null, 'ANNOUNCEMENT_DEV_PREVIEW_RESPONSE');
  mdAnnouncementReviewBinding_(outcome, summary, candidate);
  console.info(JSON.stringify({stage: 'ANNOUNCEMENT_DEV_REVIEW_ONLY', reviewReady: outcome.reviewReady,
    blockers: outcome.blockers, counts: outcome.counts, receipt: null}));
  return 'ANNOUNCEMENT_DEV_REVIEW_ONLY';
}

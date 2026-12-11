// Independent v1.1 DEV reader. No trigger registration, receipt or publication.
// The operator pins the report ID and its raw SHA-256 separately from the upstream report.
function mdAnnouncementLoadPinned_(store, day, summary, read, digest) {
  const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(v);
  const folder = store.getProperty('MD_ANNOUNCEMENT_DEV_FOLDER_ID');
  const reportId = store.getProperty('MD_ANNOUNCEMENT_DEV_REPORT_ID');
  const reportHash = store.getProperty('MD_ANNOUNCEMENT_DEV_REPORT_SHA256');
  mdCheck(id(folder) && id(reportId) && hash(reportHash), 'ANNOUNCEMENT_DEV_PIN_REQUIRED');
  const reportFile = read(folder, reportId, reportHash);
  const r = reportFile.doc;
  const policy = 'announcement-v1.1-retained-review';
  mdCheck(r?.date === day && typeof r.runId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(r.runId) &&
    r.mode === 'RESEARCH_ONLY' && r.policyRevision === policy && r.baseHash === summary.versionHash &&
    r.handoff?.status === 'COMPLETE' && r.execution?.status === 'NOT_SENT',
    'ANNOUNCEMENT_DEV_REPORT_CONTRACT');
  const suffix = day + '-' + r.runId + '-REVIEW-ONLY.json';
  mdCheck(reportFile.name === 'validation-report-' + suffix, 'ANNOUNCEMENT_DEV_REPORT_NAME');
  const files = r.handoff.files;
  const c = files?.candidate, e = files?.evidence;
  const valid = (f, name) => f && id(f.id) && hash(f.sha256) && Number.isSafeInteger(f.sizeBytes) &&
    f.sizeBytes > 0 && f.sizeBytes <= 4 * 1024 * 1024 && f.name === name;
  mdCheck(valid(c, 'market-days-candidate-' + suffix) && valid(e, 'source-evidence-' + suffix) &&
    new Set([reportId, c.id, e.id]).size === 3, 'ANNOUNCEMENT_DEV_FILE_BINDING');
  const candidate = read(folder, c.id, c.sha256, c.name, c.sizeBytes);
  const evidence = read(folder, e.id, e.sha256, e.name, e.sizeBytes).doc;
  const d = candidate.doc, p = r.execution.preflight, b = p?.reviewBinding;
  const candidateHash = digest(d);
  mdCheck(d?.schemaVersion === '1.1.0' && d.asOfDate === day &&
    Array.isArray(d.events) && d.events.every(x => Array.isArray(x.sessions)) &&
    r.execution.candidateEventCount === d.events.length &&
    r.execution.candidateSessionCount === d.events.reduce((n,x)=>n+x.sessions.length,0) &&
    evidence?.schema === 'market-days-source-proof-v1' && evidence.date === day &&
    evidence.runId === r.runId && evidence.baseHash === summary.versionHash &&
    evidence.candidateHash === candidateHash && p?.mode === 'preview' && p.outcome === 'review_only' &&
    p.writes === false && p.published === false && p.stageEligible === false && p.receipt === null &&
    p.confirmation === null && b?.baseVersion === '11' && b.baseEpoch === '11' &&
    b.baseHash === summary.versionHash && b.candidateHash === candidateHash && hash(b.proposalHash),
    'ANNOUNCEMENT_DEV_HANDOFF_CONTRACT');
  return {candidate, binding: b};
}

function mdAnnouncementReadDrive_(oauth, folder, id, sha, name, size) {
  const get = query => {
    const resp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?' + query, {
      headers: {Authorization: 'Bearer ' + oauth}, muteHttpExceptions: true, followRedirects: false
    });
    mdCheck(resp.getResponseCode() === 200, 'ANNOUNCEMENT_DEV_DRIVE_HTTP_' + resp.getResponseCode());
    return resp;
  };
  const meta = JSON.parse(get('fields=id,name,mimeType,parents,trashed,size').getContentText());
  mdCheck(meta.id === id && meta.mimeType === 'application/json' && meta.trashed === false &&
    Array.isArray(meta.parents) && meta.parents.length === 1 && meta.parents[0] === folder &&
    Number.isSafeInteger(Number(meta.size)) && Number(meta.size) > 0 && Number(meta.size) <= 4 * 1024 * 1024 &&
    (name == null || meta.name === name) && (size == null || Number(meta.size) === size),
    'ANNOUNCEMENT_DEV_DRIVE_METADATA');
  const resp = get('alt=media'), bytes = resp.getBlob().getBytes();
  const actual = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(b => (b & 255).toString(16).padStart(2,'0')).join('');
  mdCheck(bytes.length === Number(meta.size) && actual === sha, 'ANNOUNCEMENT_DEV_DRIVE_HASH');
  return {doc: JSON.parse(resp.getContentText('UTF-8')), bytes, name: meta.name};
}

function mdPinnedAnnouncementDigest_(value) {
  const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ?
    Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(stable(value)),
    Utilities.Charset.UTF_8).map(b => (b & 255).toString(16).padStart(2,'0')).join('');
}

function mdAnnouncementRunPinned_(store, summary, oauth, day, send) {
  const h = mdAnnouncementLoadPinned_(store, day, summary,
    (...args) => mdAnnouncementReadDrive_(oauth, ...args), mdPinnedAnnouncementDigest_);
  const outcome = send(h.candidate.bytes);
  mdCheck(outcome?.mode === 'preview' && outcome.outcome === 'review_only' &&
    outcome.writes === false && outcome.published === false && outcome.stageEligible === false &&
    outcome.receipt === null && outcome.confirmation === null, 'ANNOUNCEMENT_DEV_PREVIEW_RESPONSE');
  mdCheck(['baseVersion','baseEpoch','baseHash','candidateHash','proposalHash'].every(k =>
    outcome.reviewBinding?.[k] === h.binding[k]), 'ANNOUNCEMENT_DEV_PREFLIGHT_MISMATCH');
  console.info(JSON.stringify({stage:'ANNOUNCEMENT_DEV_REVIEW_ONLY', reviewReady:outcome.reviewReady,
    blockers:outcome.blockers, counts:outcome.counts, receipt:null, writes:false, published:false}));
  return 'ANNOUNCEMENT_DEV_REVIEW_ONLY';
}

function previewMarketDaysAnnouncementVerified() {
  const store = PropertiesService.getScriptProperties();
  const summary = mdAnnouncementBase_(store);
  return mdAnnouncementRunPinned_(store, summary, ScriptApp.getOAuthToken(), mdDay(new Date()),
    bytes => mdAnnouncementProbe_(store, '/api/v1/imports', bytes));
}

// The daily reader is read-only and is not registered as a trigger. A trusted private
// folder may supply input, but a COMPLETE report is never authority to write or publish.
function mdAnnouncementSelectDaily_(store, day, oauth) {
  const folder = store.getProperty('MD_ANNOUNCEMENT_DEV_FOLDER_ID');
  mdCheck(typeof folder === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(folder) &&
    /^\d{4}-\d{2}-\d{2}$/.test(day), 'ANNOUNCEMENT_DEV_FOLDER_REQUIRED');
  const get = (path, query) => {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/' + path + '?' + query, {
      headers: {Authorization: 'Bearer ' + oauth}, muteHttpExceptions: true, followRedirects: false
    });
    mdCheck(r.getResponseCode() === 200, 'ANNOUNCEMENT_DEV_DISCOVERY_HTTP_' + r.getResponseCode());
    return JSON.parse(r.getContentText());
  };
  const meta = get('files/' + folder, 'fields=id,mimeType,trashed,shared');
  mdCheck(meta.id === folder && meta.mimeType === 'application/vnd.google-apps.folder' &&
    meta.trashed === false && meta.shared === false, 'ANNOUNCEMENT_DEV_FOLDER_NOT_PRIVATE');
  const prefix = 'validation-report-' + day + '-dev-v11-';
  const q = "'" + folder + "' in parents and trashed = false and name contains '" + prefix + "'";
  const page = get('files', 'pageSize=100&fields=nextPageToken,incompleteSearch,files(id,name,mimeType,sha256Checksum,parents,trashed,size)&q=' + encodeURIComponent(q));
  mdCheck(!page.nextPageToken && page.incompleteSearch !== true && Array.isArray(page.files),
    'ANNOUNCEMENT_DEV_DISCOVERY_INCOMPLETE');
  const matches = page.files.filter(f => f.name?.startsWith(prefix) && f.name.endsWith('-REVIEW-ONLY.json'));
  if (matches.length === 0) return null;
  mdCheck(matches.length === 1, 'ANNOUNCEMENT_DEV_AMBIGUOUS_REPORT');
  const r = matches[0];
  mdCheck(typeof r.id === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(r.id) &&
    r.mimeType === 'application/json' && r.trashed === false && Array.isArray(r.parents) &&
    r.parents.length === 1 && r.parents[0] === folder && typeof r.sha256Checksum === 'string' &&
    /^[a-f0-9]{64}$/.test(r.sha256Checksum) && Number.isSafeInteger(Number(r.size)) &&
    Number(r.size) > 0 && Number(r.size) <= 4 * 1024 * 1024, 'ANNOUNCEMENT_DEV_DISCOVERY_METADATA');
  return {getProperty: k => ({MD_ANNOUNCEMENT_DEV_REPORT_ID:r.id,
    MD_ANNOUNCEMENT_DEV_REPORT_SHA256:r.sha256Checksum})[k] ?? store.getProperty(k)};
}

function previewMarketDaysAnnouncementDailyDev() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return 'ANNOUNCEMENT_DEV_BUSY';
  try {
    const store = PropertiesService.getScriptProperties(), day = mdDay(new Date()), oauth = ScriptApp.getOAuthToken();
    const summary = mdAnnouncementBase_(store);
    const selected = mdAnnouncementSelectDaily_(store, day, oauth);
    if (!selected) {
      console.info('ANNOUNCEMENT_DEV_NO_COMPLETE_HANDOFF');
      return 'ANNOUNCEMENT_DEV_NO_COMPLETE_HANDOFF';
    }
    return mdAnnouncementRunPinned_(selected, summary, oauth, day,
      bytes => mdAnnouncementProbe_(store, '/api/v1/imports', bytes));
  } finally { lock.releaseLock(); }
}

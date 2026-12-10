import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareRiskImport,riskGate} from '../backend/intake/risk-policy.mjs';
import {digest} from '../backend/intake/engine.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const now=new Date('2026-12-08T10:00:00+08:00');
const fresh=()=>{const d=structuredClone(base);d.asOfDate='2026-12-08';for(const e of d.events)e.application.checkedOn=d.asOfDate;return d};
function newEvent(d){
 const e=structuredClone(d.events[0]);e.id='test-new-market';e.name='新的可信測試活動';
 e.sessions=e.sessions.map((s,i)=>({...s,id:e.id+':'+i,groupId:e.id+':g1'}));return e;
}
test('risk policy can add and change valid events while retaining the full original candidate hash',()=>{
 const d=fresh(),n=newEvent(d);d.events.push(n);d.events[1].application.notes='官方更新報名方式';
 const r=prepareRiskImport(base,d);
 assert.equal(r.candidateHash,digest(d));assert.equal(r.report.riskPolicy,'risk-v1');
 assert.ok(r.report.applied.includes(n.id));assert.ok(r.report.applied.includes(d.events[1].id));
 assert.equal(r.proposed.events.find(e=>e.id===n.id).name,n.name);assert.ok(riskGate(base,{...r,candidate:d},now).eligible);
});
test('one conflicting identity and one unsupported source are quarantined without blocking valid changes',()=>{
 const d=fresh(),n=newEvent(d);d.events.push(n);
 d.events[0].name='身份疑似錯誤';d.events[1].sources=[{kind:'unverified_blog',url:'https://example.invalid/post'}];
 const r=prepareRiskImport(base,d);
 assert.ok(r.report.quarantined.some(q=>q.id===d.events[0].id&&q.reasons.includes('identity_changed')));
 assert.ok(r.report.quarantined.some(q=>q.id===d.events[1].id&&q.reasons.includes('source_evidence_insufficient')));
 assert.equal(digest(r.proposed.events.find(e=>e.id===d.events[0].id)),digest(base.events[0]));
 assert.ok(r.proposed.events.some(e=>e.id===n.id));assert.ok(riskGate(base,{...r,candidate:d},now).eligible);
 assert.deepEqual(prepareRiskImport(base,d),r);
});
test('risk gate keeps omitted events while blocking old candidate dates, label changes and no safe changes',()=>{
 const d=fresh();d.events=d.events.slice(0,1);const r=prepareRiskImport(base,d);
 assert.equal(r.proposed.events.length,base.events.length);
 assert.ok(riskGate(base,{...r,candidate:d},now).eligible);
 assert.ok(riskGate(base,{...r,candidate:d},new Date('2026-12-09T10:00:00+08:00')).reasons.includes('candidate_not_today'));
 const l=fresh();l.labels.categories.test_new='測試';const lr=prepareRiskImport(base,l);
 assert.ok(riskGate(base,{...lr,candidate:l},now).reasons.includes('label_change'));
 const bad=fresh();for(const e of bad.events)e.sources=[{kind:'unverified_blog',url:'https://example.invalid'}];
 const b=prepareRiskImport(base,bad);assert.equal(b.report.applied.length,0);assert.equal(b.report.counts.added,0);assert.equal(b.proposedHash,digest(base));
 assert.ok(riskGate(base,{...b,candidate:bad},now).reasons.includes('no_safe_change'));
});
test('duplicate IDs and malformed candidate remain whole-batch errors',()=>{
 const d=fresh();d.events.push(structuredClone(d.events[0]));assert.throws(()=>prepareRiskImport(base,d));
 const empty=fresh();empty.events=[];assert.throws(()=>prepareRiskImport(base,empty));
});
test('unverified cancellation and large fee changes are isolated',()=>{
 const d=fresh();const e=d.events[0];e.application.status='cancelled';e.application.evidence='form_accepting_responses';
 const feeIndex=d.events.findIndex(e=>e.fees.options.some(o=>Number.isFinite(o.amountTwd)&&o.amountTwd>0));
 assert.ok(feeIndex>=0);const target=d.events[feeIndex];const opt=target.fees.options.find(o=>Number.isFinite(o.amountTwd)&&o.amountTwd>0);opt.amountTwd=opt.amountTwd*4+1000;
 const r=prepareRiskImport(base,d);
 assert.ok(r.report.quarantined.some(q=>q.id===e.id&&q.reasons.includes('cancellation_evidence_insufficient')));
 assert.ok(r.report.quarantined.some(q=>q.id===target.id&&q.reasons.includes('large_fee_change')));
});
test('public recruitment can be indexed without claiming verification or erasing omitted activity',()=>{
 const d=fresh(),n=newEvent(d);
 Object.assign(n.application,{status:'unverified',checkedOn:null,evidence:null,waitlistFrom:null});
 n.sessions.forEach(s=>s.availability='not_reported');
 n.sources=[{kind:'public_recruitment_listing',url:'https://organizer.example.org/vendors/january',recruitmentSummary:'Organizer announcement lists participating dates and invites vendor applications.'}];
 d.events=[n];
 const r=prepareRiskImport(base,d);
 assert.equal(r.proposed.events.length,base.events.length+1);
 assert.equal(r.proposed.events.at(-1).application.checkedOn,null);
 assert.equal(r.proposed.events.at(-1).application.status,'unverified');
 assert.ok(riskGate(base,{...r,candidate:d},now).eligible);
 for(const untrusted of ['https://localhost.local/vendors','https://127.1/vendors','https://user@example.org/vendors']){
  n.sources[0].url=untrusted;
  if(untrusted.includes('@'))assert.throws(()=>prepareRiskImport(base,d));
  else assert.ok(prepareRiskImport(base,d).report.quarantined[0].reasons.includes('source_evidence_insufficient'));
 }
 n.sources[0].url='https://organizer.example.org/vendors/january';
 n.sessions[0].availability='open';
 assert.ok(prepareRiskImport(base,d).report.quarantined[0].reasons.includes('unverified_status_claim'));
 n.sessions[0].availability='not_reported';
 delete n.sources[0].recruitmentSummary;
 assert.ok(prepareRiskImport(base,d).report.quarantined[0].reasons.includes('source_evidence_insufficient'));
});

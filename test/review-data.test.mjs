import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewSnapshot} from '../scripts/review-data.mjs';
import {validateSnapshot} from '../public/data.js';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
test('production snapshot remains valid independently of the regression fixture',()=>{const d=JSON.parse(readFileSync(new URL('../public/data/markets.json',import.meta.url),'utf8'));assert.equal(validateSnapshot(d),d)});
test('snapshot review does not mutate inputs and classifies rechecks and real changes',()=>{
 const prev=structuredClone(fixture),next=structuredClone(prev);next.asOfDate='2026-12-08';
 next.events[0].application.checkedOn='2026-12-08';next.events[1].fees.notes='新版來源備註';
 const original=JSON.stringify(next),report=reviewSnapshot(prev,next);
 assert.equal(report.counts.rechecked,1);assert.equal(report.counts.changed,1);assert.equal(report.counts.unchanged,33);assert.equal(report.writes,false);assert.equal(JSON.stringify(next),original);
});
test('missing and suspected changed IDs are not automatically deleted or merged',()=>{
 const next=structuredClone(fixture),e=next.events[0];e.id='candidate-new-id';e.sessions=e.sessions.map((s,i)=>({...s,id:'new-session-'+i}));
 const report=reviewSnapshot(fixture,next);
 assert.deepEqual(report.added,['candidate-new-id']);assert.deepEqual(report.missing,[fixture.events[0].id]);assert.equal(report.possibleIdChanges.length,1);assert.equal(report.writes,false);
});
test('older or invalid snapshot rejected',()=>{
 assert.throws(()=>reviewSnapshot(fixture,{...fixture,asOfDate:'2026-12-06'}));assert.throws(()=>reviewSnapshot(fixture,{}));
});

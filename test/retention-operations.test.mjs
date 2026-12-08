import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {planCompaction,compactActive} from '../backend/repository/compact.mjs';
import {cleanupHistory} from '../backend/repository/purge-history.mjs';
import {prepareImport,validateCandidate} from '../backend/intake/engine.mjs';
import {compareVersions} from '../backend/intake/history.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const bundle={current:base,versionId:'1',epoch:'2'};
const now=new Date('2027-06-01T10:00:00+08:00');
test('compaction preserves original check date, accepts zero active, and requires fresh confirmation',async()=>{
 const p=planCompaction(bundle,now);
 assert.equal(p.activeEvents,0);assert.equal(p.activeSessions,0);assert.equal(p.retiredMarkets.length,35);
 assert.equal(p.proposal.asOfDate,base.asOfDate);assert.equal(p.proposal.events.length,0);
 assert.equal(compareVersions(base,p.proposal).counts.removed,35);
 assert.throws(()=>validateCandidate(p.proposal));validateCandidate(p.proposal,{allowEmpty:true});
 const calls=[],execute=async sql=>{calls.push(sql);return calls.length===1?JSON.stringify(bundle):'3'};
 const preview=await compactActive({execute,now});assert.equal(preview.applied,false);assert.equal(calls.length,1);
 calls.length=0;await assert.rejects(compactActive({execute,now,confirmation:'wrong',reason:'test'}));assert.equal(calls.length,1);
 calls.length=0;const result=await compactActive({execute,now,confirmation:preview.confirmation,reason:'expired fixture'});assert.equal(result.version,'3');assert.match(calls[1],/^select market_private\.compact_active_snapshot\(/);
});
test('a nonempty fresh candidate can populate a previously empty workset; empty input is still rejected',()=>{
 const empty=planCompaction(bundle,now).proposal,c=structuredClone(base);
 c.asOfDate='2026-12-08';c.events[0].application.checkedOn=c.asOfDate;
 assert.equal(prepareImport(empty,c).proposed.events.length,35);
 assert.throws(()=>prepareImport(empty,{...c,events:[]}));
});
test('history cleanup is preview-only without explicit confirmation; stale plans do not write',async()=>{
 const plan={versionIds:['1'],batchIds:['3'],epoch:'5',retentionDays:7},calls=[];
 const execute=async sql=>{calls.push(sql);return JSON.stringify(calls.length===1?plan:{...plan,applied:true})};
 const p=await cleanupHistory({execute});assert.equal(p.applied,false);assert.equal(calls.length,1);
 calls.length=0;await assert.rejects(cleanupHistory({execute,confirmation:'wrong',reason:'test'}));assert.equal(calls.length,1);
 calls.length=0;const r=await cleanupHistory({execute,confirmation:p.confirmation,reason:'expired history'});assert.equal(r.applied,true);assert.match(calls[1],/^select market_private\.purge_history\(/);
});

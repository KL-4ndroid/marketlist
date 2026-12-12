import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {detailModel} from '../public/detail-data.js';
import {sessionState,feeText} from '../public/data.js';
const snapshot=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const now=new Date('2026-12-08T10:00:00+08:00');
const event=id=>snapshot.events.find(e=>e.id===id);
test('all original sessions preserved, groups contain each session once',()=>{
 for(const e of snapshot.events){
  const m=detailModel(e,now);
  assert.deepEqual(m.groups.flatMap(g=>g.sessions.map(s=>s.id)).sort(),e.sessions.map(s=>s.id).sort());
  assert.equal(m.dayCount,new Set(e.sessions.map(s=>s.date)).size);
  assert.equal(m.openCount,e.sessions.filter(s=>sessionState(e,s,now)==='open').length);
  assert.equal(m.feeSummary,feeText(e));
 }
});
test('individual deadlines and midnight offset survive detail projection',()=>{
 const e=event('circle-feast-on-wheels-20261231'),m=detailModel(e,now);
 assert.equal(m.sessions[0].endDayOffset,1);assert.equal(m.sessions[0].endTime,'01:00');
 assert.equal(m.sessions[0].deadline,'2026-12-30T23:59:00+08:00');
 assert.equal(m.sessions[1].date,'2027-01-01');
 const dateOnly=snapshot.events.find(e=>e.application.deadlineType==='date');
 assert.equal(detailModel(dateOnly,now).knownDeadline,dateOnly.application.deadlineDate);
});
test('unpublished and login-only costs are not zero or public prices',()=>{
 const m=detailModel(snapshot.events[0],now);
 assert.equal(m.feeSummary,'登入後查看');assert.deepEqual(m.feeOptions,[]);
 assert.equal(m.deposit,'主辦未公開');assert.equal(m.extra,'主辦未公開');
 const e=event('newactive-yilan-library-2027'),free=detailModel(e,now);
 assert.ok(free.feeOptions.some(o=>o.value.startsWith('NT$0')));
});
test('CTA follows derived state and never sends closed event to application URL',()=>{
 const e=snapshot.events[0],open=detailModel(e,now);
 assert.equal(open.actionURL,e.application.url);assert.equal(open.actionLabel,'官方報名 ↗');
 const closed=detailModel({...e,application:{...e.application,status:'closed'}},now);
 assert.equal(closed.canApply,false);assert.notEqual(closed.actionURL,e.application.url);
 assert.equal(closed.actionLabel,'查看主辦公告 ↗');
 const bad=detailModel({...e,application:{...e.application,url:'javascript:alert(1)'}},now);
 assert.equal(bad.actionURL,null);
 const stale=detailModel(event('patwo-tainan-luck-too-2027'),new Date('2026-12-16T10:00:00+08:00'));
 assert.equal(stale.actionLabel,'查看原始招募資訊 ↗');
 const indexed=detailModel({...e,application:{...e.application,status:'unverified',checkedOn:null,evidence:null,url:null},sources:[{kind:'public_recruitment_listing',url:'https://market-index.example.com/info'}]},now);
 assert.equal(indexed.actionLabel,'查看原始招募資訊 ↗');assert.equal(indexed.actionURL,'https://market-index.example.com/info');assert.equal(indexed.openCount,0);
});

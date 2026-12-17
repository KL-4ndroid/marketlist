import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {periodRange,daysUntil,homepageData,upcomingMarkets} from '../public/home-data.js';
import {filterEvents} from '../public/data.js';
const snapshot=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const now=new Date('2026-12-08T10:00:00+08:00');
test('Taipei weekend and rolling 30-day ranges',()=>{
 assert.deepEqual(periodRange('weekend',now),['2026-12-12','2026-12-13']);
 assert.deepEqual(periodRange('nextweekend',now),['2026-12-19','2026-12-20']);
 assert.deepEqual(periodRange('30days',now),['2026-12-08','2027-01-06']);
 assert.deepEqual(periodRange('weekend',new Date('2026-12-13T09:00:00+08:00')),['2026-12-13','2026-12-13']);
});
test('deadline labels use calendar days, never invent a time',()=>{
 assert.equal(daysUntil('2026-12-08',now),0);
 assert.equal(daysUntil('2026-12-10T23:59:00+08:00',now),2);
 assert.equal(daysUntil(null,now),null);
 assert.equal(daysUntil('2026-12-07',now),-1);
});
test('urgent only includes open sessions with known deadlines within three calendar days',()=>{
 const m=homepageData(snapshot,now);
 assert.ok(m.urgent.length>0);
 assert.ok(m.urgent.every(x=>x.days>=0&&x.days<=3&&m.open.some(e=>e.event.id===x.event.id)));
 assert.equal(new Set(m.urgent.map(x=>x.event.id)).size,m.urgent.length);
 assert.equal(m.sessionCount,m.open.reduce((n,x)=>n+x.sessions.length,0));
 const expired=homepageData(snapshot,new Date('2027-03-01T10:00:00+08:00'));
 assert.equal(expired.urgent.length,0);
});
test('upcoming uses matching session dates, stable order, and excludes only displayed urgent activities',()=>{
 const m=homepageData(snapshot,now),excluded=new Set(m.urgent.slice(0,3).map(x=>x.event.id));
 for(const period of ['weekend','nextweekend','30days']){
  const all=upcomingMarkets(m.open,period,now,new Set(),Infinity);
  const r=upcomingMarkets(m.open,period,now,excluded);
  assert.ok(r.items.length<=5);
  assert.ok(r.items.every(x=>!excluded.has(x.event.id)&&x.dates.every(date=>date>=r.from&&date<=r.to)));
  assert.equal(new Set(r.items.map(x=>x.event.id)).size,r.items.length);
  assert.deepEqual(r.items.map(x=>x.dates[0]),r.items.map(x=>x.dates[0]).sort());
  const matches=filterEvents(snapshot,new URLSearchParams({from:r.from,to:r.to,status:'open'}),now);
  assert.deepEqual(all.items.map(x=>x.event.id).sort(),matches.map(x=>x.id).sort());
 }
});
test('eligible entries are sourced from explicit vendor eligibility not event category',()=>{
 const m=homepageData(snapshot,now);
 assert.ok(m.eligible.length>0);
 for(const row of m.eligible){
  assert.equal(row.label,snapshot.labels.categories[row.id]);
  assert.equal(row.count,m.open.filter(x=>(x.event.application.eligibleCategories||[]).includes(row.id)).length);
  assert.ok(row.count>0);
 }
});

test('homepage keeps future markets even when all recruitment evidence is stale',()=>{
 const date=new Date('2026-12-17T10:00:00+08:00'),m=homepageData(snapshot,date);
 assert.ok(m.visible.length>0);assert.ok(m.visible.some(x=>!m.open.some(y=>y.event.id===x.event.id)));
 assert.ok(upcomingMarkets(m.visible,'30days',date).total>0);
 assert.ok(m.urgent.every(x=>m.open.some(y=>y.event.id===x.event.id)));
});

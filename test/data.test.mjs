import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {todayTW,weekday,addDays,eventState,sessionState,feeText,dailyMin,filterEvents,safeURL,nextDeadline,validateSnapshot,loadSnapshot} from '../public/data.js';
const d=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));const now=new Date('2026-12-08T01:00:00+08:00');
test('snapshot counts, unique IDs',()=>{assert.equal(d.events.length,35);assert.equal(d.events.reduce((n,e)=>n+e.sessions.length,0),98);assert.equal(new Set(d.events.map(e=>e.id)).size,35)});
test('Taipei date and null vs zero',()=>{assert.equal(todayTW(now),'2026-12-08');assert.equal(dailyMin(d.events[0]),null);assert.equal(feeText(d.events[0]),'登入後查看');let e=d.events.find(e=>e.id==='newactive-yilan-library-2027');assert.equal(dailyMin(e),0)});
test('nonconsecutive actual sessions',()=>{let p=new URLSearchParams('status=all&from=2027-01-05&to=2027-01-05&q=西市趴兔');assert.equal(filterEvents(d,p,now).length,0)});
test('per-session deadlines do not close other sessions',()=>{let e=d.events.find(e=>e.id==='circle-13-20261031'),t=new Date('2026-12-19T12:00:00+08:00');let copy={...e,application:{...e.application,checkedOn:'2026-12-19'}};assert.equal(sessionState(copy,copy.sessions[0],t),'closed');assert.equal(eventState(copy,t),'open');assert.equal(nextDeadline(copy,t),'2026-12-19T23:59:00+08:00')});
test('midnight rollover is not ended early',()=>{let e=d.events.find(e=>e.id==='circle-feast-on-wheels-20261231');let t=new Date('2027-01-01T00:30:00+08:00');assert.notEqual(sessionState(e,e.sessions[0],t),'ended');assert.equal(sessionState(e,e.sessions[0],new Date('2027-01-01T01:01:00+08:00')),'ended')});
test('stale check and explicit waitlist',()=>{let e=d.events.find(e=>e.id==='g9-chiayi-2027-good-life');assert.equal(eventState(e,new Date('2026-12-14T10:00:00+08:00')),'waitlist');assert.equal(eventState(d.events.find(e=>e.id==='patwo-tainan-luck-too-2027'),new Date('2026-12-16T10:00:00+08:00')),'unverified')});
test('safe external protocol',()=>{assert.equal(safeURL('javascript:alert(1)'),null);assert.equal(safeURL('https://example.org'), 'https://example.org/')});
test('selected date must itself be recruitable',()=>{let e=d.events.find(e=>e.id==='circle-13-20261031'),now=new Date('2026-12-19T12:00:00+08:00'),copy={...e,application:{...e.application,checkedOn:'2026-12-19'}},snap={...d,events:[copy]};assert.equal(filterEvents(snap,new URLSearchParams('status=open&from=2026-12-19&to=2026-12-19'),now).length,0);assert.equal(filterEvents(snap,new URLSearchParams('status=open&from=2026-12-20&to=2026-12-20'),now).length,1)});
test('search handles 台 and 臺, multiple terms',()=>{let p=new URLSearchParams('status=all&q='+encodeURIComponent('台南 趴兔'));assert.equal(filterEvents(d,p,now).length,1)});

test('network and cache share structural validation',async()=>{
 assert.equal(validateSnapshot(d),d);
 assert.throws(()=>validateSnapshot(null));assert.throws(()=>validateSnapshot({...d,events:[{}]}));
 assert.throws(()=>validateSnapshot({...d,events:[d.events[0],d.events[0]]}));
 assert.throws(()=>validateSnapshot({...d,events:[{...d.events[0],sessions:[{...d.events[0].sessions[0],date:'2027-02-30'}]}]}));
 assert.equal(await loadSnapshot('/test',async()=>({ok:true,json:async()=>d})),d);
 await assert.rejects(loadSnapshot('/test',async()=>({ok:true,json:async()=>({})})));
});

test('reused Taipei formatters preserve midnight, year boundary and weekday semantics',()=>{
 const cases=['2026-12-31T15:59:59Z','2026-12-31T16:00:00Z','2027-01-01T16:00:00Z','2028-02-29T12:00:00+08:00'];
 for(const iso of [...cases,...cases.toReversed()]){
  const now=new Date(iso),expected=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  assert.equal(todayTW(now),expected);assert.equal(weekday(expected),new Intl.DateTimeFormat('zh-TW',{weekday:'short',timeZone:'Asia/Taipei'}).format(new Date(expected+'T12:00:00+08:00')));
 }
 assert.equal(addDays('2026-12-31',1),'2027-01-01');assert.equal(addDays('2028-02-28',1),'2028-02-29');
});

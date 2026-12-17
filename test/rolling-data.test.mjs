import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isPublicSession,publicSnapshot,sessionState,matchesSession,publicSessionDay,registrationExpired,marketRegistrationExpired,registrationDeadlineUnknown,isRecruitmentWindowSession,filterEvents} from '../public/data.js';
import {prepareImport} from '../backend/intake/engine.mjs';
const source=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const at=s=>new Date(s+'+08:00');
const e=source.events.find(e=>e.id==='circle-feast-on-wheels-20261231');
const overnight=e.sessions.find(s=>s.endDayOffset===1);
test('rolling snapshot retains the initial fixture at the baseline and never changes source',()=>{
 const before=JSON.stringify(source),r=publicSnapshot(source,at('2026-12-08T10:00:00'));
 assert.equal(r.events.length,35);assert.equal(r.coverage.sessionDateCount,98);assert.equal(JSON.stringify(source),before);
 assert.equal(publicSnapshot(source,at('2027-06-01T10:00:00')).events.length,0);
 assert.equal(publicSnapshot(source,at('2027-06-01T10:00:00')).coverage.sessionDateCount,0);
});
test('cross-midnight and unknown-time sessions retire at the real end or next midnight',()=>{
 assert.ok(isPublicSession(e,overnight,at('2027-01-01T00:30:00')));
 assert.equal(publicSessionDay(e,overnight,at('2027-01-01T00:30:00')),'2027-01-01');
 assert.ok(matchesSession(e,overnight,new URLSearchParams('status=all&from=2027-01-01&to=2027-01-01'),at('2027-01-01T00:30:00')));
 assert.equal(isPublicSession(e,overnight,at('2027-01-01T01:00:00')),false);
 const unknown={...overnight,date:'2027-01-01',endTime:null,endDayOffset:0,applicationDeadlineAt:null};
 const event={...e,application:{...e.application,deadlineType:'unpublished',deadlineAt:null,deadlineDate:null}};
 assert.ok(isPublicSession(event,unknown,at('2027-01-01T23:59:59')));
 assert.equal(isPublicSession(event,unknown,at('2027-01-02T00:00:00')),false);
});
test('public visibility is independent of the seven-day recruitment admission window',()=>{
 const s={...overnight,date:'2027-01-31',startTime:'12:00',endTime:'18:00',endDayOffset:0,applicationDeadlineAt:null,availability:'open'};
 const event={...e,application:{...e.application,status:'open',checkedOn:'2026-12-07',deadlineType:'date',deadlineDate:'2027-01-01',deadlineAt:null,waitlistFrom:null}};
 assert.equal(sessionState(event,s,at('2026-12-20T12:00:00')),'unverified');
 assert.ok(isPublicSession(event,s,at('2026-12-20T12:00:00')));
 assert.ok(isPublicSession(event,s,at('2027-01-08T23:59:59')));
 assert.ok(isPublicSession(event,s,at('2027-01-09T00:00:00')));
 assert.equal(isRecruitmentWindowSession(event,s,at('2027-01-09T00:00:00')),false);
 assert.ok(registrationExpired(event,s,at('2027-01-09T00:00:00')));
 const timed={...event,application:{...event.application,deadlineType:'date_time',deadlineAt:'2027-01-01T12:00:00+08:00'}};
 assert.ok(isPublicSession(timed,s,at('2027-01-08T12:00:00')));
 assert.ok(isPublicSession(timed,s,at('2027-01-08T12:00:01')));
 assert.equal(isRecruitmentWindowSession(timed,s,at('2027-01-08T12:00:01')),false);
 const wait={...event,application:{...event.application,waitlistFrom:'2027-01-02'}};
 assert.ok(isPublicSession(wait,s,at('2027-01-10T10:00:00')));
 assert.equal(isPublicSession({...wait,application:{...wait.application,status:'cancelled'}},s,at('2027-01-10T10:00:00')),false);
 assert.equal(isPublicSession(wait,{...s,availability:'cancelled'},at('2027-01-10T10:00:00')),false);
});
test('multi-day activity retains only surviving original sessions and recomputes public coverage',()=>{
 const date=at('2027-01-01T02:00:00'),r=publicSnapshot(source,date);
 const event=r.events.find(x=>x.id===e.id);assert.ok(event);
 assert.ok(event.sessions.every(s=>isPublicSession(e,s,date)));
 assert.ok(!event.sessions.some(s=>s.id===overnight.id));
 assert.equal(event.startsOn,event.sessions.map(s=>s.date).sort()[0]);
 assert.ok(!r.events.some(x=>x.id==='circle-market-20261211'));
 assert.equal(r.coverage.sessionDateCount,r.events.reduce((n,x)=>n+x.sessions.length,0));
 assert.equal(Object.values(r.coverage.regions).reduce((n,x)=>n+x.events,0),r.events.length);
});
test('daily candidate may omit retired sessions but cannot silently omit future valid sessions',()=>{
 const candidate=structuredClone(source),old=candidate.events.find(x=>x.id===e.id);
 candidate.asOfDate='2027-01-02';candidate.events=[old];old.application.checkedOn='2027-01-02';old.sessions=old.sessions.filter(s=>s.date>='2027-01-02');assert.ok(old.sessions.length>0);
 const result=prepareImport(source,candidate);assert.ok(!result.report.held.some(x=>x.id===e.id));
 const incomplete=structuredClone(candidate);incomplete.events[0].sessions.pop();
 if(incomplete.events[0].sessions.length)assert.ok(prepareImport(source,incomplete).report.held.some(x=>x.reasons.includes('missing_sessions')));
});

test('expired and unknown deadline are independent and filter matches surviving actual sessions',()=>{
 const now=at('2027-01-10T10:00:00'),s={...overnight,date:'2027-01-31',startTime:'12:00',endTime:'18:00',endDayOffset:0,applicationDeadlineAt:'2027-01-01T12:00:00+08:00',availability:'open'};
 const a={...e,application:{...e.application,status:'open',checkedOn:'2026-12-07',deadlineType:'per_session',deadlineDate:null,deadlineAt:null,waitlistFrom:null},sessions:[s]};
 const b={...a,id:'unknown',sessions:[{...s,id:'unknown:s',applicationDeadlineAt:null}]};
 const c={...a,id:'mixed',sessions:[{...s,id:'mixed:expired'}, {...s,id:'mixed:unknown',date:'2027-02-01',applicationDeadlineAt:null}]};
 const snap={...source,events:[a,b,c]},q=new URLSearchParams('hideExpired=1');
 assert.equal(marketRegistrationExpired(a,now),true);assert.equal(registrationDeadlineUnknown(a,s),false);
 assert.equal(marketRegistrationExpired(b,now),false);assert.equal(registrationDeadlineUnknown(b,b.sessions[0]),true);
 assert.equal(marketRegistrationExpired(c,now),false);
 assert.equal(filterEvents(snap,new URLSearchParams(),now).length,3);
 assert.deepEqual(filterEvents(snap,q,now).map(x=>x.id).sort(),['mixed','unknown']);
 assert.equal(matchesSession(c,c.sessions[0],q,now),false);assert.equal(matchesSession(c,c.sessions[1],q,now),true);
 assert.equal(filterEvents(snap,new URLSearchParams('hideExpired=1&from=2027-01-31&to=2027-01-31'),now).some(x=>x.id==='mixed'),false);
 const wait={...a,application:{...a.application,waitlistFrom:'2027-01-02'}};
 assert.equal(registrationExpired(wait,s,now),false);
});

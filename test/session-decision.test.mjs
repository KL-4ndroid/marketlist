import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionDecision,sessionState} from '../public/data.js';
const now=new Date('2026-12-20T12:00:00+08:00');
const s={date:'2027-01-30'};
const event=(a={})=>({application:{status:'open',checkedOn:'2026-12-13',deadlineDate:'2027-01-30',...a}});
test('seven day boundary and diagnostic thresholds',()=>{
 assert.deepEqual(sessionDecision(event(),s,now),{state:'open',reason:'fresh_check'});
 const e=event({checkedOn:'2026-12-12'});
 assert.equal(sessionState(e,s,now),'unverified');
 assert.equal(sessionDecision(e,s,now).reason,'stale_check');
 assert.equal(sessionDecision(e,s,now,14).state,'open');
 assert.equal(sessionDecision(e,s,now,30).state,'open');
});
test('explicit restrictions override freshness',()=>{
 for(const status of ['closed','full','cancelled','waitlist','upcoming','announced'])assert.equal(sessionState(event({status,checkedOn:null}),s,now),status);
 assert.equal(sessionDecision(event({checkedOn:null}),s,now).reason,'missing_check');
 assert.equal(sessionDecision(event({deadlineDate:'2026-12-19'}),s,now).reason,'deadline_passed');
 assert.equal(sessionDecision(event(),{...s,availability:'full'},now).reason,'session_availability');
});

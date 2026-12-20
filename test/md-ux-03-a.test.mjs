import test from 'node:test';
import assert from 'node:assert/strict';
import {marketCounts,hideExpiredByDefault} from '../public/data.js';
test('market counts distinguish markets, operating dates and sessions',()=>{
 const event={id:'a'},s1={id:'a1',date:'2027-01-01'},s2={id:'a2',date:'2027-01-01'},s3={id:'a3',date:'2027-01-02'};
 assert.deepEqual(marketCounts([{event,sessions:[s1,s2,s3]},{event,sessions:[s1]},{event:{id:'b'},sessions:[{id:'b1',date:s1.date}]},{event:{id:'c'},sessions:[]}]),{markets:2,operatingDays:3,sessions:4});
 assert.deepEqual(marketCounts([]),{markets:0,operatingDays:0,sessions:0});
});
test('expiry preference preserves explicit status and saved calendar',()=>{
 for(const [query,expected] of [['',true],['q=test',true],['hideExpired=0',false],['hideExpired=1',true],['status=all',false],['status=closed',false],['calSaved=1',false],['status=all&hideExpired=1',true]])assert.equal(hideExpiredByDefault(new URLSearchParams(query)),expected,query);
});

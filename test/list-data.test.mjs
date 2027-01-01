import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchingDates,listingFee,filterRows,draftParams,marketStatusState,marketStatusParams,marketStatusOptions} from '../public/list-data.js';
import {filterEvents,dailyMin} from '../public/data.js';
const snapshot=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8')),now=new Date('2026-12-08T10:00:00+08:00');
test('listing dates reflect selected actual sessions and never invent intermediate dates',()=>{
 const q=new URLSearchParams('status=open&from=2026-12-12&to=2026-12-13');
 const events=filterEvents(snapshot,q,now);
 assert.ok(events.length>0);
 for(const e of events){const dates=matchingDates(e,q,now);assert.ok(dates.length);assert.ok(dates.every(x=>x>=q.get('from')&&x<=q.get('to')&&e.sessions.some(s=>s.date===x)))}
});
test('published daily fees compare separately from other fee units and unknown fees',()=>{
 for(const event of snapshot.events){const fee=listingFee(event);assert.equal(fee.daily,dailyMin(event));assert.ok(fee.main);if(fee.daily===null)assert.match(fee.comparison,/不納入/);else assert.match(fee.comparison,/排序依據/)}
 const sorted=filterEvents(snapshot,new URLSearchParams('status=all&sort=feeAsc'),now).map(dailyMin);const published=sorted.filter(n=>n!==null);assert.deepEqual(published,[...published].sort((a,b)=>a-b));assert.deepEqual(sorted.slice(0,published.length),published);
});
test('published fee filter includes every published unit without treating fees as daily',()=>{
 const events=filterEvents(snapshot,new URLSearchParams('status=all&fee=published'),now);
 assert.deepEqual(events.map(e=>e.id).sort(),snapshot.events.filter(e=>e.fees.visibility==='published').map(e=>e.id).sort());
 const ids=new Set(events.map(e=>e.id));
 assert.ok(ids.has('newactive-taipei-yang-2027'));
 assert.ok(ids.has('sukilane-taipei-spring-2027'));
 assert.ok(events.filter(e=>dailyMin(e)===null).every(e=>e.fees.visibility==='published'&&e.fees.options.some(o=>Number.isFinite(o.amountTwd))));
});
test('status selector counts and applied results use the same query',()=>{
 const later=new Date('2027-01-01T10:00:00+08:00'),base=new URLSearchParams('region=south');
 assert.equal(marketStatusState(base),'all');
 assert.equal(marketStatusState(new URLSearchParams('status=all')),'allExpired');
 assert.equal(marketStatusState(marketStatusParams('allExpired',base)),'allExpired');
 const options=marketStatusOptions(snapshot,base,later);
 for(const {key,count} of options)assert.equal(count,filterEvents(snapshot,marketStatusParams(key,base),later).length,key);
 assert.ok(options.find(x=>x.key==='allExpired').count>options.find(x=>x.key==='all').count);
});
test('draft retains search, multiple regions, sort and view, drops unrelated budgets',()=>{
 const current=new URLSearchParams('sort=feeAsc&view=list');
 const q=draftParams([['q',' 台南 '],['region','south'],['region','central'],['status','open'],['fee','free'],['max','1000']],current);
 assert.equal(q.get('q'),'台南');assert.deepEqual(q.getAll('region'),['south','central']);assert.equal(q.get('sort'),'feeAsc');assert.equal(q.get('view'),'list');assert.equal(q.get('max'),null);assert.equal(q.get('status'),'open');
});
test('budget zero stays valid and applied chips use source labels',()=>{
 const q=draftParams([['fee','budget'],['max','0'],['eligible','craft'],['region','south']],new URLSearchParams());
 assert.equal(q.get('max'),'0');
 const rows=filterRows(q,snapshot.labels,snapshot.labels.statuses);
 assert.ok(rows.some(x=>x.text==='每日預算：NT$0'));assert.ok(rows.some(x=>x.text.includes(snapshot.labels.categories.craft)));assert.ok(rows.some(x=>x.text.includes('南部')));
});

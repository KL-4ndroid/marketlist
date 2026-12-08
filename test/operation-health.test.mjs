import test from 'node:test';
import assert from 'node:assert/strict';
import {operationHealth} from '../public/admin/operation-health.js';
const now=new Date('2026-12-09T10:00:00+08:00'),base={initialized:true,autoEnabled:true,autoPaused:false,publishedAt:'2026-12-07T00:00:00+08:00',now};
test('health detects no recent automatic result and no successful update',()=>{
 const r=operationHealth({...base,receipts:[]});assert.equal(r.state,'attention');assert.ok(r.alerts.some(x=>x.includes('36 小時')));
});
test('a confirmed normal no-change is successful while pending and quarantine are not silent',()=>{
 const old={mode:'automatic',state:'rejected',receivedAt:'2026-12-08T10:00:00+08:00',summary:{outcome:'no_change'}};
 const normal=operationHealth({...base,receipts:[old]});assert.equal(normal.state,'normal');assert.equal(normal.successAgeHours,24);
 const r=operationHealth({...base,receipts:[{mode:'automatic',state:'pending_review',receivedAt:'2026-12-09T08:00:00+08:00',summary:{quarantined:[{id:'x'}]}},old]});
 assert.equal(r.state,'attention');assert.equal(r.alerts.length,2);
});
test('uninitialized and paused state do not falsely promise automatic processing',()=>{
 assert.deepEqual(operationHealth({...base,initialized:false,receipts:[]}).alerts,['尚未初始化']);
 assert.deepEqual(operationHealth({...base,autoPaused:true,receipts:[]}).alerts,['自動發布已暫停']);
});

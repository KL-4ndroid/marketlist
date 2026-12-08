import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createIntakeServer} from '../backend/intake/server.mjs';
import {digest} from '../backend/intake/engine.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const token='test-only-receiver-12345678901234567890',adminToken='test-only-administrator-12345678901234567890';
const now=()=>new Date('2026-12-08T10:00:00+08:00');
const candidate=()=>{const d=structuredClone(base);d.asOfDate='2026-12-08';for(const e of d.events)e.application.checkedOn=d.asOfDate;return d};
async function withServer(autoPublish,fn){
 const dir=await mkdtemp(join(tmpdir(),'market-publication-')),baseFile=join(dir,'base.json'),inbox=join(dir,'inbox');
 await writeFile(baseFile,JSON.stringify(base));
 const server=createIntakeServer({token,adminToken,autoPublish,now,baseFile,inbox});server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port;
 const call=async(path,{key=adminToken,method='GET',body,mode}={})=>{const r=await fetch(root+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(mode?{'X-Intake-Mode':mode}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
 const post=(d,mode='automatic')=>call('/api/v1/imports',{key:token,method:'POST',body:d,mode});
 const decide=(r,kind='publish',key=adminToken)=>call('/api/v1/imports/'+r.id+'/'+kind,{key,method:'POST',body:{reason:'已核對測試資料'}});
 try{await fn({call,post,decide,inbox});assert.deepEqual(JSON.parse(await readFile(baseFile,'utf8')),base)}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true})}
}
test('manual publication is admin-only, atomic, idempotent and protects competing base versions',async()=>{
 await withServer(false,async({call,post,decide,inbox})=>{
  const a=(await post(candidate(),'manual')).data,d=candidate();d.events[1].application.notes+='測試異動';const b=(await post(d)).data;
  assert.equal(a.state,'pending_review');assert.equal((await decide(a,'publish',token)).status,403);
  assert.equal((await call('/api/v1/publication',{key:token})).status,403);
  const results=await Promise.all([decide(a),decide(b)]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  const winner=results.find(x=>x.status===200).data,loser=winner.id===a.id?b:a;
  assert.equal(winner.state,'published');assert.equal((await decide(winner)).status,200);
  assert.equal((await call('/api/v1/imports/'+loser.id)).data.state,'stale');
  const state=JSON.parse(await readFile(join(inbox,'publication-state.json'),'utf8'));
  assert.equal(state.history.length,1);assert.equal(digest(state.current),winner.proposedHash);
  assert.equal((await call('/api/v1/publication/snapshot')).data.asOfDate,'2026-12-08');
 });
});
test('reject and unresolved conflicts cannot publish',async()=>{
 await withServer(false,async({post,decide,call})=>{
  const a=(await post(candidate())).data;assert.equal((await decide(a,'reject')).data.state,'rejected');assert.equal((await decide(a)).status,409);
  const d=candidate();d.events[0].application.checkedOn='2026-12-07';d.events[0].name+='衝突';const b=(await post(d)).data;
  assert.ok(b.report.held.length);assert.equal((await decide(b)).status,422);
  assert.equal((await call('/api/v1/publication')).data.versionHash,digest(base));
 });
});
test('automatic publication is opt-in and restricted to fresh rechecks',async()=>{
 await withServer(true,async({post,call})=>{
  const partial=candidate();partial.events=partial.events.slice(0,1);assert.equal((await post(partial)).data.state,'pending_review');
  const changed=candidate();changed.events[0].application.notes+='內容異動';assert.equal((await post(changed)).data.state,'pending_review');
  assert.equal((await post(candidate(),'manual')).data.state,'pending_review');
  // Different candidate hash from the manual receipt: omit one unchanged-identity event.
  const safe=candidate();safe.events.pop();const r=(await post(safe)).data;
  assert.equal(r.state,'published');assert.equal(r.decision.actor,'automatic');
  assert.equal((await call('/api/v1/publication')).data.eventCount,35);
 });
});

test('historical snapshots compare actual changes and rollback invalidates old receipts even at the same hash',async()=>{
 await withServer(true,async({call,post,decide,inbox})=>{
  const old=await call('/api/v1/publication'),initial=old.data.versionHash;
  const a=candidate();a.events[0].application.notes+='新版測試';const pending=(await post(a,'manual')).data;
  const b=candidate();b.events[1].fees.notes+='費用備註異動';const next=(await post(b,'manual')).data;
  assert.equal((await decide(next)).status,200);
  const active=(await call('/api/v1/publication')).data;
  assert.equal(active.revision,1);
  const versions=(await call('/api/v1/versions')).data;assert.equal(versions.items.length,2);
  const diff=(await call('/api/v1/versions/compare?from='+initial+'&to='+active.versionHash)).data;
  assert.equal(diff.counts.changed,1);assert.equal(diff.counts.rechecked,34);
  assert.ok(diff.changes.some(x=>x.fields.some(f=>f.path==='fees.notes')));
  assert.deepEqual((await call('/api/v1/versions/'+initial)).data,base);
  assert.equal((await call('/api/v1/versions',{key:token})).status,403);
  const rollback=body=>call('/api/v1/publication/rollback',{method:'POST',body});
  assert.equal((await rollback({targetHash:initial,expectedRevision:0,reason:'舊操作'})).status,409);
  assert.equal((await rollback({targetHash:initial,expectedRevision:1,reason:'回復測試'})).status,200);
  const restored=(await call('/api/v1/publication')).data;
  assert.equal(restored.versionHash,initial);assert.equal(restored.revision,2);assert.equal(restored.autoPaused,true);
  assert.equal((await decide(pending)).status,409);
  const fresh=(await post(candidate())).data;assert.equal(fresh.state,'pending_review');
  assert.equal((await call('/api/v1/versions')).data.items.length,2);
  const stored=JSON.parse(await readFile(join(inbox,'publication-state.json'),'utf8'));
  assert.equal(stored.history[1].action,'rollback');assert.deepEqual(stored.current,base);
  assert.equal((await call('/api/v1/publication/resume',{method:'POST',body:{expectedRevision:2,reason:'來源已確認'}})).status,200);
  const resumed=(await call('/api/v1/publication')).data;assert.equal(resumed.revision,3);assert.equal(resumed.autoPaused,false);
  const again=(await post(candidate())).data;assert.notEqual(again.id,fresh.id);assert.equal(again.state,'published');
 });
});
test('v0.3 journals reconstruct verified historical payloads from retained receipts',async()=>{
 await withServer(false,async({call,post,decide,inbox})=>{
  const r=(await post(candidate(),'manual')).data;await decide(r);
  const file=join(inbox,'publication-state.json'),s=JSON.parse(await readFile(file,'utf8'));
  delete s.versions;delete s.autoPaused;delete s.history[0].action;await writeFile(file,JSON.stringify(s));
  const v=await call('/api/v1/versions');assert.equal(v.status,200);assert.equal(v.data.items.length,2);
  assert.deepEqual((await call('/api/v1/versions/'+digest(base))).data,base);
 });
});

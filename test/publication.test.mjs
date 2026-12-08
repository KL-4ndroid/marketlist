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

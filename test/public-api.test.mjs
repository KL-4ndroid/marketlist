import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createIntakeServer} from '../backend/intake/server.mjs';
import {buildPublicView} from '../backend/public/api.mjs';
import {loadMarketSnapshot,validateSnapshot} from '../public/data.js';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const token='test-only-receiver-12345678901234567890',adminToken='test-only-administrator-12345678901234567890';
async function withServer(fn){
 const dir=await mkdtemp(join(tmpdir(),'market-api-')),baseFile=join(dir,'base.json'),inbox=join(dir,'inbox');
 const fixture=structuredClone(base);fixture.privateNote='internal-only';fixture.events[0].privateNote='internal-only';
 await writeFile(baseFile,JSON.stringify(fixture));
 let clock=new Date('2026-12-08T10:00:00+08:00');
 const server=createIntakeServer({token,adminToken,now:()=>clock,baseFile,inbox});server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port;
 const get=(path,opts)=>fetch(root+path,opts);
 const post=(path,body,key=token)=>get(path,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 try{await fn({get,post,setClock:v=>{clock=new Date(v)},fixture})}finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true})}
}
test('public snapshot only returns approved allowlisted data and supports empty live data',async()=>{
 await withServer(async({get,setClock})=>{
  const r=await get('/api/v1/snapshot');assert.equal(r.status,200);const body=await r.json();
  assert.equal(validateSnapshot(body),body);assert.equal(body.events.length,35);assert.equal(body.coverage.sessionDateCount,98);
  assert.equal(body.privateNote,undefined);assert.equal(body.events[0].privateNote,undefined);
  assert.equal((await get('/api/v1/imports')).status,401);assert.equal((await get('/api/v1/versions')).status,401);
  assert.equal((await get('/api/v1/snapshot',{method:'POST'})).status,405);
  const summary=await (await get('/api/v1/summary')).json();assert.equal(summary.publishedAt,null);
  setClock('2027-06-01T10:00:00+08:00');
  assert.equal((await (await get('/api/v1/snapshot')).json()).events.length,0);
  assert.equal((await get('/api/v1/markets/'+base.events[0].id)).status,404);
 });
});
test('ETag changes on natural retirement even when the publication hash does not',async()=>{
 await withServer(async({get,setClock})=>{
  const p='/api/v1/snapshot',r=await get(p),etag=r.headers.get('etag'),hash=r.headers.get('x-market-version');await r.json();
  assert.match(r.headers.get('cache-control'),/no-cache/);
  assert.equal((await get(p,{headers:{'If-None-Match':etag}})).status,304);
  setClock('2026-12-12T10:00:00+08:00');const next=await get(p,{headers:{'If-None-Match':etag}});
  assert.equal(next.status,200);assert.notEqual(next.headers.get('etag'),etag);assert.equal(next.headers.get('x-market-version'),hash);assert.equal((await next.json()).events.length,34);
  assert.equal((await get(p,{method:'HEAD'})).status,200);
 });
});
test('queries and pages use live view identity and reject expired detail',async()=>{
 await withServer(async({get,setClock})=>{
  const first=await (await get('/api/v1/markets?limit=2&region=south')).json();
  assert.equal(first.items.length,2);assert.equal(first.total,5);assert.equal(first.nextOffset,2);
  const second=await (await get('/api/v1/markets?limit=2&region=south&offset=2&view='+first.viewHash)).json();
  assert.ok(second.items.every(x=>!first.items.some(y=>y.item.id===x.item.id)));
  assert.equal((await get('/api/v1/markets?from=2027-02-30')).status,400);
  assert.equal((await get('/api/v1/markets?limit=101')).status,400);
  setClock('2027-01-01T00:30:00+08:00');
  const id='circle-feast-on-wheels-20261231',p='/api/v1/markets/'+id+'/sessions';
  let r=await (await get(p)).json();assert.ok(r.items.some(s=>s.date==='2026-12-31'));
  setClock('2027-01-01T01:00:00+08:00');r=await (await get(p)).json();assert.ok(!r.items.some(s=>s.date==='2026-12-31'));
  assert.equal((await get('/api/v1/markets?view='+first.viewHash)).status,409);
 });
});
test('only published substantive changes appear, and rollback does not create new listings',async()=>{
 await withServer(async({get,post,fixture})=>{
  const prior=await (await get('/api/v1/summary')).json(),d=structuredClone(fixture);d.asOfDate='2026-12-08';for(const e of d.events)e.application.checkedOn=d.asOfDate;
  d.events[0].fees.notes+='測試費用異動';
  const r=await (await post('/api/v1/imports',d)).json();assert.equal(r.state,'pending_review');
  assert.deepEqual((await (await get('/api/v1/updates')).json()).items,[]);
  const pub=await post('/api/v1/imports/'+r.id+'/publish',{reason:'測試審核'},adminToken);assert.equal(pub.status,200);
  const updates=await (await get('/api/v1/updates')).json();assert.equal(updates.items.length,1);assert.equal(updates.items[0].kind,'changed');assert.ok(updates.items[0].fields.includes('fees.notes'));assert.ok(!updates.items[0].fields.includes('application.checkedOn'));
  assert.ok(updates.publishedAt);assert.equal((await post('/api/v1/publication/rollback',{targetHash:prior.versionHash,expectedRevision:1,reason:'測試回復'},adminToken)).status,200);
  assert.deepEqual((await (await get('/api/v1/updates')).json()).items,[]);
 });
});
test('frontend loader accepts legitimate empty API, prioritizes API cache then static fallback',async()=>{
 const empty={...base,events:[]},calls=[],ok=d=>({ok:true,json:async()=>d});
 let result=await loadMarketSnapshot({apiPath:'/api/v1/snapshot',fetcher:async p=>{calls.push(p);return ok(empty)}});
 assert.equal(result.source,'api');assert.equal(result.snapshot.events.length,0);assert.deepEqual(calls,['/api/v1/snapshot']);
 result=await loadMarketSnapshot({apiPath:'/api/v1/snapshot',cachedAPI:empty,fetcher:async()=>{throw Error('offline')}});
 assert.equal(result.source,'api-cache');assert.equal(result.snapshot.events.length,0);
 result=await loadMarketSnapshot({apiPath:'/api/v1/snapshot',fetcher:async p=>p==='/api/v1/snapshot'?{ok:false}:ok(base)});
 assert.equal(result.source,'static-fallback');
 assert.equal((await loadMarketSnapshot({fetcher:async()=>ok(base)})).source,'static');
 await assert.rejects(loadMarketSnapshot({apiPath:'https://example.invalid/snapshot'}));
});

test('live mode never replaces an unavailable authoritative snapshot with an older cache or static data',async()=>{
 const calls=[];const fail=async(p)=>{calls.push(p);return {ok:false}};
 await assert.rejects(loadMarketSnapshot({apiPath:'/api/v1/snapshot',requireLive:true,cachedAPI:base,fetcher:fail}));
 assert.deepEqual(calls,['/api/v1/snapshot']);
 const empty={...base,events:[]};
 const r=await loadMarketSnapshot({apiPath:'/api/v1/snapshot',requireLive:true,fetcher:async()=>({ok:true,json:async()=>empty})});
 assert.equal(r.snapshot.events.length,0);assert.equal(r.source,'api');
});

test('v1.3 public view identity changes when a known deadline passes for an already closed session',()=>{
 const d=structuredClone(base),event=d.events[0];d.events=[event];
 event.application={...event.application,status:'closed',deadlineType:'date_time',deadlineDate:'2026-12-08',deadlineAt:'2026-12-08T12:00:00+08:00',waitlistFrom:null};
 event.sessions=[{...event.sessions[0],date:'2027-01-31',applicationDeadlineAt:null,availability:'closed'}];event.startsOn=event.endsOn='2027-01-31';
 const state={current:d,history:[]};
 const before=buildPublicView(state,new Date('2026-12-08T11:59:59+08:00')),after=buildPublicView(state,new Date('2026-12-08T12:00:01+08:00'));
 assert.equal(before.snapshot.events.length,1);assert.deepEqual(after.snapshot.events,before.snapshot.events);
 assert.equal(after.metadata.versionHash,before.metadata.versionHash);assert.notEqual(after.metadata.viewHash,before.metadata.viewHash);
});

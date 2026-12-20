import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createSupabaseRepository} from '../backend/repository/supabase.mjs';
import {createPublicHandler} from '../backend/repository/http.mjs';
import {stageCandidate} from '../backend/repository/stage.mjs';
import {retentionPreview} from '../backend/repository/retention.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const bundle={current:base,previous:null,versionId:'1',epoch:'1',publishedAt:'2026-12-07T12:00:00+08:00',action:'publish',seenIds:[]};
const secretKey='sb_secret_test_only_not_real',url='https://cfmheaxlhyelkedafmul.supabase.co',env={VERCEL_ENV:'preview',MARKET_DATA_BACKEND:'supabase',SUPABASE_URL:url,SUPABASE_SECRET_KEY:secretKey};
const now=()=>new Date('2026-12-08T10:00:00+08:00');
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
test('server repository sends secret only to the configured RPC and validates published bundle',async()=>{
 let calls=0;const store=createSupabaseRepository({environment:'preview',url,secretKey,fetcher:async(u,opts)=>{calls++;assert.equal(u,url+'/rest/v1/rpc/market_read_bundle');assert.equal(opts.headers.apikey,secretKey);assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.redirect,'error');return reply(bundle)}});
 const d=await store.read();assert.equal(d.current.events.length,35);assert.equal(d.databaseEpoch,'1');assert.equal(calls,1);
 assert.throws(()=>createSupabaseRepository({environment:'preview',url:'http://example.invalid',secretKey}));
 assert.throws(()=>createSupabaseRepository({environment:'preview',url,secretKey:'sb_publishable_test'}));
 await assert.rejects(createSupabaseRepository({environment:'preview',url,secretKey,fetcher:async()=>reply(null)}).read());
});
test('same-origin route uses rolling repository and does not expose secrets or failures',async()=>{
 let clock=now(),enabled=false,calls=0;
 const handler=createPublicHandler({env,now:()=>clock,fetcher:async()=>{calls++;return enabled?reply(bundle):reply({secret:secretKey},500)}});
 const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');const root='http://127.0.0.1:'+server.address().port;
 try{
  let r=await fetch(root+'/api/v1/snapshot');assert.equal(r.status,503);assert.ok(!(await r.text()).includes(secretKey));
  enabled=true;r=await fetch(root+'/api/market-read?_marketRoute=/snapshot');assert.equal(r.status,200);assert.equal((await r.json()).events.length,35);
  r=await fetch(root+'/api/market-read?_marketRoute=/markets/'+base.events[0].id+'/sessions');assert.equal(r.status,200);
  clock=new Date('2027-06-01T10:00:00+08:00');r=await fetch(root+'/api/v1/snapshot');assert.equal((await r.json()).events.length,0);
  assert.equal((await fetch(root+'/api/market-read?_marketRoute=/imports')).status,404);
  assert.equal(calls,4);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
test('database staging is preview-only by default and uses explicit safe SQL staging',async()=>{
 const c=structuredClone(base);c.asOfDate='2026-12-08';c.events[0].application.checkedOn=c.asOfDate;const queries=[];
 const execute=async sql=>{queries.push(sql);return queries.length===1?JSON.stringify(bundle):'2'};
 const p=await stageCandidate({candidate:c,execute,now:now()});assert.equal(p.mode,'preview');assert.equal(queries.length,1);assert.equal(p.activeEvents,35);
 queries.length=0;const staged=await stageCandidate({candidate:c,execute,write:true,now:now(),source:"operator's test"});
 assert.equal(staged.draftId,'2');assert.equal(staged.published,false);assert.equal(queries.length,2);assert.match(queries[1],/^select market_private\.stage_validated_snapshot\(/);assert.ok(!queries[1].includes("operator's test"));
});
test('retention preview reports expired records without deleting history',()=>{
 const before=JSON.stringify(base),r=retentionPreview(base,new Date('2027-06-01T10:00:00+08:00'));
 assert.equal(r.activeEvents,0);assert.equal(r.retiredMarkets.length,35);assert.equal(r.retiredSessions.length,98);assert.equal(r.physicalDeletion,false);assert.equal(JSON.stringify(base),before);
});

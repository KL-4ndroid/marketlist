import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createPublicHandler} from '../backend/repository/http.mjs';
import {validateDisplaySnapshot} from '../public/data.js';
const day='2026-12-11',now=()=>new Date(day+'T12:00:00+08:00');
function fixture(status='announced'){
 const e={id:'test-only',name:'TEST ONLY',organizer:'TEST ONLY',categories:['craft'],location:{region:'south',city:'台南市',venue:'TEST ONLY'},startsOn:'2027-01-09',endsOn:'2027-01-09',sessions:[{id:'test-session',date:'2027-01-09',startTime:null,endTime:null,endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported',privateNote:'PRIVATE'}],application:{status,url:null,checkedOn:null,evidence:null,deadlineDate:null,deadlineAt:null,waitlistFrom:null,method:null,loginProvider:null,deadlineType:'unpublished',eligibleCategories:[]},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null},sources:[{kind:'organizer_announcement',url:'https://example.com/test-only'}],privateNote:'PRIVATE'};
 if(status==='announced')e.announcement={kind:'organizer_announcement',verification:'direct',url:e.sources[0].url,checkedOn:day,summary:'Synthetic fixture',marketBasis:'Synthetic fixture',privateNote:'PRIVATE'};
 else Object.assign(e.application,{url:'https://example.com/join',checkedOn:day,evidence:'organizer_status'});
 return {schemaVersion:status==='announced'?'1.1.0':'1.0.0',locale:'zh-TW',timezone:'Asia/Taipei',asOfDate:day,coverage:{},labels:{regions:{south:'南部'},categories:{craft:'手作'},statuses:status==='announced'?{open:'招募中',announced:'活動預告'}:{open:'招募中'},verification:{},deadlineTypes:{unpublished:'未公布'},feeVisibility:{unpublished:'未公布'}},events:[e]};
}
async function run(t,{current=fixture(),previous=null,enabled=false,action='publish'}={}){
 const env={MARKET_DATA_BACKEND:'supabase',VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test_only',MARKET_ANNOUNCEMENT_READ:enabled?'1':'0'};
 const fetcher=async(url,options)=>{assert.equal(url,'https://cfmheaxlhyelkedafmul.supabase.co/rest/v1/rpc/market_read_bundle');assert.equal(options.body,'{}');return {ok:true,json:async()=>({current,previous,action,versionId:'2',epoch:'2',publishedAt:day+'T12:00:00+08:00',seenIds:[],draft:{privateNote:'PRIVATE'}})}};
 const server=createServer(createPublicHandler({env,fetcher,now}));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))});
 // Each fixture has a short-lived loopback listener. Avoid reusing a pooled socket after teardown.
 return (path,options={})=>fetch('http://127.0.0.1:'+server.address().port+path,{
  ...options,headers:{Connection:'close',...options.headers}
 });
}
test('default read rejects new schema even with query opt-in',async t=>{const get=await run(t);assert.equal((await get('/api/v1/snapshot?allowAnnouncements=1')).status,503)});
test('legacy HTTP read still works with either server setting',async t=>{for(const enabled of [false,true]){const get=await run(t,{current:fixture('open'),enabled});const res=await get('/api/v1/snapshot');assert.equal(res.status,200);assert.equal((await res.json()).schemaVersion,'1.0.0')}});
test('opt-in snapshot preserves public evidence and strips extra fields',async t=>{const get=await run(t,{enabled:true});const res=await get('/api/v1/snapshot');assert.equal(res.status,200);const raw=await res.text();assert.ok(!raw.includes('PRIVATE'));const d=validateDisplaySnapshot(JSON.parse(raw));assert.equal(d.events[0].announcement.checkedOn,day);assert.equal(d.events[0].application.checkedOn,null)});
test('announcement filter, detail and sessions HTTP responses',async t=>{const get=await run(t,{enabled:true});const list=await (await get('/api/v1/markets?status=announced')).json();assert.equal(list.total,1);assert.equal(list.items[0].derivedStatus,'announced');assert.equal(list.items[0].nextDeadline,null);assert.equal((await (await get('/api/v1/markets?status=open')).json()).total,0);assert.equal((await (await get('/api/v1/markets/test-only')).json()).derivedStatus,'announced');assert.equal((await (await get('/api/v1/markets/test-only/sessions')).json()).items[0].derivedStatus,'announced')});
test('legacy mode rejects announced filter',async t=>{const get=await run(t,{current:fixture('open')});assert.equal((await get('/api/v1/markets?status=announced')).status,400)});
test('invalid announcement evidence fails closed',async t=>{const current=fixture();current.events[0].announcement.url='https://example.com/wrong';const get=await run(t,{current,enabled:true});assert.equal((await get('/api/v1/snapshot')).status,503)});
test('v1.1 update from legacy identifies status change',async t=>{const get=await run(t,{enabled:true,previous:fixture('open')});const r=await (await get('/api/v1/updates')).json();assert.equal(r.items[0].kind,'changed');assert.ok(r.items[0].fields.includes('application.status'))});
test('rollback to legacy supports read without fake update',async t=>{const get=await run(t,{enabled:true,current:fixture('open'),action:'rollback'});assert.equal((await (await get('/api/v1/snapshot')).json()).schemaVersion,'1.0.0');assert.deepEqual((await (await get('/api/v1/updates')).json()).items,[])});
test('read-only method, rewrite, ETag and pagination preserved',async t=>{const get=await run(t,{enabled:true});assert.equal((await get('/api/v1/snapshot',{method:'POST'})).status,405);const res=await get('/api/market-read?_marketRoute=/snapshot');assert.equal(res.status,200);assert.equal((await get('/api/v1/snapshot',{headers:{'If-None-Match':res.headers.get('etag')}})).status,304);assert.equal((await get('/api/v1/markets?view=old')).status,409)});

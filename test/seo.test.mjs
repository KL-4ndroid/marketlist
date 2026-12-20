import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicDisplaySnapshot} from '../public/data.js';
import {createSeoHandler} from '../api/market-seo.js';
import {seoOrigin,liveIndexEnabled,marketMeta,renderLiveDetail,sitemapXml,pageMeta} from '../backend/public/seo.mjs';
const template=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const fixture=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const time=new Date('2026-12-18T10:00:00+08:00');
const snapshot=publicDisplaySnapshot(fixture,time),origin='https://market.example.invalid',host='market.example.invalid';
const env={SUPABASE_URL:'https://fvdufmvoaiypgaxnuixz.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_fixture_only',SITE_URL:origin,MARKET_SEO_INDEX:'1',VERCEL_ENV:'production',MARKET_SNAPSHOT_API:'/api/v1/snapshot',MARKET_DATA_BACKEND:'supabase'};
async function call(handler,url,{method='GET',hostValue=host}={}){
 let result={};
 await handler({url,method,headers:{host:hostValue}},{writeHead(status,headers){result={status,headers}},end(body){result.body=body}});
 return result;
}
const handler=(overrides={},readPublicSnapshot=async()=>snapshot)=>createSeoHandler({env:{...env,...overrides},now:()=>time,template:async()=>template,readPublicSnapshot});
test('canonical HTTPS origin and opt-in production indexing, private/preview defaults',()=>{
 assert.equal(seoOrigin(origin),origin);
 for(const value of ['http://market.example.invalid','https://market.example.invalid/foo','https://a:b@market.example.invalid','https://market.example.invalid/?foo=1'])assert.throws(()=>seoOrigin(value));
 assert.equal(liveIndexEnabled(env,host),true);
 assert.equal(liveIndexEnabled({...env,MARKET_SEO_INDEX:''},host),false);
 assert.equal(liveIndexEnabled({...env,VERCEL_ENV:'preview'},host),false);
 assert.equal(liveIndexEnabled(env,'other.example.invalid'),false);
 assert.equal(liveIndexEnabled({...env,SITE_URL:''},host),false);
 assert.equal(new Set(Object.values(pageMeta).map(p=>p.title)).size,Object.keys(pageMeta).length);
 assert.equal(new Set(Object.values(pageMeta).map(p=>p.desc)).size,Object.keys(pageMeta).length);
});
test('live HTML provides truthfully derived status, canonical and breadcrumb without JS; no fake Event offers',async()=>{
 const id='g9-chiayi-2027-good-life',e=snapshot.events.find(e=>e.id===id);
 assert.ok(e);
 const r=await call(handler(),'/api/market-seo?_seoRoute=detail&_seoId='+id);
 assert.equal(r.status,200);
 assert.match(r.body,/<title>[^<]*市集日和<\/title>/);
 assert.ok(r.body.includes(e.name));
 assert.match(r.body,/候補開始：2026-12-14/);
 assert.match(r.body,/一般報名期限：2026-12-13/);
 assert.match(r.body,/公開招募狀態：候補/);
 assert.match(r.body,/BreadcrumbList/);
 assert.ok(r.body.includes('href="'+origin+'/markets/'+id+'"'));
 assert.match(r.body,/name="market-snapshot-api" content="\/api\/v1\/snapshot"/);
 assert.doesNotMatch(r.body,/noindex|"@type":"Event"|"@type":"Offer"/);
 assert.match(r.body,/招募狀態為推算/);
 assert.ok(marketMeta(e,time).desc.includes(e.location.city));
});
test('prelaunch, preview and alternate hostname are noindex; sitemap disabled',async()=>{
 for(const [overrides,h] of [[{MARKET_SEO_INDEX:''},host],[{VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co'},host],[{},'preview.example.invalid'],[{SITE_URL:''},host]]){
  const f=handler(overrides);
  const r=await call(f,'/api/market-seo?_seoRoute=detail&_seoId=g9-chiayi-2027-good-life',{hostValue:h});
  assert.equal(r.status,200);
  assert.match(r.body,/name="robots" content="noindex,follow"/);
  assert.match(r.headers['X-Robots-Tag'],/noindex/);
  assert.equal((await call(f,'/api/market-seo?_seoRoute=sitemap',{hostValue:h})).status,404);
 }
});
test('dynamic sitemap contains exactly current canonical public event URLs plus four public core routes',async()=>{
 const r=await call(handler(),'/api/market-seo?_seoRoute=sitemap');
 assert.equal(r.status,200);assert.match(r.headers['Content-Type'],/application\/xml/);
 assert.equal((r.body.match(/<loc>/g)||[]).length,snapshot.events.length+4);
 for(const e of snapshot.events)assert.ok(r.body.includes(origin+'/markets/'+e.id+'</loc>'));
 for(const path of ['/favorites','/feedback','/admin','?q=','<lastmod>'])assert.ok(!r.body.includes(path));
 assert.ok(!r.body.includes('circle-market-20261211</loc>'));
 assert.equal(r.body,sitemapXml(origin,snapshot.events));
});
test('unknown detail is HTTP 404 noindex, failed snapshot is HTTP 503 not empty sitemap, reads only',async()=>{
 let reads=0;const f=handler({},async()=>{reads++;return snapshot});
 const bad=await call(f,'/api/market-seo?_seoRoute=detail&_seoId=not-a-market');
 assert.equal(bad.status,404);assert.match(bad.body,/noindex/);assert.match(bad.body,/目前不在公開資料中/);
 assert.equal((await call(f,'/api/market-seo?_seoRoute=detail&_seoId=../../admin')).status,404);
 assert.equal((await call(f,'/api/market-seo?_seoRoute=sitemap',{method:'POST'})).status,405);
 assert.equal(reads,1);
 const head=await call(f,'/api/market-seo?_seoRoute=sitemap',{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.body,undefined);
 const failure=handler({},async()=>{throw Error('secret internal error')});
 for(const route of ['sitemap','detail&_seoId=g9-chiayi-2027-good-life']){
  const r=await call(failure,'/api/market-seo?_seoRoute='+route);
  assert.equal(r.status,503);assert.equal(r.headers['Retry-After'],'60');assert.doesNotMatch(r.body,/secret internal error|<urlset/);
 }
});
test('HTML and JSON-LD escape hostile strings and source URLs',()=>{
 const e=structuredClone(snapshot.events[0]);e.name='測試 </script><img src=x onerror=alert(1)>';e.sources=[{url:'javascript:alert(1)',kind:'test'}];
 const r=renderLiveDetail(template,{...snapshot,events:[e]},e.id,time,{origin,indexable:true});
 assert.equal(r.status,200);assert.doesNotMatch(r.html,/<img src=x onerror=|href="javascript:/);
 assert.match(r.html,/&lt;\/script&gt;/);
 assert.match(r.html,/\\u003c\/script>/);
});

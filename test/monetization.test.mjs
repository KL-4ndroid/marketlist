import test from 'node:test';
import assert from 'node:assert/strict';
import {publicConfig,adsTxt,routePlacement,activePartner} from '../public/monetization-config.js';
const env={VERCEL_ENV:'production',SITE_URL:'https://marketlist-beta.vercel.app',MARKET_SEO_INDEX:'1',MARKET_ADS_ENABLED:'1',MARKET_ADS_PRIVACY_READY:'1',MARKET_ADS_PRIVACY_OPERATOR:'測試限定營運者',MARKET_ADS_PRIVACY_CONTACT:'test@example.invalid',MARKET_ADS_GOOGLE_READY:'1',MARKET_ADS_CMP_READY:'1',MARKET_ADS_GOOGLE_CLIENT:'ca-pub-0000000000000001',MARKET_ADS_GOOGLE_SLOT:'0000000001',SECRET_KEY:'must-not-appear'};
const cfg=publicConfig(env);
test('monetization defaults off and cannot run in Preview, fixture or SEO-locked Production',()=>{
 for(const [v,o] of [[{},{}],[{...env,VERCEL_ENV:'preview'},{}],[env,{fixture:true}],[{...env,MARKET_SEO_INDEX:'0'},{}]]){
  const c=publicConfig(v,o);assert.equal(c.enabled,false);assert.equal(c.google,null);assert.equal(adsTxt(c),null);assert.deepEqual(c.partners,[]);
 }
});
test('AdSense only accepts public IDs, approval and CMP gates; ads.txt uses publisher ID',()=>{
 assert.deepEqual(cfg.google,{client:env.MARKET_ADS_GOOGLE_CLIENT,slots:{home:env.MARKET_ADS_GOOGLE_SLOT,markets:env.MARKET_ADS_GOOGLE_SLOT}});
 assert.equal(adsTxt(cfg),'google.com, pub-0000000000000001, DIRECT, f08c47fec0942fa0\n');
 for(const patch of [{MARKET_ADS_GOOGLE_READY:'0'},{MARKET_ADS_CMP_READY:'0'},{MARKET_ADS_ENABLED:'0'},{MARKET_ADS_PRIVACY_READY:'0'},{MARKET_ADS_PRIVACY_CONTACT:''},{MARKET_ADS_PRIVACY_OPERATOR:''},{MARKET_ADS_GOOGLE_SLOT:'bad'},{MARKET_ADS_GOOGLE_CLIENT:'bad'}])assert.equal(publicConfig({...env,...patch}).google,null);
 assert.equal(JSON.stringify(cfg).includes(env.SECRET_KEY),false);
});
test('commercial routes exclude private, admin, report and unknown pages',()=>{
 for(const p of ['/favorites','/admin/','/feedback','/privacy/','/api/v1/snapshot','/markets/a/other'])assert.equal(routePlacement(p),null);
 assert.equal(routePlacement('/'),'home');assert.equal(routePlacement('/markets'),'markets');assert.equal(routePlacement('/markets/valid-id'),'detail');assert.equal(routePlacement('/calendar'),'calendar');
});
test('partner links require HTTPS, valid provider, explicit placement and expiry; expired links are not returned',()=>{
 const base={provider:'shopee',title:'測試限定合作',url:'https://shopee.tw/example',until:'2027-01-01',placement:'home'};
 const rows=[base,{...base,url:'javascript:alert(1)'},{...base,url:'https://shopee.tw.evil.invalid/'},{...base,placement:'favorites'},{...base,provider:'unknown'},{...base,url:'https://user:pass@shopee.tw/'},{...base,until:'bad'},{...base,until:'2026-12-01',placement:'markets'}];
 const c=publicConfig({...env,MARKET_ADS_PARTNERS:JSON.stringify(rows)});
 assert.equal(c.partners.length,2);assert.ok(activePartner(c,'home',new Date('2026-12-18T12:00:00+08:00')));assert.equal(activePartner(c,'home',new Date('2027-01-02T00:00:00+08:00')),null);assert.equal(activePartner(c,'markets',new Date('2026-12-18T12:00:00+08:00')),null);
});

test('browser module statically contains no Google delivery loader',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../public/monetization.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/googleSlot|mountGoogle|adsbygoogle|googlesyndication|createElement\(['"]script|node\(['"]script/);
});

import {createCommercialRevalidator} from '../public/monetization-config.js';
import {selectBanner} from '../public/banner-config.js';
import {disableLatestAdvertising} from '../public/admin/advertising.js';

test('emergency disable reads latest revision and preserves saved settings; conflicts never overwrite',async()=>{
 const latest={revision:'9',settings:{enabled:true,partners:[{title:'new'}],googleEnabled:true}};
 const calls=[];const request=async(...args)=>{calls.push(args);return args.length===1?latest:{...latest,revision:'10',settings:args[1].body.settings}};
 const result=await disableLatestAdvertising(request);assert.equal(result.settings.enabled,false);
 assert.deepEqual(calls[1][1].body,{expectedRevision:'9',settings:{...latest.settings,enabled:false}});
 assert.equal(latest.settings.enabled,true);
 let writes=0;await assert.rejects(disableLatestAdvertising(async(...args)=>{if(args.length===1)return latest;writes++;throw Error('stale_base')}),/stale_base/);assert.equal(writes,1);
 for(const invalid of [null,{revision:'bad',settings:latest.settings},{revision:'9',settings:{}}])await assert.rejects(disableLatestAdvertising(async(...args)=>{assert.equal(args.length,1);return invalid}),/回應不完整/);
 const off={...latest,settings:{...latest.settings,enabled:false}};assert.equal(await disableLatestAdvertising(async(...args)=>{assert.equal(args.length,1);return off}),off);
 await assert.rejects(disableLatestAdvertising(async()=>{throw Error('offline')}),/offline/);
});
function fakeClock(start){let time=start,id=0;const jobs=new Map();return {now:()=>time,schedule:(fn,ms)=>{jobs.set(++id,{fn,at:time+ms});return id},cancel:i=>jobs.delete(i),async advance(ms){const end=time+ms;while(true){const next=[...jobs].filter(([,j])=>j.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;time=next[1].at;jobs.delete(next[0]);next[1].fn();for(let i=0;i<12;i++)await Promise.resolve()}time=end;}}}
test('configuration checks coalesce, throttle, revoke on failure and recover without third-party calls',async()=>{
 const clock=fakeClock(0);let calls=0,fail=false,shown;const config={enabled:true,partners:[],banners:[]};
 const c=createCommercialRevalidator({...clock,visible:()=>true,load:async()=>{calls++;if(fail)throw Error('offline');return config},apply:v=>{shown=v}});
 const first=c.refresh(true);assert.equal(c.refresh(true),first);await first;assert.equal(calls,1);assert.equal(shown,config);
 c.refresh();assert.equal(calls,1);fail=true;await clock.advance(60000);assert.equal(calls,2);assert.equal(shown,null);
 fail=false;await clock.advance(60000);assert.equal(shown,config);assert.equal(calls,3);
});
test('Taipei midnight removes expired campaign without waiting for configuration poll',async()=>{
 const clock=fakeClock(Date.parse('2026-12-20T23:59:59.900+08:00'));let shown,calls=0;
 const partner={provider:'sponsor',title:'test',url:'https://example.invalid',placement:'home',until:'2026-12-20'};
 const banner={id:'a'.repeat(32),title:'test',brand:'test',alt:'test',desktop:'b'.repeat(64)+'.webp',placements:['HOME-D01'],from:'2026-12-20',until:'2026-12-20',priority:1,enabled:true};
 let shownBanner;const config={enabled:true,partners:[partner],banners:[banner]};
 const c=createCommercialRevalidator({...clock,visible:()=>true,load:async()=>{calls++;return config},apply:v=>{shown=v&&activePartner(v,'home',new Date(clock.now()));shownBanner=v&&selectBanner(v.banners,'home',new Date(clock.now()))}});
 await c.refresh(true);assert.ok(shown);assert.ok(shownBanner);await clock.advance(99);assert.ok(shown);assert.ok(shownBanner);await clock.advance(1);assert.equal(shown,null);assert.equal(shownBanner,null);assert.equal(calls,1);
});
test('hidden tab drops content, ignores late response, and times out a hung check',async()=>{
 const clock=fakeClock(0);let visible=true,shown,resolve,signal;const config={enabled:true,partners:[],banners:[]};
 const c=createCommercialRevalidator({...clock,visible:()=>visible,load:s=>{signal=s;return new Promise(r=>{resolve=r})},apply:v=>{shown=v}});
 const old=c.refresh(true);await Promise.resolve();visible=false;c.visibility();assert.equal(signal.aborted,true);assert.equal(shown,null);resolve(config);await old;assert.equal(shown,null);
 visible=true;const fresh=c.visibility();await Promise.resolve();resolve(config);await fresh;assert.equal(shown,config);
 const hung=c.refresh(true);await Promise.resolve();await clock.advance(10000);await hung;assert.equal(signal.aborted,true);assert.equal(shown,null);
});

test('destination confirmation uses parsed host and full URL without network or new allowlist',async()=>{
 const {destinationConfirmation}=await import('../public/admin/advertising.js');
 const text=destinationConfirmation({partners:[{url:'https://例子.tw/path?x=1'},{url:'https://other.invalid/'}],banners:[{url:''},{url:'https://brand.invalid/a'}]});
 assert.match(text,/xn--/);assert.match(text,/other\.invalid/);assert.match(text,/brand\.invalid\/a/);
 assert.equal(destinationConfirmation({}), '');
 for(const url of ['javascript:alert(1)','https://user:pass@host.invalid/','https://host.invalid:444/','bad'])assert.throws(()=>destinationConfirmation({partners:[{url}]}),/HTTPS/);
});
test('admin and privacy distinguish Google settings from delivery and preserve confirmation wiring',async()=>{
 const {readFile}=await import('node:fs/promises');
 const read=p=>readFile(new URL(p,import.meta.url),'utf8');
 const [admin,html,privacy]=await Promise.all([read('../public/admin/advertising.js'),read('../public/admin/index.html'),read('../public/privacy/index.html')]);
 assert.match(admin,/AdSense 設定：/);assert.match(admin,/adsGoogleSafety'\)\.hidden=false/);assert.match(admin,/destinations=destinationConfirmation\(settings\)/);assert.match(admin,/if\(!confirm\(/);
 assert.match(html,/實際投放：安全鎖阻擋/);assert.match(privacy,/不會由本站廣告前端載入/);assert.match(privacy,/未來若另行核准/);assert.doesNotMatch(privacy,/第三方廣告程式在公開頁面執行/);
});

test('commercial removal transfers owned focus to adjacent heading or main without scrolling; unrelated focus is untouched',async()=>{
 const {removeCommercialContent}=await import('../public/monetization-config.js');
 const doc={activeElement:null};let removed=0,focused=0,blur;
 const heading={isConnected:true,closest:()=>null,hasAttribute:()=>false,setAttribute:(k,v)=>assert.deepEqual([k,v],['tabindex','-1']),removeAttribute:k=>assert.equal(k,'tabindex'),focus:o=>{assert.deepEqual(o,{preventScroll:true});doc.activeElement=heading;focused++},addEventListener:(e,fn,o)=>{assert.equal(e,'blur');assert.equal(o.once,true);blur=fn}};
 const root={isConnected:true,hasAttribute:()=>true,focus:o=>{assert.equal(o.preventScroll,true);doc.activeElement=root;focused++}};
 const link={};const ad={contains:v=>v===link,previousElementSibling:{closest:()=>null,matches:()=>false,querySelector:()=>heading},remove:()=>removed++};
 doc.activeElement=link;removeCommercialContent(ad,root,doc);assert.equal(doc.activeElement,heading);blur();assert.equal(removed,1);
 doc.activeElement=link;ad.previousElementSibling=null;removeCommercialContent(ad,root,doc);assert.equal(doc.activeElement,root);
 doc.activeElement={};removeCommercialContent(ad,root,doc);assert.equal(focused,2);assert.equal(removed,3);
});

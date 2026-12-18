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

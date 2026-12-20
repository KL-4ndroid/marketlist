import test from 'node:test';
import assert from 'node:assert/strict';
import {bannerRecord,activeBanners,selectBanner,bannerAssetPath} from '../public/banner-config.js';
import {normalizeAdsSettings,adsProjection} from '../backend/repository/advertising.mjs';
import {publicIPv4,importImage,canonicalImage} from '../backend/repository/banner-image.mjs';
const banner={id:'a'.repeat(32),title:'Fixture',brand:'Fixture',alt:'Fixture',desktop:'b'.repeat(64)+'.webp',mobile:'',url:'',placements:['HOME-D01'],from:'2026-12-18',until:'2026-12-18',priority:1,enabled:true};
test('banner strict shape and Taipei boundary',()=>{
 assert.ok(bannerRecord(banner));
 for(const patch of [{desktop:'https://example.com/a.webp'},{url:'javascript:alert(1)'},{from:'2026-02-30'},{priority:0},{placements:['admin']},{enabled:'true'},{extra:true}])assert.equal(bannerRecord({...banner,...patch}),null);
 assert.equal(activeBanners([banner],new Date('2026-12-17T15:59:59Z')).length,0);
 assert.equal(selectBanner([banner],'home',new Date('2026-12-17T16:00:00Z')).id,banner.id);
 assert.equal(activeBanners([banner],new Date('2026-12-18T16:00:00Z')).length,0);
 assert.equal(selectBanner([banner],'markets',new Date('2026-12-18T00:00:00Z')),null);
 assert.equal(bannerAssetPath('../private'),null);
});
test('duplicate campaign IDs rejected and public gate stays closed',()=>{
 assert.throws(()=>normalizeAdsSettings({banners:[banner,banner]}),{status:422});
 const cfg=adsProjection({VERCEL_ENV:'production',SITE_URL:'https://example.com',MARKET_SEO_INDEX:'0',MARKET_BANNER_ASSETS_READY:'1'},{settings:{banners:[banner]}});
 assert.deepEqual(cfg.banners,[]);assert.equal(cfg.google,null);
});
test('SSRF special-use address rejection before network request',async()=>{
 for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','192.168.1.1','172.16.0.1','100.64.0.1','192.0.2.1','198.18.0.1','::1','::ffff:127.0.0.1'])assert.equal(publicIPv4(ip),false,ip);
 assert.equal(publicIPv4('8.8.8.8'),true);
 await assert.rejects(importImage('https://example.com/image.png',{resolve:async()=>[{address:'127.0.0.1',family:4}],httpsRequest:()=>assert.fail('network must not be used')}),{status:422});
 await assert.rejects(importImage('http://example.com/image.png'),{status:422});
 await assert.rejects(canonicalImage(Buffer.alloc(2*1024*1024+1),{decoder:()=>assert.fail('decoder must not be called')}),{status:413});
});

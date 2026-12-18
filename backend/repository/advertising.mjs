import {bannerRecord,activeBanners} from '../../public/banner-config.js';
import {publicConfig,disabledConfig,partnerRecord,privacyContact} from '../../public/monetization-config.js';
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const allowed=['enabled','googleEnabled','googleClient','homeSlot','marketsSlot','googleReady','cmpReady','privacyReady','operator','contact','partners','banners'];
const bools=['enabled','googleEnabled','googleReady','cmpReady','privacyReady'];
const limits={googleClient:23,homeSlot:10,marketsSlot:10,operator:100,contact:254};
const invalid=message=>{throw Object.assign(Error(message),{status:422})};
export function normalizeAdsSettings(input){
 if(!isObject(input)||Object.keys(input).some(k=>!allowed.includes(k)))invalid('廣告設定欄位不符');
 const d={};
 for(const k of bools){if(input[k]!==undefined&&typeof input[k]!=='boolean')invalid('開關格式不符');d[k]=input[k]===true}
 for(const [k,max] of Object.entries(limits)){const v=input[k]??'';if(typeof v!=='string'||v.trim().length>max)invalid('廣告設定文字格式不符');d[k]=v.trim()}
 if(d.googleClient&&!/^ca-pub-\d{16}$/.test(d.googleClient))invalid('Publisher ID 必須為 ca-pub- 加 16 位數字');
 for(const k of ['homeSlot','marketsSlot'])if(d[k]&&!/^\d{10}$/.test(d[k]))invalid('Slot ID 必須為 10 位數字');
 if(d.contact&&!privacyContact({MARKET_ADS_PRIVACY_OPERATOR:d.operator||'operator',MARKET_ADS_PRIVACY_CONTACT:d.contact}))invalid('公開聯絡 Email 格式不符');
 if(input.partners!==undefined&&(!Array.isArray(input.partners)||input.partners.length>12))invalid('合作廣告最多 12 筆');
 d.partners=(input.partners||[]).map(row=>{
  if(!isObject(row)||Object.keys(row).some(k=>!['provider','title','url','from','until','placement','enabled'].includes(k))||(row.enabled!==undefined&&typeof row.enabled!=='boolean'))invalid('合作廣告欄位不符');
  const p=partnerRecord(row);if(!p)invalid('合作廣告名稱、HTTPS 網址、版位或日期不符');
  return {...p,enabled:row.enabled!==false};
 });
 if(input.banners!==undefined&&(!Array.isArray(input.banners)||input.banners.length>8))invalid('自營圖片廣告最多 8 筆');
 d.banners=(input.banners||[]).map(row=>{const b=bannerRecord(row);if(!b)invalid('自營廣告素材、日期或版位格式不符');return b});
 if(new Set(d.banners.map(b=>b.id)).size!==d.banners.length)invalid('自營廣告識別碼重複');
 if(d.enabled&&(!d.privacyReady||!privacyContact({MARKET_ADS_PRIVACY_OPERATOR:d.operator,MARKET_ADS_PRIVACY_CONTACT:d.contact})))invalid('啟用前須確認公開隱私政策與聯絡方式');
 if(d.enabled&&d.googleEnabled&&(!d.googleClient||!(d.homeSlot||d.marketsSlot)||!d.googleReady||!d.cmpReady))invalid('啟用 AdSense 前須完成識別碼、網站審核及適用隱私同意設定');
 return d;
}
export function adsEnvironment(env,s){
 return {VERCEL_ENV:env.VERCEL_ENV,SITE_URL:env.SITE_URL,MARKET_SEO_INDEX:env.MARKET_SEO_INDEX,
 MARKET_ADS_ENABLED:s.enabled?'1':'0',MARKET_ADS_GOOGLE_CLIENT:s.googleClient,
 MARKET_ADS_GOOGLE_HOME_SLOT:s.homeSlot,MARKET_ADS_GOOGLE_MARKETS_SLOT:s.marketsSlot,
 MARKET_ADS_GOOGLE_READY:s.googleEnabled&&s.googleReady?'1':'0',MARKET_ADS_CMP_READY:s.cmpReady?'1':'0',
 MARKET_ADS_PRIVACY_READY:s.privacyReady?'1':'0',MARKET_ADS_PRIVACY_OPERATOR:s.operator,MARKET_ADS_PRIVACY_CONTACT:s.contact,
 MARKET_ADS_PARTNERS:JSON.stringify(s.partners.filter(p=>p.enabled).map(({enabled,...p})=>p))};
}
export function adsProjection(env,record){
 try{
  const s=normalizeAdsSettings(record.settings),cfg=publicConfig(adsEnvironment(env,s));
  // An operator assertion is not a technical privacy boundary. Do not deliver executable
  // advertising configuration on the same origin as private planning storage until reviewed.
  return {...cfg,google:null,banners:cfg.enabled&&env.MARKET_BANNER_ASSETS_READY==='1'?activeBanners(s.banners):[],privacy:cfg.origin&&s.privacyReady?privacyContact(adsEnvironment(env,s)):null};
 }catch{return {...disabledConfig(),banners:[],privacy:null}}
}
export function adsAdminView(env,record){
 if(!record||typeof record.revision!=='string'||!/^\d+$/.test(record.revision)||!isObject(record.settings))throw Error('advertising storage unavailable');
 const settings=normalizeAdsSettings(record.settings),cfg=adsProjection(env,record);
 return {revision:record.revision,settings,updatedAt:record.updatedAt||null,publicEnabled:cfg.enabled,googleDeliveryBlocked:true,bannerAssetsReady:env.MARKET_BANNER_ASSETS_READY==='1',production:env.VERCEL_ENV==='production',indexEnabled:env.MARKET_SEO_INDEX==='1',origin:env.SITE_URL||null,history:(Array.isArray(record.history)?record.history:[]).slice(0,10).map(a=>({revision:String(a.revision),changedAt:a.changed_at,enabled:a.enabled===true,googleEnabled:a.google_enabled===true,partnerCount:a.partner_count}))};
}

import {checkDatabaseBinding} from '../backend/repository/database-binding.mjs';
import {readFile} from 'node:fs/promises';
import {createRemoteRpc} from '../backend/repository/remote-intake.mjs';
import {normalizeAdsSettings,adsAdminView,adsProjection} from '../backend/repository/advertising.mjs';
import {adsTxt,disabledConfig} from '../public/monetization-config.js';
import {autonomousContract,INDEXED_AUTONOMOUS_CONTRACT} from '../backend/repository/autonomous-intake.mjs';
import {timingSafeEqual} from 'node:crypto';
import {canonicalImage,importImage} from '../backend/repository/banner-image.mjs';
import {createBannerStorage,validAsset,MAX_ASSET} from '../backend/repository/banner-storage.mjs';
const escapeHtml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const privacyTemplate=()=>readFile(new URL('../public/privacy/index.html',import.meta.url),'utf8');
const disabled=()=>({...disabledConfig(),banners:[],privacy:null});
const tokenMatches=(req,env)=>{
 const t=env.INTAKE_ADMIN_TOKEN;
 if(typeof t!=='string'||t.length<32||t===env.INTAKE_TOKEN)return false;
 const a=Buffer.from(req.headers?.authorization||''),b=Buffer.from('Bearer '+t);
 return a.length===b.length&&timingSafeEqual(a,b);
};
const originOK=(req,env)=>{
 try{const u=new URL(env.SITE_URL);return u.protocol==='https:'&&u.origin===env.SITE_URL&&req.headers?.host===u.host}catch{return false}
};
// Reuse the existing exact environment/project binding; never trust request headers.
const boundEnvironment=env=>checkDatabaseBinding(env).ok&&env.MARKET_DATA_BACKEND==='supabase'&&env.MARKET_AUTONOMOUS_V10==='review'&&env.INTAKE_AUTO_PUBLISH==='false'&&env.INTAKE_AUTO_POLICY==='risk-v1'&&autonomousContract(env)===INDEXED_AUTONOMOUS_CONTRACT;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
async function input(req,max=32768){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type']||''))fail(415,'需要 application/json');
 if(Number(req.headers?.['content-length'])>max)fail(413,'設定過大');
 let raw;
 if(req.body!==undefined)raw=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body);
 else{const parts=[];let bytes=0;for await(const c of req){const b=Buffer.from(c);bytes+=b.length;if(bytes>max)fail(413,'設定過大');parts.push(b)}raw=Buffer.concat(parts).toString('utf8')}
 if(Buffer.byteLength(raw)>max)fail(413,'設定過大');
 try{return JSON.parse(raw)}catch{fail(400,'JSON 格式錯誤')}
}
export function createAdsHandler({env=process.env,fetcher=fetch,rpc:injected,storage:injectedStorage,convert=canonicalImage,download=importImage,template=privacyTemplate}={}){
 return async(req,res)=>{
  const send=(status,body,type='application/json; charset=utf-8',extra={})=>{
   res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',...extra});
   res.end(req.method==='HEAD'?undefined:type.startsWith('application/json')?JSON.stringify(body):body)
  };
  let route;
  try{
   if(typeof req.url!=='string'||req.url.length>4096)return send(414,{error:'request_uri_too_long'});
   const u=new URL(req.url,'https://market.invalid');
   const routes=u.searchParams.getAll('_adsRoute'),assets=u.searchParams.getAll('_asset');
   if(routes.length>1||assets.length>1)return send(400,{error:'ambiguous_route'});
   const directImage=u.pathname.match(/^\/api\/v1\/advertising\/image\/([a-f0-9]{64}\.webp)$/);
   const pathRoute=directImage?'image':new Map([['/api/v1/admin/advertising','admin'],['/api/v1/admin/advertising/assets','asset'],['/api/v1/advertising','public'],['/privacy','privacy'],['/ads.txt','txt']]).get(u.pathname);
   if(u.pathname!=='/api/market-ads'&&!pathRoute)return send(404,{error:'not_found'});
   if(pathRoute&&routes.length&&routes[0]!==pathRoute)return send(400,{error:'ambiguous_route'});
   if(directImage&&assets.length&&assets[0]!==directImage[1])return send(400,{error:'ambiguous_route'});
   route=pathRoute||routes[0];
   if(!['admin','public','txt','privacy','image','asset'].includes(route))return send(404,{error:'not_found'});
   if(assets.length&&!['image','asset'].includes(route))return send(400,{error:'unexpected_asset'});
   const admin=route==='admin'||route==='asset';
   const imageId=directImage?.[1]||assets[0];
   if(route==='image'&&!validAsset(imageId))return send(404,'Not found','text/plain; charset=utf-8');
   const privacy=async contact=>send(200,(await template()).replace('<!--PUBLIC_PRIVACY_CONTACT-->',contact?'<p>營運者：'+escapeHtml(contact.name)+'；隱私聯絡：<a href="mailto:'+escapeHtml(contact.email)+'">'+escapeHtml(contact.email)+'</a></p>':'<p>公開聯絡資料目前未提供。</p>'),'text/html; charset=utf-8');
   if(!(admin?['GET','POST']:['GET','HEAD']).includes(req.method))return send(405,{error:'method_not_allowed'},'application/json; charset=utf-8',{Allow:admin?'GET, POST':'GET, HEAD'});
   if(admin&&!tokenMatches(req,env))return send(401,{error:'unauthorized'});
   if(admin&&req.method==='POST'&&(req.headers?.['sec-fetch-site']==='cross-site'||(req.headers?.origin&&req.headers.origin!=='https://'+req.headers.host)))return send(403,{error:'origin_refused'});
   if(route==='image'&&(env.MARKET_BANNER_ASSETS_READY!=='1'||env.MARKET_DATA_BACKEND!=='supabase'||env.VERCEL_ENV!=='production'||env.MARKET_SEO_INDEX!=='1'||!originOK(req,env)))return send(404,'Not found','text/plain; charset=utf-8');
   if(!boundEnvironment(env)){
    if(admin)return send(503,{error:'廣告資料庫尚未啟用'});
    if(route==='image')return send(404,'Not found','text/plain; charset=utf-8');
    return route==='privacy'?await privacy(null):route==='txt'?send(404,'Not configured','text/plain; charset=utf-8'):send(200,disabled());
   }
   if(!admin&&(env.VERCEL_ENV!=='production'||!originOK(req,env)))return route==='privacy'?await privacy(null):route==='txt'?send(404,'Not configured','text/plain; charset=utf-8'):send(200,disabled());
   if(route==='asset'){
    if(env.MARKET_BANNER_ASSETS_READY!=='1')return send(503,{error:'素材服務尚未開放'});
    const storage=injectedStorage||createBannerStorage({environment:env.VERCEL_ENV,url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher});
    if(req.method==='GET'){
     if(!validAsset(imageId))return send(404,{error:'not_found'});
     const bytes=await storage.read(imageId);return bytes?send(200,{id:imageId,base64:bytes.toString('base64')}):send(404,{error:'not_found'});
    }
    const d=await input(req,Math.ceil(MAX_ASSET/3)*4+1024);
    if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['url','base64'].includes(k))||Object.keys(d).length!==1)fail(422,'請選擇一種圖片來源');
    let bytes;
    if(typeof d.url==='string')bytes=await download(d.url);
    else if(typeof d.base64==='string'&&d.base64.length<=Math.ceil(MAX_ASSET/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(d.base64)){bytes=Buffer.from(d.base64,'base64');if(bytes.toString('base64')!==d.base64)fail(422,'圖片編碼格式錯誤')}
    else fail(422,'圖片格式錯誤');
    const canonical=await convert(bytes);const id=await storage.putCanonical(canonical);
    return send(201,{id,base64:canonical.toString('base64')});
   }
   const rpc=injected||createRemoteRpc({environment:env.VERCEL_ENV,url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher});
   if(admin&&req.method==='POST'){
    const d=await input(req);
    if(!d||Object.keys(d).some(k=>!['expectedRevision','settings'].includes(k))||typeof d.expectedRevision!=='string'||!/^(0|[1-9]\d{0,18})$/.test(d.expectedRevision)||BigInt(d.expectedRevision)>9223372036854775807n)fail(422,'設定版本不符');
    const settings=normalizeAdsSettings(d.settings);
    // Validate every newly referenced asset, including draft materials. Existing
    // references may be retained while the service is locked, so emergency stop
    // and unrelated settings edits remain possible during a storage outage.
    if(settings.banners.length){
     const previous=await rpc('market_ads_read');
     if(previous?.revision!==d.expectedRevision)fail(409,'stale_base');
     const old=normalizeAdsSettings(previous.settings);
     const known=new Set(old.banners.flatMap(b=>[b.desktop,b.mobile]).filter(Boolean));
     const refs=[...new Set(settings.banners.flatMap(b=>[b.desktop,b.mobile]).filter(Boolean))];
     const newlyEnabled=settings.banners.filter(b=>settings.enabled&&b.enabled&&(!old.enabled||!old.banners.some(p=>p.id===b.id&&p.enabled&&p.desktop===b.desktop&&p.mobile===b.mobile)));
     const check=new Set([...refs.filter(id=>!known.has(id)),...newlyEnabled.flatMap(b=>[b.desktop,b.mobile]).filter(Boolean)]);
     if(check.size){
      if(env.MARKET_BANNER_ASSETS_READY!=='1')fail(422,'素材服務尚未開放，無法新增素材或啟用自營廣告');
      const storage=injectedStorage||createBannerStorage({environment:env.VERCEL_ENV,url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher});
      // Bound concurrency to avoid allocating all images simultaneously.
      const ids=[...check];
      for(let i=0;i<ids.length;i+=2){
       const found=await Promise.all(ids.slice(i,i+2).map(id=>storage.read(id)));
       if(found.some(bytes=>!bytes))fail(422,'找不到廣告素材，請重新匯入圖片');
      }
     }
    }
    const result=await rpc('market_ads_save',{expected_revision:d.expectedRevision,new_settings:settings});
    if(result?.error==='stale_base')fail(409,'stale_base');
    return send(200,adsAdminView(env,result));
   }
   const record=await rpc('market_ads_read');
   if(admin)return send(200,adsAdminView(env,record));
   const cfg=adsProjection(env,record);
   if(route==='image'){
    if(!cfg.enabled||!cfg.banners?.some(b=>b.desktop===imageId||b.mobile===imageId))return send(404,'Not found','text/plain; charset=utf-8');
    const storage=injectedStorage||createBannerStorage({environment:env.VERCEL_ENV,url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher});
    const bytes=await storage.read(imageId);
    return bytes?send(200,bytes,'image/webp',{'Cross-Origin-Resource-Policy':'same-origin','Content-Length':String(bytes.length)}):send(404,'Not found','text/plain; charset=utf-8');
   }
   if(route==='privacy')return await privacy(cfg.privacy);
   if(route==='txt'){const value=adsTxt(cfg);return value?send(200,value,'text/plain; charset=utf-8'):send(404,'Not configured','text/plain; charset=utf-8')}
   return send(200,cfg);
  }catch(e){
   if(res.headersSent)return res.end();
   if(route==='admin'||route==='asset')return send(e.status||503,{error:e.status===409?'stale_base':e.status===422||e.status===400||e.status===413||e.status===415?e.message:'廣告設定服務暫時不可用'});
   if(route==='privacy')return send(503,'隱私資訊暫時無法讀取，請稍後重試。','text/plain; charset=utf-8',{'Retry-After':'60'});
   if(route==='image')return send(503,'Temporarily unavailable','text/plain; charset=utf-8',{'Retry-After':'60'});
   if(route==='txt')return send(503,'Temporarily unavailable','text/plain; charset=utf-8',{'Retry-After':'60'});
   return send(200,disabled());
  }
 };
}
export default createAdsHandler();

import {checkDatabaseBinding} from '../backend/repository/database-binding.mjs';
// Read-only rendering adapter over the existing public view. No new storage or writes.
import {readFile} from 'node:fs/promises';
import {createSupabaseRepository} from '../backend/repository/supabase.mjs';
import {buildPublicView} from '../backend/public/api.mjs';
import {BRAND,seoOrigin,liveIndexEnabled,renderShell,renderLiveDetail,sitemapXml} from '../backend/public/seo.mjs';

const getTemplate=()=>readFile(new URL('../public/index.html',import.meta.url),'utf8');
export function createSeoHandler({env=process.env,fetcher=fetch,now=()=>new Date(),template=getTemplate,readPublicSnapshot}={}){
 const readSnapshot=readPublicSnapshot|| (async time=>{
  const allowAnnouncements=env.MARKET_ANNOUNCEMENT_READ==='1';
  const store=createSupabaseRepository({environment:env.VERCEL_ENV,url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher,allowAnnouncements});
  return buildPublicView(await store.read(),time,{allowAnnouncements}).snapshot;
 });
 return async(req,res)=>{
  const send=(status,body,type='text/html; charset=utf-8',extra={})=>{
   res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});
   res.end(req.method==='HEAD'?undefined:body);
  };
  try{
   if(!['GET','HEAD'].includes(req.method))return send(405,'Method not allowed','text/plain; charset=utf-8',{Allow:'GET, HEAD','X-Robots-Tag':'noindex'});
   if(typeof req.url!=='string'||req.url.length>4096)return send(414,'Request URI too long','text/plain; charset=utf-8');
   const u=new URL(req.url,'https://market.invalid'),route=u.searchParams.get('_seoRoute'),id=u.searchParams.get('_seoId');
   if(route!=='sitemap'&&(route!=='detail'||!id||!/^[A-Za-z0-9_-]+$/.test(id)))return send(404,'Not found','text/plain; charset=utf-8',{'X-Robots-Tag':'noindex'});
   const origin=seoOrigin(env.SITE_URL),live=env.MARKET_SNAPSHOT_API==='/api/v1/snapshot'&&env.MARKET_DATA_BACKEND==='supabase';
   const indexable=live&&liveIndexEnabled(env,req.headers?.host||'');
   if(route==='sitemap'&&!indexable)return send(404,'Sitemap not enabled','text/plain; charset=utf-8',{'X-Robots-Tag':'noindex'});
   if(!live){
    // Keep the legacy static client shell for deployments without the live API.
    const html=renderShell(await template(),{title:'市集資訊｜'+BRAND,desc:'查看市集日期、費用及原始招募資訊。',head:'<meta name="robots" content="noindex,follow">'});
    return send(200,html,'text/html; charset=utf-8',{'X-Robots-Tag':'noindex, follow'});
   }
   if(!checkDatabaseBinding(env).ok)throw Error('database binding invalid');
   const time=now(),snapshot=await readSnapshot(time);
   if(route==='sitemap')return send(200,sitemapXml(origin,snapshot.events),'application/xml; charset=utf-8');
   const result=renderLiveDetail(await template(),snapshot,id,time,{origin,indexable});
   return send(result.status,result.html,'text/html; charset=utf-8',indexable&&result.status===200?{}:{'X-Robots-Tag':'noindex, follow'});
  }catch{
   // A failed read is never an empty sitemap, a missing market or stale static data.
   let detail=false;try{detail=new URL(req.url,'https://market.invalid').searchParams.get('_seoRoute')==='detail'}catch{}
   if(detail){
    try{
     const html=renderShell(await template(),{title:'市集資訊暫時無法取得｜'+BRAND,desc:'公開資料暫時無法取得，請稍後重試。',body:'<p class="loading" role="status">公開市集資料暫時無法取得，正在嘗試重新讀取…</p>',apiPath:env.MARKET_SNAPSHOT_API==='/api/v1/snapshot'?'/api/v1/snapshot':''});
     return send(503,html,'text/html; charset=utf-8',{'Retry-After':'60','X-Robots-Tag':'noindex'});
    }catch{}
   }
   return send(503,'公開市集資料暫時無法取得，請稍後重試。','text/plain; charset=utf-8',{'Retry-After':'60','X-Robots-Tag':'noindex'});
  }
 };
}
export default createSeoHandler();

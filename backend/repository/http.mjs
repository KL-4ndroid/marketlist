import {servePublic} from '../public/api.mjs';
import {createSupabaseRepository} from './supabase.mjs';
const jsonError=(res,status,error)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({error}))};
export function createPublicHandler({env=process.env,fetcher=fetch,now=()=>new Date()}={}){
 return async(req,res)=>{
  try{
   if(typeof req.url!=='string'||req.url.length>4096)return jsonError(res,414,'request_uri_too_long');
   const url=new URL(req.url,'https://market.invalid');
   // Explicit rewrites use the internal route parameter; only read-only API paths can pass.
   if(url.pathname==='/api/market-read'||url.pathname==='/api/market-read.js'){
    const route=url.searchParams.get('_marketRoute');url.searchParams.delete('_marketRoute');
    if(!route||!/^\/(snapshot|summary|updates|markets(?:\/[A-Za-z0-9_-]+(?:\/sessions)?)?)$/.test(route))return jsonError(res,404,'not_found');
    url.pathname='/api/v1'+route;
   }
   if(env.MARKET_DATA_BACKEND!=='supabase')return jsonError(res,503,'backend_not_enabled');
   const allowAnnouncements=env.MARKET_ANNOUNCEMENT_READ==='1';
   const store=createSupabaseRepository({url:env.SUPABASE_URL,secretKey:env.SUPABASE_SECRET_KEY,fetcher,allowAnnouncements});
   if(!await servePublic(req,res,url,store,now(),{allowAnnouncements}))return jsonError(res,404,'not_found');
  }catch{if(!res.headersSent)jsonError(res,503,'market_data_unavailable');else res.end()}
 };
}

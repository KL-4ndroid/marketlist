import {checkDatabaseBinding} from './database-binding.mjs';
import {createHash} from 'node:crypto';
export const MAX_ASSET=2*1024*1024;
export const BUCKET='market-banner-assets';
export const validAsset=id=>typeof id==='string'&&/^[a-f0-9]{64}\.webp$/.test(id);
export const assetId=bytes=>createHash('sha256').update(bytes).digest('hex')+'.webp';
// The storage adapter accepts only canonical, previously decoded/re-encoded WebP.
// It never accepts a caller-supplied host, bucket, path or credential.
export function createBannerStorage({environment,url,secretKey,fetcher=fetch}){
 if(!checkDatabaseBinding({VERCEL_ENV:environment,SUPABASE_URL:url,SUPABASE_SECRET_KEY:secretKey}).ok)throw Error('database binding invalid');
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!/^sb_secret_/.test(secretKey||''))throw Error('storage configuration invalid');
 const headers={apikey:secretKey};
 const base=u.origin+'/storage/v1/object/';
 const path=id=>{if(!validAsset(id))throw Error('invalid asset');return BUCKET+'/'+id};
 async function read(id){
  const r=await fetcher(base+'authenticated/'+path(id),{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(r.status===404)return null;
  if(!r.ok)throw Error('asset read failed');
  if(Number(r.headers.get('content-length'))>MAX_ASSET||!r.body)throw Error('invalid asset size');
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_ASSET)throw Error('asset too large');chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
  const bytes=Buffer.concat(chunks);
  if(assetId(bytes)!==id||bytes.length<12||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('asset integrity failed');
  return bytes;
 }
 async function putCanonical(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>MAX_ASSET||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('invalid canonical asset');
  const id=assetId(bytes);
  const r=await fetcher(base+path(id),{method:'POST',headers:{...headers,'Content-Type':'image/webp','x-upsert':'false'},body:bytes,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok){const existing=await read(id);if(!existing)throw Error('asset write failed')}
  return id;
 }
 return {read,putCanonical};
}

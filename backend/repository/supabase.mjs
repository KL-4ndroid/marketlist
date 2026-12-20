import {checkDatabaseBinding} from './database-binding.mjs';
import {validateSnapshot,validateDisplaySnapshot} from '../../public/data.js';
import {digest} from '../intake/engine.mjs';
// Only instantiated on the server. Never accept URL/key from an HTTP request.
export function createSupabaseRepository({environment,url,secretKey,fetcher=fetch,timeoutMs=8000,allowAnnouncements=false}={}){
 if(!checkDatabaseBinding({VERCEL_ENV:environment,SUPABASE_URL:url,SUPABASE_SECRET_KEY:secretKey}).ok)throw Error('database binding invalid');
 let u;try{u=new URL(url)}catch{throw Error('Supabase configuration missing')}
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||typeof secretKey!=='string'||!secretKey.startsWith('sb_secret_'))throw Error('Supabase server configuration invalid');
 return {async read(){
  const response=await fetcher(u.origin+'/rest/v1/rpc/market_read_bundle',{method:'POST',headers:{apikey:secretKey,'Content-Type':'application/json',Accept:'application/json'},body:'{}',signal:AbortSignal.timeout(timeoutMs),redirect:'error',cache:'no-store'});
  if(!response.ok)throw Error('Supabase read unavailable');
  const bundle=await response.json();
  if(!bundle||!['publish','rollback'].includes(bundle.action)||typeof bundle.versionId!=='string'||typeof bundle.epoch!=='string'||!Number.isFinite(Date.parse(bundle.publishedAt))||!Array.isArray(bundle.seenIds)||!bundle.seenIds.every(x=>typeof x==='string'))throw Error('Published database snapshot unavailable');
  const validate=allowAnnouncements?validateDisplaySnapshot:validateSnapshot;
  const current=validate(bundle.current),hash=digest(current),versions={[hash]:current};
  let previousHash=null;if(bundle.previous){const p=validate(bundle.previous);previousHash=digest(p);versions[previousHash]=p}
  return {current,versions,...(bundle.firstCollected===undefined?{}:{firstCollected:bundle.firstCollected}),seenIds:bundle.seenIds,history:[{action:bundle.action,versionHash:hash,previousHash,at:bundle.publishedAt}],databaseVersion:bundle.versionId,databaseEpoch:bundle.epoch};
 }};
}

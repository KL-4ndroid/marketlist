// DEV review only. No receipt, publication, Drive delivery or runtime worker changes.
import {createHash} from 'node:crypto';
import {digest,validateIndexedCandidate} from '../intake/engine.mjs';
import {createIntegratedReviewHandler} from './integrated-review-http.mjs';
const origin='https://cfmheaxlhyelkedafmul.supabase.co';
const version=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const sha=b=>createHash('sha256').update(b).digest('hex');
const tokenValid=t=>typeof t==='string'&&t.length>=32&&!/[\r\n]/.test(t);
export const REVIEW_PATH='/api/market-announcement-review';
export function createIntegratedReviewRoute({env=process.env,fetcher=fetch,now=()=>new Date()}={}){
 const enabled=env.MARKET_INTEGRATED_REVIEW_DEV==='1'&&env.VERCEL_ENV==='preview'&&env.MARKET_DATA_BACKEND==='supabase'&&env.SUPABASE_URL===origin&&env.MARKET_AUTONOMOUS_TARGET==='dev-preview'&&env.MARKET_AUTONOMOUS_CONTRACT==='risk-v1-bound-3'&&tokenValid(env.INTAKE_ADMIN_TOKEN)&&tokenValid(env.INTAKE_TOKEN)&&env.INTAKE_TOKEN!==env.INTAKE_ADMIN_TOKEN&&typeof env.SUPABASE_SECRET_KEY==='string'&&env.SUPABASE_SECRET_KEY.startsWith('sb_secret_');
 const getBaseline=async()=>{
  // Only this fixed read RPC, never a generic caller-selected RPC name.
  const r=await fetcher(origin+'/rest/v1/rpc/market_read_bundle',{method:'POST',headers:{apikey:env.SUPABASE_SECRET_KEY,'Content-Type':'application/json',Accept:'application/json'},body:'{}',signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store'});
  if(!r.ok)throw Error('read_bundle_failed');
  const b=await r.json();
  if(!b?.current||b.current.schemaVersion!=='1.0.0'||b.action!=='publish'||!version(b.versionId)||!version(b.epoch))throw Error('baseline_unavailable');
  validateIndexedCandidate(b.current,{allowEmpty:true});
  const binding={target:'dev-preview',baseVersion:b.versionId,baseEpoch:b.epoch,baseHash:digest(b.current)};
  const baseBytes=Buffer.from(JSON.stringify({contract:'risk-v1-bound-3',...binding,snapshot:b.current}),'utf8');
  // This raw hash is of the reconstructed database envelope, NOT a Drive approved-base file.
  return {baseBytes,approvedBinding:{...binding,baseRawSha256:sha(baseBytes)}};
 };
 return createIntegratedReviewHandler({enabled,token:env.INTAKE_ADMIN_TOKEN,getBaseline,now,paths:[REVIEW_PATH,REVIEW_PATH+'.js'],baselineSource:'server-reconstructed-db-envelope'});
}

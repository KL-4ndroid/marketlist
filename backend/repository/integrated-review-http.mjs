// Read-only HTTP review adapter. The DEV route supplies an explicit environment gate.
// No database write, public display, Drive handoff, or receipt authority.
import {createHash,timingSafeEqual} from 'node:crypto';
import {reviewIntegrated,REVIEW_CONTRACT} from '../intake/unified-announcement-review.mjs';
const limit=4*1024*1024;
const sha=b=>createHash('sha256').update(b).digest('hex');
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const send=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))};
function equal(a,b){return timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest())}
function decode(s){if(typeof s!=='string'||!s.length||s.length>Math.ceil(limit/3)*4||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error('invalid_base64');const b=Buffer.from(s,'base64');if(!b.length||b.length>limit||b.toString('base64')!==s)throw Error('invalid_base64');return b}
export function createIntegratedReviewHandler({enabled=false,token,getBaseline,now=()=>new Date(),paths=['/dev/review/announcements'],baselineSource=null}={}){
 return async(req,res)=>{
  if(!enabled||typeof token!=='string'||token.length<32||typeof getBaseline!=='function')return send(res,503,{error:'review_disabled'});
  if(!paths.includes(req.url))return send(res,404,{error:'not_found'});
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{error:'method_not_allowed'})}
  if(typeof req.headers.authorization!=='string'||!equal(req.headers.authorization,'Bearer '+token))return send(res,401,{error:'unauthorized'});
  if(req.headers['content-type']!=='application/json'||req.headers['content-encoding'])return send(res,415,{error:'invalid_content_type'});
  if(req.headers['content-length']&&Number(req.headers['content-length'])>limit)return send(res,413,{error:'size_limit'});
  let raw;
  try{
   // Vercel may supply a parsed envelope. The inner original bytes remain base64-bound.
   if(req.body!==undefined){
    if(typeof req.body==='string')raw=Buffer.from(req.body,'utf8');
    else if(Buffer.isBuffer(req.body))raw=req.body;
    else raw=Buffer.from(JSON.stringify(req.body),'utf8');
    if(raw.length>limit)return send(res,413,{error:'size_limit'});
   }else{
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>limit)return send(res,413,{error:'size_limit'});chunks.push(chunk)}
    raw=Buffer.concat(chunks);
   }
  }catch{return send(res,400,{error:'request_incomplete'})}
  let p,candidateBytes,evidenceBytes;
  try{p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));if(!p||Array.isArray(p)||p.contract!==REVIEW_CONTRACT||p.target!=='dev-preview'||Object.keys(p).sort().join(',')!=='baseHash,baseEpoch,baseVersion,candidateBase64,candidateRawSha256,contract,evidenceBase64,evidenceRawSha256,target'.split(',').sort().join(',')||!hash(p.baseHash)||!hash(p.candidateRawSha256)||!hash(p.evidenceRawSha256))throw Error('invalid_envelope');candidateBytes=decode(p.candidateBase64);evidenceBytes=decode(p.evidenceBase64);if(sha(candidateBytes)!==p.candidateRawSha256||sha(evidenceBytes)!==p.evidenceRawSha256)throw Error('raw_hash_mismatch')}catch{return send(res,422,{error:'invalid_review_envelope'})}
  // Only the trusted server provider chooses the baseline; no client can supply it.
  let base;
  try{base=await getBaseline()}catch{return send(res,503,{error:'review_baseline_unavailable'})}
  if(!base?.approvedBinding||!Buffer.isBuffer(base.baseBytes))return send(res,503,{error:'review_baseline_unavailable'});
  const b=base.approvedBinding;
  if(b.target!==p.target||b.baseVersion!==p.baseVersion||b.baseEpoch!==p.baseEpoch||b.baseHash!==p.baseHash)return send(res,409,{error:'stale_baseline'});
  try{const result=await reviewIntegrated({...base,candidateBytes,evidenceBytes,now:now()});
   // Check once more after preflight, so a concurrent base rotation cannot masquerade as current.
   let again;try{again=await getBaseline()}catch{return send(res,503,{error:'review_baseline_unavailable'})}if(JSON.stringify(again?.approvedBinding)!==JSON.stringify(b)||!Buffer.isBuffer(again?.baseBytes)||sha(again.baseBytes)!==sha(base.baseBytes))return send(res,409,{error:'stale_baseline'});
   const {proposed,...summary}=result;return send(res,200,baselineSource?{...summary,baselineSource,databaseRead:true}:summary);
  }catch{return send(res,422,{error:'review_rejected'})}
 };
}

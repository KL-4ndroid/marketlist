// Optional external collector client. No credentials, raw payload, or arbitrary server response in logs.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateCandidate} from '../backend/intake/engine.mjs';
const MAX=4*1024*1024,validId=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function createSender({origin,token,fetcher=fetch,timeoutMs=60000}={}){
 let root;try{root=new URL(origin)}catch{throw Error('MARKET_ORIGIN must be HTTPS origin')}
 if(root.protocol!=='https:'||root.username||root.password||root.pathname!=='/'||root.search||root.hash)throw Error('MARKET_ORIGIN must be HTTPS origin');
 if(typeof token!=='string'||token.length<32||/\s/.test(token))throw Error('Receiver credential missing or invalid');
 async function request(path,method,body){
  let r;try{r=await fetcher(root.origin+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body,signal:AbortSignal.timeout(timeoutMs),redirect:'error',cache:'no-store'})}catch{return {outcome:'unconfirmed',reason:'network_or_timeout'};}
  if(!r.ok)return {outcome:r.status>=500?'unconfirmed':'failed',httpStatus:r.status};
  let d;try{d=await r.json()}catch{return {outcome:'unconfirmed',reason:'invalid_response'};}
  if(!validId(d?.id)||!['pending_review','published','rejected','stale','expired'].includes(d.state))return {outcome:'unconfirmed',reason:'invalid_receipt'};
  if(d.mode&&d.mode!=='automatic')return {outcome:'failed',reason:'unexpected_manual_receipt'};
  const noChange=d.state==='rejected'&&d.summary?.outcome==='no_change';
  const quarantined=Array.isArray(d.summary?.quarantined)?d.summary.quarantined.length:0;
  return {id:d.id,state:d.state,outcome:d.publicationUnconfirmed?'unconfirmed':d.state==='published'?(quarantined?'published_with_quarantine':'published'):noChange?'no_change':'attention',duplicate:d.duplicate===true,quarantined,httpStatus:r.status};
 }
 return {
  async submit(candidate){
   validateCandidate(candidate);
   const body=JSON.stringify(candidate);if(Buffer.byteLength(body)>MAX)throw Error('Candidate exceeds 4 MiB');
   return request('/api/v1/imports','POST',body);
  },
  async status(id){if(!validId(id))throw Error('Invalid receipt ID');return request('/api/v1/imports/'+id+'/status','GET')}
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2),client=createSender({origin:process.env.MARKET_ORIGIN,token:process.env.INTAKE_TOKEN});
  let result;
  if(args.length===2&&args[0]==='--status')result=await client.status(args[1]);
  else if(args.length===1){
   let bytes;
   if(args[0]==='-'){const chunks=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;if(size>MAX)throw Error('Candidate exceeds 4 MiB');chunks.push(chunk)}bytes=Buffer.concat(chunks)}
   else bytes=await readFile(args[0]);
   if(bytes.length>MAX)throw Error('Candidate exceeds 4 MiB');
   result=await client.submit(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')));
  }else throw Error('Expected candidate.json, - (stdin), or --status RECEIPT_ID');
  console.log(JSON.stringify(result));
  process.exitCode=['published','no_change'].includes(result.outcome)?0:['attention','published_with_quarantine'].includes(result.outcome)?2:1;
 }catch{console.error('Sender configuration, input or validation failed; no credential or payload printed.');process.exitCode=1}
}

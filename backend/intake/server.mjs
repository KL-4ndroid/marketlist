import {createServer} from 'node:http';
import {timingSafeEqual,randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile,link,unlink,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareImport,digest} from './engine.mjs';
import {createPublicationStore} from './publication.mjs';
import {currentRevision,versionList,compareVersions} from './history.mjs';
import {servePublic} from '../public/api.mjs';
const LIMIT=4*1024*1024;
const validId=id=>/^[a-f0-9]{64}$/.test(id);
const response=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))};
async function readBody(req){
 if(Number(req.headers['content-length'])>LIMIT)throw Object.assign(Error('JSON 超過 4 MiB'),{status:413});
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>LIMIT){req.resume();throw Object.assign(Error('JSON 超過 4 MiB'),{status:413})}chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''))}catch{throw Object.assign(Error('JSON 格式錯誤'),{status:400})}
}
const publicReceipt=({proposed,candidate,...r})=>r;
export function createIntakeServer({token,adminToken,autoPublish=false,now=()=>new Date(),inbox,baseFile,htmlFile=new URL('./index.html',import.meta.url)}){
 if(typeof token!=='string'||token.length<32)throw Error('INTAKE_TOKEN 至少 32 字元');
 if(!inbox||!baseFile)throw Error('需要 inbox 與 baseFile');
 if(adminToken!==undefined&&(typeof adminToken!=='string'||adminToken.length<32||adminToken===token))throw Error('INTAKE_ADMIN_TOKEN 必須為另一組至少 32 字元的權杖');
 if(autoPublish&&!adminToken)throw Error('啟用自動發布前須設定管理權杖');
 const authorized=(req,key)=>{if(!key)return false;const secret=Buffer.from('Bearer '+key),supplied=Buffer.from(req.headers.authorization||'');return supplied.length===secret.length&&timingSafeEqual(supplied,secret)};
 const store=createPublicationStore({inbox,baseFile,now,autoPublish});
 const receiptById=async id=>{try{return JSON.parse(await readFile(join(inbox,id+'.json'),'utf8'))}catch(e){if(e.code==='ENOENT')throw Object.assign(Error('not_found'),{status:404});throw e}};
 return createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   if(req.method==='GET'&&url.pathname==='/'){
    const html=await readFile(htmlFile);
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});return res.end(html);
   }
   if(await servePublic(req,res,url,store,now()))return;
   const admin=authorized(req,adminToken);
   if(!admin&&!authorized(req,token))return response(res,401,{error:'unauthorized'});
   if(req.method==='GET'&&url.pathname==='/api/v1/publication'){
    if(!admin)return response(res,403,{error:'需要管理權杖'});
    const state=await store.read();return response(res,200,{autoPublish,autoPaused:state.autoPaused,revision:currentRevision(state),versionHash:digest(state.current),asOfDate:state.current.asOfDate,eventCount:state.current.events.length,history:state.history.slice(-30).reverse()});
   }
   if(req.method==='GET'&&url.pathname==='/api/v1/publication/snapshot'){
    if(!admin)return response(res,403,{error:'需要管理權杖'});
    return response(res,200,(await store.read()).current);
   }
   if(url.pathname.startsWith('/api/v1/versions')||url.pathname==='/api/v1/publication/rollback'||url.pathname==='/api/v1/publication/resume'){
    if(!admin)return response(res,403,{error:'需要管理權杖'});
    if(req.method==='GET'&&url.pathname==='/api/v1/versions'){
     const state=await store.read();return response(res,200,{revision:currentRevision(state),items:versionList(state)});
    }
    if(req.method==='GET'&&url.pathname==='/api/v1/versions/compare'){
     const state=await store.read(),from=url.searchParams.get('from'),to=url.searchParams.get('to');
     if(!validId(from||'')||!validId(to||'')||!Object.hasOwn(state.versions,from)||!Object.hasOwn(state.versions,to))return response(res,404,{error:'找不到歷史版本'});
     return response(res,200,compareVersions(state.versions[from],state.versions[to]));
    }
    const version=url.pathname.match(/^\/api\/v1\/versions\/([a-f0-9]{64})$/);
    if(req.method==='GET'&&version){
     const state=await store.read();if(!Object.hasOwn(state.versions,version[1]))return response(res,404,{error:'找不到歷史版本'});
     return response(res,200,state.versions[version[1]]);
    }
    if(req.method==='POST'&&['/api/v1/publication/rollback','/api/v1/publication/resume'].includes(url.pathname)){
     if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return response(res,415,{error:'需要 application/json'});
     const body=await readBody(req),reason=typeof body?.reason==='string'?body.reason.trim():'';
     if(!reason||reason.length>500||!Number.isSafeInteger(body?.expectedRevision)||body.expectedRevision<0)return response(res,400,{error:'需要審核理由及有效操作版本'});
     if(url.pathname.endsWith('/resume'))return response(res,200,await store.resume(body.expectedRevision,reason));
     if(typeof body.targetHash!=='string'||!validId(body.targetHash))return response(res,400,{error:'無效歷史版本'});
     return response(res,200,await store.rollback(body.targetHash,body.expectedRevision,reason));
    }
    return response(res,404,{error:'not_found'});
   }
   const decision=url.pathname.match(/^\/api\/v1\/imports\/([a-f0-9]{64})\/(publish|reject)$/);
   if(req.method==='POST'&&decision){
    if(!admin)return response(res,403,{error:'需要管理權杖'});
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return response(res,415,{error:'需要 application/json'});
    const body=await readBody(req),reason=typeof body?.reason==='string'?body.reason.trim():'';
    if(!reason||reason.length>500)return response(res,400,{error:'請填寫 1–500 字審核理由'});
    const receipt=await receiptById(decision[1]);
    return response(res,200,publicReceipt(await store.exclusive(()=>store.decide(receipt,decision[2],reason,'administrator'))));
   }
   if(!url.pathname.startsWith('/api/v1/imports'))return response(res,404,{error:'not_found'});
   await mkdir(inbox,{recursive:true,mode:0o700});
   if(req.method==='POST'&&url.pathname==='/api/v1/imports'){
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return response(res,415,{error:'需要 application/json'});
    const mode=req.headers['x-intake-mode']||'automatic';
    if(!['manual','automatic'].includes(mode))return response(res,400,{error:'未知接收方式'});
    const candidate=await readBody(req);
    const state=await store.read(),base=state.current,baseRevision=currentRevision(state);
    let result;try{result=prepareImport(base,candidate)}catch(e){return response(res,422,{error:e.message})}
    const id=digest([result.baseHash,result.candidateHash,baseRevision]),file=join(inbox,id+'.json');
    const receipt={id,mode,baseRevision,receivedAt:now().toISOString(),...result,candidate};
    const tmp=join(inbox,'.'+randomUUID()+'.tmp');
    try{
     await writeFile(tmp,JSON.stringify(receipt),{flag:'wx',mode:0o600});
     try{await link(tmp,file)}catch(e){if(e.code==='EEXIST'){const prior=JSON.parse(await readFile(file,'utf8'));return response(res,200,{...publicReceipt(store.status(await store.read(),prior)),duplicate:true})}throw e}
    }finally{await unlink(tmp).catch(()=>{})}
    return response(res,201,{...publicReceipt(await store.tryAuto(receipt)),duplicate:false});
   }
   if(req.method==='GET'&&url.pathname==='/api/v1/imports'){
    const files=(await readdir(inbox)).filter(f=>validId(f.slice(0,-5))&&f.endsWith('.json'));
    const state=await store.read();const receipts=await Promise.all(files.map(async f=>publicReceipt(store.status(state,JSON.parse(await readFile(join(inbox,f),'utf8'))))));
    return response(res,200,{items:receipts.sort((a,b)=>b.receivedAt.localeCompare(a.receivedAt)).slice(0,30)});
   }
   const match=url.pathname.match(/^\/api\/v1\/imports\/([a-f0-9]{64})(\/preview)?$/);
   if(req.method==='GET'&&match){
    let r;try{r=JSON.parse(await readFile(join(inbox,match[1]+'.json'),'utf8'))}catch(e){if(e.code==='ENOENT')return response(res,404,{error:'not_found'});throw e}
    return response(res,200,match[2]?r.proposed:publicReceipt(store.status(await store.read(),r)));
   }
   return response(res,404,{error:'not_found'});
  }catch(e){if(!res.headersSent&&!res.destroyed)response(res,e.status||500,{error:e.status?e.message:'接收服務發生錯誤'});else res.end()}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const server=createIntakeServer({token:process.env.INTAKE_TOKEN,adminToken:process.env.INTAKE_ADMIN_TOKEN,autoPublish:process.env.INTAKE_AUTO_PUBLISH==='true',inbox:resolve(process.env.INTAKE_INBOX||'.intake-inbox'),baseFile:resolve(process.env.INTAKE_BASE_FILE||'public/data/markets.json')});
 server.listen(Number(process.env.INTAKE_PORT||3200),'127.0.0.1',()=>console.log('JSON intake: http://127.0.0.1:'+server.address().port));
}

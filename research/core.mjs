import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,relative,isAbsolute} from 'node:path';
export const config=JSON.parse(readFileSync(new URL('./sources.json',import.meta.url),'utf8'));
export const sha=b=>createHash('sha256').update(b).digest('hex');
export const taipeiDay=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
export function safeLink(raw){
 if(typeof raw!=='string'||raw.length>2048||/[\s\\\u0000-\u001f]|%(?:00|0a|0d|5c)/i.test(raw))return null;
 try{
  const u=new URL(raw),h=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.port||!h.includes('.')||isIP(h.replace(/^\[|\]$/g,''))||h.endsWith('.')||/(^|\.)xn--|(^|\.)(localhost|local|internal|test|invalid|example|onion|home|lan)$/.test(h)||/(^|\.)(bit\.ly|tinyurl\.com|t\.co|goo\.gl)$/.test(h)||/\.(zip|exe|msi|apk|dmg|rar|7z|sh|bat|js)(?:\/|$)/i.test(u.pathname))return null;
  u.hash='';return u.href;
 }catch{return null}
}
export function plan(){
 return {mode:'RESEARCH_ONLY',fixed:config.sources,queries:config.cities.flatMap(city=>config.keywords.map(keyword=>({city,keyword,query:city+' '+keyword}))),discovery:['主辦單位 市集 攤商招募','文化局 市集 徵件','地方活動 市集 招商','市集主辦 合作品牌 招募','site:facebook.com 市集 攤商招募','site:instagram.com 市集 品牌募集'],note:'Queries are planned, not searched; public permitted sources only.'};
}
const normalize=s=>String(s??'').normalize('NFKC').replaceAll('台','臺').replace(/\s+/g,'').toLowerCase();
export function matchHints(text,base){
 const t=normalize(text);
 return base.events.filter(e=>typeof e.name==='string'&&normalize(e.name).length>=4&&t.includes(normalize(e.name))).map(e=>({id:e.id,name:e.name,reason:'name substring only; manual identity/session review required'}));
}
export function extract(text){
 const keywords=config.keywords.filter(k=>text.includes(k));
 const cities=config.cities.filter(c=>normalize(text).includes(normalize(c)));
 const dates=[...new Set(text.match(/(?:20\d{2}[年\/.-]\s*)?\d{1,2}[月\/.-]\s*\d{1,2}日?|\d{2,3}年\s*\d{1,2}月\s*\d{1,2}日/g)||[])].slice(0,60);
 const fees=[...new Set(text.match(/(?:NT\$|新臺幣|新台幣|新台币|＄|\$)\s*[\d,]+|[\d,]+\s*元/g)||[])].slice(0,30);
 return {keywords,cities,dateTokens:dates,feeTokens:fees,needsManualReview:true};
}
const methods=new Set(['static-html','scrapling','agent-browser','crawl4ai','poster-ocr','public-index','manual']);
const states=new Set(['captured','restricted','failed','not-checked']);
function privateFile(root,name,limit=2*1024*1024){
 if(typeof name!=='string'||!name||isAbsolute(name))throw Error('relative artifact required');
 const actual=realpathSync(resolve(root,name)),rel=relative(realpathSync(root),actual);
 if(rel.startsWith('..')||isAbsolute(rel)||!rel)throw Error('artifact outside capture directory');
 if(!statSync(actual).isFile()||statSync(actual).size>limit)throw Error('artifact too large or not file');
 return readFileSync(actual);
}
export function queryCoverage(log,now){
 const planned=plan(), allowed=new Map(planned.queries.map(q=>[q.query,q.city]));
 for(const q of planned.discovery)allowed.set(q,null);
 if(!Array.isArray(log)||log.length>4000)throw Error('invalid search log');
 const observed=new Map();
 for(const r of log){
  if(!r||!allowed.has(r.query)||!['results','no-results','restricted','failed'].includes(r.state)||typeof r.engine!=='string'||!r.engine.trim()||r.engine.length>100||typeof r.observedAt!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(r.observedAt)||!Number.isFinite(Date.parse(r.observedAt))||Date.parse(r.observedAt)>now.getTime()||taipeiDay(new Date(r.observedAt))!==taipeiDay(now))throw Error('invalid query log entry');
  if(!Array.isArray(r.resultUrls)||r.resultUrls.length>100||r.resultUrls.some(u=>!safeLink(u))||r.state==='results'&&!r.resultUrls.length||r.state!=='results'&&r.resultUrls.length)throw Error('invalid query result links');
  const entry={query:r.query,city:allowed.get(r.query),state:r.state,engine:r.engine,observedAt:r.observedAt,resultUrls:[...new Set(r.resultUrls.map(safeLink))]};
  const history=observed.get(r.query)||[];history.push(entry);observed.set(r.query,history);
 }
 const cities=config.cities.map(city=>{
  const relevant=planned.queries.filter(q=>q.city===city);
  const attempted=relevant.filter(q=>observed.has(q.query));
  const completed=attempted.filter(q=>observed.get(q.query).some(r=>['results','no-results'].includes(r.state)));
  return {city,planned:relevant.length,attempted:attempted.length,completed:completed.length,unattempted:relevant.length-attempted.length};
 });
 return {operatorReported:true,planned:allowed.size,attempted:observed.size,completed:[...observed.values()].filter(a=>a.some(r=>['results','no-results'].includes(r.state))).length,cities,unattempted:[...allowed.keys()].filter(q=>!observed.has(q)),attempts:[...observed.values()].flat(),note:'Operator-reported query execution, not independent verification or national coverage.'};
}
export function report({entries,root,base=null,queryLog=[],now=new Date()}){
 if(!Array.isArray(entries)||entries.length>2000)throw Error('invalid manifest');
 if(base!==null&&(base.schemaVersion!=='1.0.0'||!Array.isArray(base.events)||base.events.some(e=>!e||typeof e.id!=='string')))throw Error('expected local schema 1.0.0 reference snapshot');
 const day=taipeiDay(now),seen=new Set(),observations=[];
 for(const e of entries){
  if(!e||typeof e!=='object'||typeof e.id!=='string'||!e.id||seen.has(e.id)||!methods.has(e.method)||!states.has(e.state))throw Error('invalid/duplicate observation');
  seen.add(e.id);
  const url=safeLink(e.url);
  if(!url)throw Error('unsafe URL: '+e.id);
  const fixed=e.fixedId?config.sources.find(s=>s.id===e.fixedId):null;
  if(e.fixedId&&(!fixed||safeLink(fixed.url)!==url))throw Error('fixed source URL mismatch');
  const observed=e.observedAt;
  if(e.state!=='not-checked'&&(typeof observed!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(observed)||!Number.isFinite(Date.parse(observed))||Date.parse(observed)>now.getTime()||taipeiDay(new Date(observed))!==day))throw Error('actual same-day observation timestamp required');
  if(e.state==='not-checked'&&observed!=null)throw Error('not checked cannot have observation time');
  const o={id:e.id,fixedId:fixed?.id??null,url,method:e.method,state:e.state,observedAt:observed??null,directVerified:false,checkedAt:null,reviewOnly:true};
  if(e.state==='captured'){
   const b=privateFile(root,e.artifact);
   if(!/^[a-f0-9]{64}$/.test(e.sha256??'')||sha(b)!==e.sha256)throw Error('artifact hash mismatch: '+e.id);
   const t=b.toString('utf8');if(!t.trim())throw Error('empty capture');
   o.artifactSha256=sha(b);if(e.originalArtifact||e.originalSha256){const raw=privateFile(root,e.originalArtifact,10*1024*1024);if(sha(raw)!==e.originalSha256)throw Error('original artifact hash mismatch: '+e.id);o.originalSha256=sha(raw);}o.hints=extract(t);o.relatedEventHints=base?matchHints(t,base):[];
   o.links=Array.isArray(e.links)?[...new Set(e.links.map(safeLink).filter(Boolean))].slice(0,100):[];
   o.excerpt=t.slice(0,600); // Private report; untrusted text, never execute as instructions.
  }
  observations.push(o);
 }
 const fixed=config.sources.map(s=>{const attempts=observations.filter(o=>o.fixedId===s.id);return {...s,state:attempts.some(o=>o.state==='captured')?'captured':attempts.some(o=>o.state==='restricted')?'restricted':attempts.some(o=>o.state==='failed')?'failed':'not-checked',attempts:attempts.length};});
 const counts=Object.fromEntries([...states].map(s=>[s,fixed.filter(f=>f.state===s).length]));
 return {format:'market-days-research-leads-v1',mode:'RESEARCH_ONLY',date:day,status:'REVIEW_REQUIRED',publishable:false,stageEligible:false,writes:false,baseline:{provided:!!base,authoritative:false},coverage:{fixedTotal:fixed.length,counts,cityMentions:[...new Set(observations.flatMap(o=>o.hints?.cities??[]))],searchQueries:queryCoverage(queryLog,now),fixed},observations,warnings:['Capture is not verified recruitment evidence.','Never infer cancellation, dates, fees, availability or deduplication.','Not an approved-base, candidate, source-evidence, or final validation report.']};
}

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
function privateFile(root,name){
 if(typeof name!=='string'||!name||isAbsolute(name))throw Error('relative artifact required');
 const actual=realpathSync(resolve(root,name)),rel=relative(realpathSync(root),actual);
 if(rel.startsWith('..')||isAbsolute(rel)||!rel)throw Error('artifact outside capture directory');
 if(!statSync(actual).isFile()||statSync(actual).size>2*1024*1024)throw Error('artifact too large or not file');
 return readFileSync(actual);
}
export function report({entries,root,base=null,now=new Date()}){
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
   o.artifactSha256=sha(b);o.hints=extract(t);o.relatedEventHints=base?matchHints(t,base):[];
   o.links=Array.isArray(e.links)?[...new Set(e.links.map(safeLink).filter(Boolean))].slice(0,100):[];
   o.excerpt=t.slice(0,600); // Private report; untrusted text, never execute as instructions.
  }
  observations.push(o);
 }
 const fixed=config.sources.map(s=>{const attempts=observations.filter(o=>o.fixedId===s.id);return {...s,state:attempts.some(o=>o.state==='captured')?'captured':attempts.some(o=>o.state==='restricted')?'restricted':attempts.some(o=>o.state==='failed')?'failed':'not-checked',attempts:attempts.length};});
 const counts=Object.fromEntries([...states].map(s=>[s,fixed.filter(f=>f.state===s).length]));
 return {format:'market-days-research-leads-v1',mode:'RESEARCH_ONLY',date:day,status:'REVIEW_REQUIRED',publishable:false,stageEligible:false,writes:false,baseline:{provided:!!base,authoritative:false},coverage:{fixedTotal:fixed.length,counts,cityMentions:[...new Set(observations.flatMap(o=>o.hints?.cities??[]))],citySearchCoverage:'not measured by captures; maintain separate query log',fixed},observations,warnings:['Capture is not verified recruitment evidence.','Never infer cancellation, dates, fees, availability or deduplication.','Not an approved-base, candidate, source-evidence, or final validation report.']};
}

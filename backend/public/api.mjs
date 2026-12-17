import {publicCollectionMetadata} from '../../public/new-collection.js';
import {createHash} from 'node:crypto';
import {publicSnapshot,publicDisplaySnapshot,validateDisplaySnapshot,filterEvents,matchesSession,sessionState,eventState,nextDeadline,publicSessionDay,todayTW,registrationExpired} from '../../public/data.js';
import {digest} from '../intake/engine.mjs';

const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj||{},k)).map(k=>[k,obj[k]]));
const scalar=v=>v===null||['string','number','boolean'].includes(typeof v);
const fields=(obj,keys)=>Object.fromEntries(Object.entries(pick(obj,keys)).filter(([,v])=>scalar(v)));
const strings=v=>Array.isArray(v)?v.filter(x=>typeof x==='string'):[];
const labelGroups=['regions','categories','statuses','verification','deadlineTypes','feeVisibility'];
const sessionFields=['id','date','startTime','endTime','endDayOffset','applicationDeadlineAt','availability','groupId'];
// Only the approved public contract crosses this boundary; extra candidate/admin
// metadata is never copied. Values within public fields still require source review.
function publicEvent(e){
 return {...fields(e,['id','name','organizer','startsOn','endsOn']),categories:strings(e.categories),
 location:fields(e.location,['region','city','venue','address']),
 sessions:e.sessions.map(s=>fields(s,sessionFields)),
 application:{...fields(e.application,['status','url','method','loginProvider','deadlineType','deadlineDate','deadlineAt','waitlistFrom','eligibilityNote','checkedOn','evidence','notes']),eligibleCategories:strings(e.application.eligibleCategories)},
 fees:{...fields(e.fees,['currency','visibility','depositTwd','depositRefundable','mandatoryExtraFees','notes']),options:e.fees.options.map(o=>fields(o,['label','amountTwd','unit']))},
 sources:e.sources.map(s=>fields(s,['kind','url'])),
 ...(e.application.status==='announced'?{announcement:fields(e.announcement,['kind','verification','url','checkedOn','summary','marketBasis'])}:{})};
}
export function buildPublicView(state,now=new Date(),{allowAnnouncements=false}={}){
 const d=(allowAnnouncements?publicDisplaySnapshot:publicSnapshot)(state.current,now);
 const snapshot={...fields(d,['schemaVersion','title','locale','timezone','asOfDate']),
 labels:Object.fromEntries(labelGroups.map(k=>[k,Object.fromEntries(Object.entries(d.labels[k]).filter(([,v])=>typeof v==='string'))])),
 coverage:{...fields(d.coverage,['type','eventCount','sessionDateCount','notes']),regions:Object.fromEntries(Object.entries(d.coverage.regions).map(([k,v])=>[k,fields(v,['events','sessionDates'])]))},
 events:d.events.map(publicEvent)};
 // Optional display-only extension, never copied from a candidate snapshot.
 if(state.firstCollected!==undefined)snapshot.firstCollected=publicCollectionMetadata(state.firstCollected,snapshot.events,now);
 if(allowAnnouncements)validateDisplaySnapshot(snapshot);
 const hash=digest(state.current);
 const publication=[...state.history].reverse().find(h=>h.action!=='resume');
 const metadata={schemaVersion:snapshot.schemaVersion,asOfDate:snapshot.asOfDate,versionHash:hash,publishedAt:publication?.versionHash===hash?publication.at:null,viewHash:digest([snapshot,todayTW(now),snapshot.events.map(e=>e.sessions.map(s=>[s.id,sessionState(e,s,now),publicSessionDay(e,s,now),registrationExpired(e,s,now)]))])};
 return {snapshot,metadata};
}
function updates(state,view,now,allowAnnouncements){
 const last=[...state.history].reverse().find(h=>h.action!=='resume');
 if(!last||last.action!=='publish'||last.versionHash!==view.metadata.versionHash||!state.versions[last.previousHash])return [];
 const prev=state.versions[last.previousHash],before=new Map((allowAnnouncements?publicDisplaySnapshot:publicSnapshot)(prev,now).events.map(e=>[e.id,publicEvent(e)]));
 const olderIds=new Set([...prev.events.map(e=>e.id),...(state.seenIds||[])]);
 for(const h of state.history){if(h===last)break;for(const id of [h.previousHash,h.versionHash])for(const e of state.versions[id]?.events||[])olderIds.add(e.id)}
 const different=(a,b)=>digest(a??null)!==digest(b??null);
 const changes=[];
 for(const e of view.snapshot.events){
  const old=before.get(e.id);
  if(!old){changes.push({id:e.id,name:e.name,kind:olderIds.has(e.id)?'returned':'added',publishedAt:last.at,fields:[]});continue}
  const fields=[];
  for(const k of Object.keys(e)){
   if(k==='application'||k==='fees'||k==='location'||k==='announcement'){
    for(const field of Object.keys(e[k]))if(!(['application','announcement'].includes(k)&&field==='checkedOn')&&different(old[k]?.[field],e[k][field]))fields.push(k+'.'+field);
   }else if(different(old[k],e[k]))fields.push(k);
  }
  if(fields.length)changes.push({id:e.id,name:e.name,kind:'changed',publishedAt:last.at,fields});
 }
 return changes;
}
const send=(req,res,status,body,meta)=>{
 const json=JSON.stringify(body),etag='"'+createHash('sha256').update(json).digest('hex')+'"';
 const headers={'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':status===200?'public, no-cache, must-revalidate':'no-store'};
 if(status===200){headers.ETag=etag;headers['X-Market-Version']=meta.versionHash;headers['X-Market-View']=meta.viewHash;if(meta.publishedAt)headers['X-Market-Published-At']=meta.publishedAt;
  if((req.headers['if-none-match']||'').split(',').some(v=>v.trim()==='*'||v.trim().replace(/^W\//,'')===etag)){res.writeHead(304,headers);return res.end()}
 }
 res.writeHead(status,headers);return res.end(req.method==='HEAD'?undefined:json);
};
const integer=(v,fallback,max)=>v===null?fallback:/^\d+$/.test(v)&&Number(v)<=max?Number(v):null;
const validDate=v=>v===null||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00+08:00'))&&todayTW(new Date(v+'T12:00:00+08:00'))===v);
const allowedStatuses=['all','open','soon','waitlist','unverified','upcoming','closed','full'];
const allowedSorts=['date','deadline','feeAsc','feeDesc','checked'];
export async function servePublic(req,res,url,store,now,{allowAnnouncements=false}={}){
 const path=url.pathname;
 const match=path.match(/^\/api\/v1\/markets\/([A-Za-z0-9_-]+)(\/sessions)?$/);
 if(!['/api/v1/snapshot','/api/v1/markets','/api/v1/summary','/api/v1/updates'].includes(path)&&!match)return false;
 if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');send(req,res,405,{error:'method_not_allowed'});return true}
 const state=await store.read(),view=buildPublicView(state,now,{allowAnnouncements}),{snapshot:d,metadata}=view,p=url.searchParams;
 const ok=body=>send(req,res,200,body,metadata),bad=()=>send(req,res,400,{error:'invalid_query'});
 if(path==='/api/v1/snapshot')ok(d);
 else if(path==='/api/v1/summary')ok({...metadata,coverage:d.coverage});
 else if(path==='/api/v1/updates')ok({...metadata,items:updates(state,view,now,allowAnnouncements)});
 else if(match){
  const e=d.events.find(x=>x.id===match[1]);
  if(!e)send(req,res,404,{error:'market_not_available'});
  else if(match[2])ok({...metadata,id:e.id,items:e.sessions.map(s=>({...s,derivedStatus:sessionState(e,s,now)}))});
  else ok({...metadata,item:e,derivedStatus:eventState(e,now),nextDeadline:nextDeadline(e,now)});
 }else{
  const limit=integer(p.get('limit'),50,100),offset=integer(p.get('offset'),0,1000000),from=p.get('from'),to=p.get('to'),status=p.get('status')||'all',sort=p.get('sort')||'date',max=p.get('max'),fee=p.get('fee');
  if(!limit||offset===null||!validDate(from)||!validDate(to)||(from&&to&&from>to)||!(allowedStatuses.includes(status)||(allowAnnouncements&&status==='announced'))||!allowedSorts.includes(sort)||(p.get('q')||'').length>200||(fee==='budget'&&(max===null||!/^\d+(?:\.\d{1,2})?$/.test(max)))||p.size>50){bad();return true}
  // Stable page requests can bind to the current view hash; clients retry from page 1 if it changed.
  if(p.has('view')&&p.get('view')!==metadata.viewHash){send(req,res,409,{error:'view_changed'});return true}
  const filters=new URLSearchParams(p);filters.set('status',status);
  const rows=filterEvents(d,filters,now),items=rows.slice(offset,offset+limit).map(e=>({item:e,derivedStatus:eventState(e,now),nextDeadline:nextDeadline(e,now),matchingSessionIds:e.sessions.filter(s=>matchesSession(e,s,filters,now)).map(s=>s.id)}));
  ok({...metadata,items,total:rows.length,offset,limit,nextOffset:offset+limit<rows.length?offset+limit:null});
 }
 return true;
}

import {digest,validateIndexedCandidate} from './engine.mjs';
const equal=(a,b)=>digest(a===undefined?null:a)===digest(b===undefined?null:b);
const withoutCheck=e=>({...e,application:{...e.application,checkedOn:null}});
export function compareVersions(before,after){
 // Read-only comparison must accept approved indexed/legacy unknown records.
 // Receipt and publication still enforce their own planner, hashes and authorization.
 validateIndexedCandidate(before,{allowEmpty:true});validateIndexedCandidate(after,{allowEmpty:true});
 const old=new Map(before.events.map(e=>[e.id,e])),next=new Map(after.events.map(e=>[e.id,e]));
 const changes=[],counts={added:0,removed:0,changed:0,rechecked:0,unchanged:0};
 const fields=(a,b,prefix='')=>[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].sort().flatMap(k=>{
  const x=a?.[k],y=b?.[k],path=prefix?prefix+'.'+k:k;
  if(equal(x,y))return [];
  if(x&&y&&typeof x==='object'&&typeof y==='object'&&!Array.isArray(x)&&!Array.isArray(y))return fields(x,y,path);
  return [{path,before:x??null,after:y??null}];
 });
 for(const id of new Set([...old.keys(),...next.keys()])){
  const a=old.get(id),b=next.get(id);let kind;
  if(!a)kind='added';else if(!b)kind='removed';else if(equal(a,b))kind='unchanged';else if(equal(withoutCheck(a),withoutCheck(b)))kind='rechecked';else kind='changed';
  counts[kind]++;
  if(kind==='unchanged')continue;
  const as=new Map((a?.sessions||[]).map(s=>[s.id,s])),bs=new Map((b?.sessions||[]).map(s=>[s.id,s]));
  changes.push({id,name:b?.name||a.name,kind,fields:a&&b?fields(a,b):[],sessions:{added:[...bs.keys()].filter(k=>!as.has(k)),removed:[...as.keys()].filter(k=>!bs.has(k)),changed:[...bs.keys()].filter(k=>as.has(k)&&!equal(as.get(k),bs.get(k)))},before:a||null,after:b||null});
 }
 return {fromHash:digest(before),toHash:digest(after),fromDate:before.asOfDate,toDate:after.asOfDate,counts,changes,metadata:fields({...before,events:null},{...after,events:null})};
}
export const currentRevision=state=>state.history.length;
export function versionList(state){
 return Object.entries(state.versions).map(([hash,payload])=>({hash,asOfDate:payload.asOfDate,eventCount:payload.events.length,sessionCount:payload.events.reduce((n,e)=>n+e.sessions.length,0),current:hash===digest(state.current),firstPublishedAt:state.history.find(h=>h.versionHash===hash&&h.action!=='resume')?.at||null})).reverse();
}

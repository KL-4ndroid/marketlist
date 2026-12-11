// Display-only first-publication provenance. Never derive NEW from check date,
// snapshot date, a browser's first visit or an intake candidate.
export const NEW_COLLECTION_MS=72*60*60*1000;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
export function collectionUntil(meta,kind,id,now=new Date()){
 const group=meta?.[kind];
 if(!['events','sessions'].includes(kind)||!record(group)||typeof id!=='string'||!Object.hasOwn(group,id))return null;
 const at=timestamp(group[id]),time=+now;
 return Number.isFinite(at)&&Number.isFinite(time)&&at<=time&&time-at<NEW_COLLECTION_MS?at+NEW_COLLECTION_MS:null;
}
// Whitelist only currently public IDs and valid, non-future timestamps.
export function publicCollectionMetadata(meta,events,now=new Date()){
 const out={events:Object.create(null),sessions:Object.create(null)};
 for(const e of events){
  if(collectionUntil(meta,'events',e.id,now)!==null)out.events[e.id]=new Date(timestamp(meta.events[e.id])).toISOString();
  for(const s of e.sessions)if(collectionUntil(meta,'sessions',s.id,now)!==null)out.sessions[s.id]=new Date(timestamp(meta.sessions[s.id])).toISOString();
 }
 return out;
}
export function newBadge(meta,kind,id,now=new Date()){
 const until=collectionUntil(meta,kind,id,now);
 return until===null?'': ' <span class="new-collection-badge" data-new-until="'+until+'"><span aria-hidden="true">NEW</span><span class="new-collection-sr">'+(kind==='events'?'新收錄市集':'新收錄場次')+'</span></span>';
}
export function newCardAttr(meta,kind,id,now=new Date()){
 const until=collectionUntil(meta,kind,id,now);
 return until===null?'':' data-new-card-until="'+until+'"';
}
export function expireCollectionMarks(root,now=new Date()){
 const time=+now;
 for(const el of root.querySelectorAll('[data-new-until]'))if(Number(el.dataset.newUntil)<=time)el.remove();
 for(const el of root.querySelectorAll('[data-new-card-until]'))if(Number(el.dataset.newCardUntil)<=time)el.removeAttribute('data-new-card-until');
}

const escapeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// A new session on an old event is not a new event. Keep the indicator
// next to its actual date, visible without opening the card's disclosure.
export function newSessionSummary(meta,event,sessions=event.sessions,now=new Date()){
 if(collectionUntil(meta,'events',event.id,now)!==null)return '';
 return sessions.flatMap(s=>{
  const until=collectionUntil(meta,'sessions',s.id,now);
  if(until===null)return [];
  const date=s.date.replaceAll('-','/'),time=s.startTime?' '+s.startTime:'';
  return ['<small class="new-session-summary" data-new-until="'+until+'">'+escapeText(date+time)+' '+newBadge(meta,'sessions',s.id,now)+'</small>'];
 }).join('');
}

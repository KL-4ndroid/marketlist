import {createHash} from 'node:crypto';

// A single reviewed DEV baseline, not an exception for future incoming records.
export const DEV_RETAINED_BASE=Object.freeze({versionId:'11',epoch:'11',baseHash:'74e6869b083d05aabae4a7bce91ae222d1a5572831df7f91a35607ba0c8f7943',retained:Object.freeze({
 'jilight-yongchun-202701':'35b13f328844d151c6b67ee7e23cfe5fded2844be98384666a02721cc38b73ae',
 'kunzhong-zhengang-20261219':'65830eefdd65ed37092a0b5c4f8cecc75d468e34687b350b85ba897e6fa22992',
 'jilight-yongchun-202702':'8e04ae397aba1abdf07c1dfb291e8e2a4899859122b2dbee7bd69587a0484c45',
 'jilight-xindian-ikea-202702':'3f6cefb1ef3f4857ecfd957548f81423617d1cd073d82d40da1e9dfe130bf320',
 'youthquake-pingtung-christmas-20261219':'4cb3051d79c5384d3cdd97dfb10ca26bf99bf998c629ae15ac08d594d0f9abc9',
 'haveawalk-wutong-20270206':'8aa322f3a56c7d5eee7a7c7afbcb37bb144c5b410a851c4b7db0875487cf3051',
 'tuho-gangshan-20261219':'81e07422e14b51c02a0702c1218e71c74dc15fd49b736fde445ea18cdd921f36'
})});
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const digest=v=>createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const require=(condition,message)=>{if(!condition)throw Error('retained review: '+message)};
const norm=v=>String(v??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase();
const identity=e=>[e.name,e.organizer,e.location.city].map(norm).join('|');
function coverage(snapshot,events){
 const regions=Object.fromEntries(Object.keys(snapshot.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));
 for(const e of events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}
 return {...snapshot,events,coverage:{...snapshot.coverage,eventCount:events.length,sessionDateCount:events.reduce((n,e)=>n+e.sessions.length,0),regions}};
}
export function retainedReviewInputs(bundle,candidate,approved=DEV_RETAINED_BASE){
 const base=bundle?.current;
 require(base?.schemaVersion===(approved.schemaVersion??'1.0.0')&&bundle.action==='publish'&&bundle.versionId===approved.versionId&&bundle.epoch===approved.epoch&&digest(base)===approved.baseHash,'baseline version, epoch or hash mismatch');
 const retained=base.events.filter(e=>Object.hasOwn(approved.retained,e.id));
 require(retained.length===Object.keys(approved.retained).length,'retained ID set mismatch');
 for(const e of retained)require(e.application.status==='unverified'&&e.application.checkedOn===null&&e.application.evidence===null&&digest(e)===approved.retained[e.id],'retained record changed');
 require(base.events.every(e=>e.application.status==='announced'||e.application.checkedOn!==null||Object.hasOwn(approved.retained,e.id)),'unexpected historical unknown');
 require(candidate?.schemaVersion==='1.1.0'&&Array.isArray(candidate.events)&&candidate.events.length>0&&candidate.asOfDate>=base.asOfDate,'invalid candidate envelope');
 const labels=structuredClone(base.labels);labels.statuses.announced='活動預告';
 require(digest(candidate.labels)===digest(labels),'candidate labels changed');
 const ids=new Set(retained.map(e=>e.id)),owners=new Set(retained.flatMap(e=>e.sessions.map(s=>s.id))),identities=new Set(retained.map(identity));
 const held=[],accepted=[];
 for(const e of candidate.events){
  // Null recruitment check date is permitted for valid announcements only, not recruitment records.
  require(e.application.status==='announced'||e.application.checkedOn!==null,'new unknown recruitment record');
  const reasons=[];
  if(ids.has(e.id))reasons.push('retained_update_requires_operator');
  else{
   if(e.sessions.some(s=>owners.has(s.id)))reasons.push('retained_session_owner_conflict');
   if(identities.has(identity(e)))reasons.push('possible_retained_id_change');
  }
  if(reasons.length)held.push({id:e.id,reasons});else accepted.push(e);
 }
 return {base,candidate,retained,held,strictBase:coverage(base,base.events.filter(e=>!ids.has(e.id))),strictCandidate:coverage(candidate,accepted)};
}
// strictPlan must come from the real strict draft engine; validate its output before merging.
export function finishRetainedReview(input,strictPlan,isActive){
 const {base,candidate,retained,held,strictBase,strictCandidate}=input;
 require(typeof isActive==='function','full baseline active check required');
 require(!strictCandidate.events.length||strictPlan,'missing strict draft plan');
 const old=new Map(strictBase.events.map(e=>[e.id,e])),incoming=new Map(strictCandidate.events.map(e=>[e.id,e]));
 const applied=new Set(strictPlan?.applied||[]),next=new Map();
 for(const e of strictPlan?.proposed.events||strictBase.events){
  require(!next.has(e.id)&&!retained.some(r=>r.id===e.id),'duplicate or retained ID in strict proposal');
  if(!old.has(e.id)||digest(old.get(e.id))!==digest(e))require(applied.has(e.id)&&incoming.has(e.id)&&digest(incoming.get(e.id))===digest(e),'unapproved proposed change');
  next.set(e.id,e);
 }
 require([...old.keys()].every(id=>next.has(id))&&[...applied].every(id=>incoming.has(id)&&next.has(id)&&(!old.has(id)||digest(old.get(id))!==digest(next.get(id)))),'lost baseline or invalid applied IDs');
 const events=base.events.map(e=>next.get(e.id)||e).concat([...next.values()].filter(e=>!old.has(e.id)));
 const sessionIds=new Set();for(const e of events)for(const s of e.sessions){require(!sessionIds.has(s.id),'duplicate final session ID');sessionIds.add(s.id)}
 const proposed=coverage({...base,schemaVersion:'1.1.0',asOfDate:candidate.asOfDate,labels:structuredClone(candidate.labels)},structuredClone(events));
 proposed.coverage.type='incremental_review_snapshot';
 proposed.coverage.notes='歷史未知資料保留預審；不是可發布快照。未重新收錄的活動維持原始查核日期。';
 const allHeld=[...held,...(strictPlan?.held||[])],missing=base.events.filter(e=>!candidate.events.some(n=>n.id===e.id)).map(e=>e.id),active=base.events.filter(isActive),missingSet=new Set(missing);
 const blockers=new Set(strictPlan?.blockers||[]);
 if(!applied.size)blockers.add('no_safe_change');
 if(allHeld.length)blockers.add('unresolved_conflicts');
 if(active.filter(e=>missingSet.has(e.id)).length>Math.floor(active.length*.2))blockers.add('active_coverage_drop');
 const reviewReady=blockers.size===0;
 blockers.add('retained_contract_requires_operator_approval');
 return {policy:'retained-unknown-draft-review-v1',baseHash:digest(base),candidateHash:digest(candidate),proposalHash:digest(proposed),retained:retained.map(e=>({id:e.id,eventHash:digest(e)})),applied:[...applied],held:allHeld,retainedMissing:missing,blockers:[...blockers],reviewReady,stageEligible:false,publishable:false,writes:false,proposed};
}

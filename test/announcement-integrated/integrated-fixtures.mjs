import {createHash} from 'node:crypto';
import {digest,validateIndexedCandidate} from '../../backend/intake/engine.mjs';
import {migrateAnnouncementBase} from '../../backend/intake/announcement-review.mjs';
import {announcementFacts} from '../../backend/intake/announcement-research-review.mjs';
export const now=new Date('2026-12-15T10:00:00+08:00'),date='2026-12-15',at='2026-12-15T09:30:00+08:00';
const url='https://market.example.com/fixture-announcement',reg='https://market.example.com/fixture-registration';
const json=v=>Buffer.from(JSON.stringify(v)+'\n');const sha=b=>createHash('sha256').update(b).digest('hex');
// ALL fabricated fixtures. No real URLs, research, handoff or publication.
export function preview(id='fixture-new',kind='indexed'){
 const e={id,name:'測試活動 '+id,organizer:'測試主辦',categories:['craft'],location:{region:'south',city:'臺南市',venue:'測試場地',address:null},startsOn:'2027-01-09',endsOn:'2027-01-10',sessions:['2027-01-09','2027-01-10'].map(date=>({id:id+':'+date,date,startTime:null,endTime:null,endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported',groupId:id+':g1'})),application:{status:'announced',url:null,method:null,loginProvider:null,deadlineType:'unpublished',deadlineDate:null,deadlineAt:null,waitlistFrom:null,eligibleCategories:[],eligibilityNote:null,checkedOn:null,evidence:null,notes:null},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null,notes:null},sources:[{kind:'organizer_announcement',url}],announcement:{kind:'organizer_announcement',verification:kind,url,checkedOn:kind==='indexed'?null:date,summary:'虛構測試：主辦公告一月9、10日臺南測試場地市集',marketBasis:'測試主辦公告品牌市集'}};
 if(kind==='indexed')Object.assign(e.announcement,{observedAt:at,sourceMethod:'public_index'});return e;
}
export function recruit(id='fixture-old',unknown=false){const e=preview(id,'direct');delete e.announcement;e.application={...e.application,status:unknown?'unverified':'open',url:reg,method:'organizer_portal',checkedOn:unknown?null:'2026-12-14',evidence:unknown?null:'organizer_status'};e.sources.push({kind:'organizer_announcement',url:reg});return e;}
export function tally(d){const regions=Object.fromEntries(Object.keys(d.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));for(const e of d.events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}d.coverage={...d.coverage,eventCount:d.events.length,sessionDateCount:d.events.reduce((n,e)=>n+e.sessions.length,0),regions};return d}
export function observation(e){const a=e.announcement,indexed=a.verification==='indexed';return {id:e.id,eventHash:digest(e),kind:a.kind,url:a.url,facts:announcementFacts(e),summary:a.summary,observedAt:at,checkedAt:indexed?null:at,directVerified:!indexed,sourceMethod:indexed?a.sourceMethod:'organizer_page',linkChecks:e.sources.map(s=>({url:s.url,result:'basic_pass'}))}}
export function setup(snapshot){
 const base=snapshot?structuredClone(snapshot):tally({schemaVersion:'1.0.0',title:'測試快照',asOfDate:'2026-12-14',locale:'zh-TW',timezone:'Asia/Taipei',labels:{regions:{south:'南部'},categories:{craft:'文創'},statuses:{open:'招募中',unverified:'待確認'},verification:{organizer_status:'主辦公告'},deadlineTypes:{unpublished:'未公布',date:'日期'},feeVisibility:{published:'公開',unpublished:'未公布'}},coverage:{type:'synthetic',notes:'測試專用'},events:[recruit(),recruit('fixture-unknown',true)]});
 const envelope={contract:'risk-v1-bound-3',target:'dev-preview',baseVersion:'999',baseEpoch:'1000',baseHash:digest(base),snapshot:base};
 const candidate=migrateAnnouncementBase(base,validateIndexedCandidate);candidate.asOfDate=date;candidate.events.push(preview());tally(candidate);
 const evidence={schema:'market-days-announcement-research-proof-v1',target:envelope.target,baseVersion:envelope.baseVersion,baseEpoch:envelope.baseEpoch,baseHash:envelope.baseHash,candidateHash:digest(candidate),date,runId:'auto-v10-fixture-only',observations:[observation(candidate.events.at(-1))]};
 return {envelope,candidate,evidence,now};
}
const last=x=>x.candidate.events.at(-1);
export function pack(x,{rebind=true}={}){const baseBytes=json(x.envelope),candidateBytes=json(x.candidate);if(rebind)x.evidence.candidateHash=digest(x.candidate);return {baseBytes,candidateBytes,evidenceBytes:json(x.evidence),now:x.now,approvedBinding:{target:x.envelope.target,baseVersion:x.envelope.baseVersion,baseEpoch:x.envelope.baseEpoch,baseHash:x.envelope.baseHash,baseRawSha256:sha(baseBytes)}}}

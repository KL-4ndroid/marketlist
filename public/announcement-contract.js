// DEV-only: not wired into v1 intake or publication.
// Source evidence is a claim, not independent verification or authorization.
import {basicAnnouncementLink} from './announcement-link.js';
export const ANNOUNCEMENT_CONTRACT = '1.1.0';
export function validateAnnouncement(event, asOfDate) {
 return validateAnnouncementFields(event,asOfDate,false);
}
// Separate research-only entry point; never used by existing display or intake.
export function validateIndexedAnnouncement(event,asOfDate){
 return validateAnnouncementFields(event,asOfDate,true);
}
function validateAnnouncementFields(event, asOfDate,indexed) {
 const fail=msg=>{throw new Error('announcement: '+msg)};
 const text=v=>typeof v==='string'&&v.trim().length>0;
 const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 const time=v=>v===null||typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 const a=event?.application,p=event?.announcement,loc=event?.location,f=event?.fees;
 if(!day(asOfDate)||!text(event?.id)||!text(event.name)||!text(event.organizer)||!text(loc?.city)||!text(loc?.venue)||!day(event.startsOn)||!day(event.endsOn)||event.startsOn>event.endsOn)fail('missing or invalid event identity/date/venue');
 if(a?.status!=='announced')fail('not an announcement');
 if(!p||!['organizer_announcement','organizer_platform_listing'].includes(p.kind)||!basicAnnouncementLink(p.url)||!text(p.summary)||!text(p.marketBasis))fail('missing announcement evidence');
 if(indexed){
  if(p.verification!=='indexed'||p.checkedOn!==null||typeof p.observedAt!=='string'||!['public_index','public_listing'].includes(p.sourceMethod))fail('invalid indexed announcement evidence');
 }else if(p.verification!=='direct'||!day(p.checkedOn)||p.checkedOn>asOfDate)fail('missing direct announcement evidence');
 if(!Array.isArray(event.sources)||!event.sources.some(s=>s?.kind===p.kind&&s.url===p.url)||event.sources.some(s=>!basicAnnouncementLink(s?.url)))fail('announcement source mismatch');
 if(['url','checkedOn','evidence','deadlineDate','deadlineAt','waitlistFrom','method','loginProvider'].some(k=>a[k]!==null)||a.deadlineType!=='unpublished'||!Array.isArray(a.eligibleCategories)||a.eligibleCategories.length)fail('recruitment data must remain unknown');
 if(f?.currency!=='TWD'||!['published','unpublished','login_required'].includes(f.visibility)||!Array.isArray(f.options))fail('invalid fee metadata');
 if(f.visibility!=='published'&&(f.options.length||f.depositTwd!==null||f.depositRefundable!==null||f.mandatoryExtraFees!==null))fail('unknown fees must not contain invented values');
 if(!Array.isArray(event.sessions)||!event.sessions.length)fail('missing confirmed sessions');
 const ids=new Set();
 for(const s of event.sessions){
  if(!text(s?.id)||ids.has(s.id)||!day(s.date)||s.date<event.startsOn||s.date>event.endsOn||!time(s.startTime)||!time(s.endTime)||![0,1].includes(s.endDayOffset)||(s.endDayOffset===1&&s.endTime===null)||(s.startTime!==null&&s.endTime!==null&&s.endDayOffset===0&&s.startTime>s.endTime)||s.applicationDeadlineAt!==null||s.availability!=='not_reported')fail('invalid or unconfirmed session');
  ids.add(s.id);
 }
 return event;
}

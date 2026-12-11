import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAnnouncement} from './announcement-contract.mjs';
// Synthetic fixtures only; never include in public data.
function fixture(){
 return {id:'test-only-event',name:'TEST ONLY',organizer:'TEST ONLY',location:{city:'台南市',venue:'TEST ONLY'},startsOn:'2027-01-09',endsOn:'2027-01-09',announcement:{kind:'organizer_announcement',verification:'direct',url:'https://example.com/test-only',checkedOn:'2026-12-11',summary:'Test fixture only',marketBasis:'Test fixture only'},application:{status:'announced',url:null,checkedOn:null,evidence:null,deadlineDate:null,deadlineAt:null,waitlistFrom:null,method:null,loginProvider:null,deadlineType:'unpublished',eligibleCategories:[]},fees:{currency:'TWD',visibility:'unpublished',options:[],depositTwd:null,depositRefundable:null,mandatoryExtraFees:null},sources:[{kind:'organizer_announcement',url:'https://example.com/test-only'}],sessions:[{id:'test-session',date:'2027-01-09',startTime:null,endTime:null,endDayOffset:0,applicationDeadlineAt:null,availability:'not_reported'}]};
}
test('valid unknown recruitment',()=>{const e=fixture();assert.equal(validateAnnouncement(e,'2026-12-11'),e)});
const cases=[
 ['missing venue',e=>e.location.venue=''],
 ['invalid calendar day',e=>e.startsOn='2027-02-30'],
 ['indirect evidence',e=>e.announcement.verification='indirect'],
 ['fake recruitment evidence',e=>e.application.evidence='organizer_status'],
 ['premature application link',e=>e.application.url='https://example.com/join'],
 ['invented deadline',e=>e.sessions[0].applicationDeadlineAt='2027-01-08T18:00:00+08:00'],
 ['unknown fees treated as zero',e=>e.fees.depositTwd=0],
 ['future check date',e=>e.announcement.checkedOn='2026-12-12'],
 ['source mismatch',e=>e.sources=[]],
 ['insecure source',e=>e.announcement.url='http://example.com/test-only'],
 ['duplicate session',e=>e.sessions.push({...e.sessions[0]})],
 ['invalid time',e=>e.sessions[0].startTime='25:00'],
 ['unconfirmed availability',e=>e.sessions[0].availability='open'],
 ['missing market basis',e=>e.announcement.marketBasis=''],
 ['cross midnight without end',e=>e.sessions[0].endDayOffset=1]
];
for(const [name,mutate] of cases)test(name,()=>{const e=fixture();mutate(e);assert.throws(()=>validateAnnouncement(e,'2026-12-11'),/announcement:/)});

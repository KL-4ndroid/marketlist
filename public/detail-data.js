import {eventState,sessionState,deadline,nextDeadline,feeText,money,unit,safeURL} from './data.js';
export const METHODS={google_form:'Google 表單',organizer_portal:'主辦攤商入口',platform_listing:'招募平台',public_recruitment_listing:'公開招募資訊',organizer_platform_listing:'主辦刊登的招募資訊',organizer_announcement:'主辦公告',organizer_form:'主辦表單',application:'官方報名入口'};
export const humanize=t=>String(t??'').replaceAll('public_recruitment_listing','公開招募資訊').replaceAll('organizer_platform_listing','主辦刊登的招募資訊').replaceAll('organizer_announcement','主辦公告').replaceAll('原研究招募','公開招募').replaceAll('原研究','公開來源').replaceAll('研究稿','公開來源').replaceAll('增量研究招募紀錄','公開招募資訊').replaceAll('增量研究','公開來源').replaceAll('候選檔','公開資料').replaceAll('same_day_change','').replaceAll('source_evidence_insufficient','').replace(/\b[a-z]+(?:_[a-z]+)+\b/g,'公開資訊');
export const SOURCE_KINDS={organizer_announcement:'主辦公告',application:'官方報名入口',organizer_platform_listing:'主辦刊登的招募資訊',organizer_form:'主辦表單',public_recruitment_listing:'公開招募資訊'};
export const AVAILABILITY={not_reported:'未公布',full:'額滿',closed:'截止',cancelled:'取消',open:'來源標示開放'};
export function detailModel(event,now=new Date()){
 const a=event.application,f=event.fees,state=eventState(event,now),sessions=[...event.sessions].sort((a,b)=>a.date.localeCompare(b.date)||(a.startTime||'').localeCompare(b.startTime||'')).map(s=>({...s,state:sessionState(event,s,now),deadline:deadline(event,s)}));
 const groups=new Map();
 for(const s of sessions){const key=s.groupId||'__unknown';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s)}
 const grouped=[...groups.entries()].map(([id,rows],index)=>({id,label:id==='__unknown'?'未標示組合':'場次組合 '+(index+1),sessions:rows}));
 const next=nextDeadline(event,now),knownDeadline=a.deadlineType==='per_session'?next:(a.deadlineAt||a.deadlineDate||null);
 const dest=a.url&&a.url.includes('facebook.com')?'（FB）':a.url&&a.url.includes('instagram.com')?'（IG）':a.url&&a.url.includes('forms.gle')?'（Google 表單）':'';const actionLabel=({open:'前往報名'+dest+' ↗',waitlist:'查看候補資訊 ↗',unverified:'查看原始招募資訊 ↗',upcoming:'查看開放公告 ↗'})[state]||'查看主辦公告 ↗';
 const canApply=['open','waitlist','unverified','upcoming'].includes(state);
 const sourceLinks=event.sources.filter(s=>safeURL(s.url));
 const officialApplication=safeURL(a.url);
 const actionURL=state==='unverified'?(officialApplication||safeURL(sourceLinks[0]?.url)):canApply?officialApplication:safeURL(sourceLinks.find(s=>s.kind!=='application'&&safeURL(s.url)!==officialApplication)?.url);
 return {state,sessions,dayCount:new Set(sessions.map(s=>s.date)).size,groups:grouped,openCount:sessions.filter(s=>s.state==='open').length,waitlistCount:sessions.filter(s=>s.state==='waitlist').length,knownDeadline,deadlineType:a.deadlineType,feeSummary:feeText(event),feeOptions:(f.options||[]).map(o=>({label:o.label,value:Number.isFinite(o.amountTwd)?money(o.amountTwd)+unit(o.unit):'主辦未公開'})),deposit:Number.isFinite(f.depositTwd)?money(f.depositTwd):'主辦未公開',refund:f.depositRefundable===true?'可退還（依主辦規則）':f.depositRefundable===false?'不退還':'主辦未載明',extra:f.mandatoryExtraFees===null||f.mandatoryExtraFees===undefined?'主辦未公開':Array.isArray(f.mandatoryExtraFees)&&f.mandatoryExtraFees.length===0?'來源未列必付額外費用':typeof f.mandatoryExtraFees==='string'?f.mandatoryExtraFees:'詳見官方費用規則',actionLabel,actionURL,canApply,sourceLinks};
}

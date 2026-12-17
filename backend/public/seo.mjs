// SEO uses only the already-whitelisted public snapshot. No candidate or private data.
import {feeText,safeURL,sessionState,eventState,marketRegistrationExpired,registrationLabel,deadline} from '../../public/data.js';
export const BRAND='MARKET DAYS 市集日和';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=v=>JSON.stringify(v).replaceAll('<','\\u003c');
export function seoOrigin(value){
 if(!value)return null;
 const u=new URL(value);
 if(u.protocol!=='https:'||u.pathname!=='/'||u.search||u.hash||u.username||u.password)throw Error('SITE_URL must be a canonical HTTPS origin');
 return u.origin;
}
// A configured origin is not itself authorization to launch the live index.
export function liveIndexEnabled(env,host){
 const origin=seoOrigin(env.SITE_URL);
 return !!origin&&env.MARKET_SEO_INDEX==='1'&&env.VERCEL_ENV==='production'&&
  (host===undefined||host===new URL(origin).host);
}
export const pageMeta={
 '':{title:'全台市集招募資訊｜攤商報名・出攤規劃｜'+BRAND,desc:'搜尋台灣各地市集攤商招募與活動預告，比較實際營業日期、地點、攤位費用及官方招募來源，使用市集行事曆與收藏規劃出攤。'},
 markets:{title:'找市集｜全台市集攤商招募與報名資訊｜'+BRAND,desc:'依縣市、活動日期、招募狀態及攤位費用篩選市集。查看實際場次與原始招募來源，未知資料不推定免費或可報名。'},
 calendar:{title:'台灣市集行事曆｜活動日期與報名截止｜'+BRAND,desc:'按月、週或日期列表查看市集活動日及已公布報名截止日，搭配篩選規劃下一次出攤。'},
 about:{title:'關於市集日和｜市集資訊來源與查核方式｜'+BRAND,desc:'了解 MARKET DAYS 的市集資訊收錄範圍、招募狀態推算、資料來源與使用限制。本站為中立資訊索引，非活動主辦方。'},
 favorites:{title:'我的收藏與出攤手帳｜'+BRAND,desc:'在本機整理收藏、報名進度與私人備註。'},
 feedback:{title:'市集資訊回報｜'+BRAND,desc:'回報市集公開資訊的錯誤或異動。'}
};
const stateNames={open:'招募中（依查核）',waitlist:'候補',unverified:'待確認',upcoming:'即將招募',announced:'活動預告',closed:'已截止',full:'額滿',cancelled:'活動取消',ended:'活動已結束'};
const stateLabel=(e,now)=>marketRegistrationExpired(e,now)?'報名已過期':stateNames[eventState(e,now)]||'待確認';
const dates=e=>[...new Set(e.sessions.map(s=>s.date))].sort();
const dateSummary=e=>{const a=dates(e);return a.length===1?a[0]:a[0]+' 至 '+a.at(-1)+'（'+a.length+' 個實際營業日）'};
export function marketMeta(e,now){
 return {title:e.name+'｜'+e.location.city+'市集・'+BRAND,desc:[e.name,e.location.city+'・'+(e.location.venue||'場地待確認'),dateSummary(e),'攤位費用：'+feeText(e),'招募狀態：'+stateLabel(e,now),'查看官方來源'].join('。')+'。'};
}
export function seoHead({title,desc,origin,route,indexable,structured=[]}){
 const url=origin?origin+'/'+route:null;
 return '<meta property="og:site_name" content="'+esc(BRAND)+'"><meta property="og:locale" content="zh_TW"><meta property="og:type" content="website"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(desc)+'"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(desc)+'">'+(url?'<link rel="canonical" href="'+esc(url)+'"><meta property="og:url" content="'+esc(url)+'">':'')+(indexable?'':'<meta name="robots" content="noindex,follow">')+structured.map(s=>'<script type="application/ld+json">'+json(s)+'</script>').join('');
}
export function breadcrumbs(origin,e){
 return {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'首頁',item:origin+'/'},{'@type':'ListItem',position:2,name:'找市集',item:origin+'/markets'},{'@type':'ListItem',position:3,name:e.name,item:origin+'/markets/'+encodeURIComponent(e.id)}]};
}
export function websiteSchema(origin){
 return {'@context':'https://schema.org','@type':'WebSite',name:BRAND,alternateName:'市集日和',url:origin+'/'};
}
export function renderShell(template,{title,desc,head='',body='',apiPath=''}){
 return template.replace(/<title>.*?<\/title>/,()=>'<title>'+esc(title)+'</title>').replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+esc(desc)+'">').replace('</head>',()=>head+(apiPath?'<meta name="market-snapshot-api" content="'+esc(apiPath)+'">':'')+'</head>').replace('<p class="loading" role="status">正在載入市集資料…</p>',()=>body||'<p class="loading" role="status">正在載入市集資料…</p>');
}
export function eventBody(e,now,asOfDate){
 const a=e.application;
 const formatDeadline=v=>!v?'未公布':v.length===10?v+'（時刻未公布）':v;
 const sessions=e.sessions.map(s=>'<li>'+esc(s.date)+' '+esc(s.startTime||'時間待確認')+(s.endTime?'–'+(s.endDayOffset?'次日 ':'')+esc(s.endTime):'')+' · '+esc(registrationLabel(e,s,now)||stateNames[sessionState(e,s,now)]||'待確認')+(a.deadlineType==='per_session'?' · 場次報名期限：'+esc(formatDeadline(deadline(e,s))):'')+'</li>').join('');
 const sources=e.sources.filter(s=>safeURL(s.url)).map(s=>'<li><a href="'+esc(safeURL(s.url))+'" rel="noopener noreferrer">查看原始來源（'+esc(s.kind)+'）</a></li>').join('');
 const source=safeURL(a.status==='announced'?e.announcement?.url:a.url);
 return '<article class="panel"><h1>'+esc(e.name)+'</h1><p>'+esc(e.organizer)+' · '+esc(e.location.city)+' · '+esc(e.location.venue||'場地待確認')+'</p><p>營業日期：'+esc(dateSummary(e))+'</p><p>公開招募狀態：'+esc(stateLabel(e,now))+'</p><p>攤位費用：'+esc(feeText(e))+'</p>'+(a.status==='announced'?'<p>尚未取得招募資訊。</p>':a.deadlineType==='per_session'?'<p>報名期限依各場次公布。</p>':'<p>一般報名期限：'+esc(a.deadlineType==='until_full'?'額滿截止（依公告）':formatDeadline(a.deadlineAt||a.deadlineDate))+'</p>')+(a.waitlistFrom?'<p>候補開始：'+esc(a.waitlistFrom)+'；是否仍受理請向主辦確認。</p>':'')+'<p>資料快照 '+esc(asOfDate)+' · 查核日期 '+esc(a.status==='announced'?e.announcement?.checkedOn||'尚未核實':a.checkedOn||'尚未核實')+'。本站為中立資訊索引，非主辦方；招募狀態為推算，並非即時名額。</p><h2>實際營業場次</h2><ul>'+sessions+'</ul><p>分列日期不代表允許單日報名。</p><h2>資料來源</h2>'+(sources?'<ul>'+sources+'</ul>':'<p>目前無可用來源連結。</p>')+(source?'<a class="btn" href="'+esc(source)+'" rel="noopener noreferrer">查看主辦原始資訊</a>':'')+'<p><a href="/markets">返回找市集</a></p></article>';
}
export function sitemapXml(origin,events){
 const paths=['','markets','calendar','about',...events.filter(e=>/^[A-Za-z0-9_-]+$/.test(e.id)).map(e=>'markets/'+encodeURIComponent(e.id))];
 return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...new Set(paths)].map(route=>'<url><loc>'+esc(origin+'/'+route)+'</loc></url>').join('')+'</urlset>';
}
export function renderLiveDetail(template,snapshot,id,now,{origin,indexable}){
 const e=snapshot.events.find(x=>x.id===id);
 if(!e)return {status:404,html:renderShell(template,{title:'找不到目前有效市集｜'+BRAND,desc:'此活動不在目前公開資料中。',head:'<meta name="robots" content="noindex,follow">',body:'<section class="panel"><h1>此活動目前不在公開資料中</h1><p>可能已結束或不在目前收錄範圍。</p><a href="/markets">探索其他市集</a></section>',apiPath:'/api/v1/snapshot'})};
 const m=marketMeta(e,now),route='markets/'+encodeURIComponent(id);
 return {status:200,html:renderShell(template,{...m,head:seoHead({...m,origin,route,indexable,structured:origin?[breadcrumbs(origin,e)]:[]}),body:eventBody(e,now,snapshot.asOfDate),apiPath:'/api/v1/snapshot'})};
}

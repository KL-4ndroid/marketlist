import {readFile,mkdir,cp,writeFile,rm} from 'node:fs/promises';
import {feeText,safeURL,validateSnapshot,publicSnapshot} from '../public/data.js';
import {pageMeta,seoOrigin,liveIndexEnabled,websiteSchema} from '../backend/public/seo.mjs';
import {publicConfig,adsTxt,privacyContact} from '../public/monetization-config.js';
const fixture=process.argv.includes('--fixture'),out=fixture?'dist-test':'dist';
const source=validateSnapshot(JSON.parse(await readFile(fixture?'test/fixtures/markets-2026-12-07.json':'public/data/markets.json','utf8'))),d=fixture?source:publicSnapshot(source),template=await readFile('public/index.html','utf8');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const apiPath=fixture?'':process.env.MARKET_SNAPSHOT_API||'';
if(apiPath&&apiPath!=='/api/v1/snapshot')throw Error('MARKET_SNAPSHOT_API must be /api/v1/snapshot');
const input=process.env.SITE_URL;
const origin=seoOrigin(input);
// Retain static build compatibility; live indexing requires explicit Production launch.
const canIndex=!!origin&&(!apiPath?process.env.VERCEL_ENV!=='preview':liveIndexEnabled(process.env));
const titles={markets:'找市集',calendar:'市集行事曆',favorites:'我的收藏',about:'關於平台',feedback:'資訊回報'};
const routes=['',...Object.keys(titles),...(apiPath?[]:d.events.map(e=>'markets/'+e.id))];
const json=x=>JSON.stringify(x).replaceAll('<','\\u003c');
const marketLinks=d.events.map(e=>'<li><a href="/markets/'+encodeURIComponent(e.id)+'">'+esc(e.name)+'</a> · '+esc(e.location.city)+' · '+esc(e.startsOn)+'</li>').join('');
function eventBody(e){
 const sources=e.sources.filter(s=>safeURL(s.url)).map(s=>'<li><a href="'+esc(safeURL(s.url))+'" rel="noopener noreferrer">'+esc(s.kind)+'</a></li>').join('');
 const sessions=e.sessions.map(s=>'<li>'+esc(s.date)+' '+esc(s.startTime||'時間待確認')+(s.endTime?'–'+(s.endDayOffset?'次日 ':'')+esc(s.endTime):'')+'</li>').join('');
 const apply=safeURL(e.application.url);return '<article class="panel"><h1>'+esc(e.name)+'</h1><p>'+esc(e.organizer)+' · '+esc(e.location.city)+' · '+esc(e.location.venue)+'</p><p>攤位費用：'+esc(feeText(e))+'</p><p>來源查核日期：'+esc(e.application.checkedOn)+'；資料快照非即時名額，最新狀態請向主辦方確認。</p><h2>實際營業日期</h2><ul>'+sessions+'</ul><p>分列日期不代表允許單日報名。</p><h2>來源</h2><ul>'+sources+'</ul>'+(apply?'<a class="btn" href="'+esc(apply)+'" rel="noopener noreferrer">查看官方招募資訊</a>':'')+'</article>';
}
await rm(out,{recursive:true,force:true});await cp('public',out,{recursive:true});
const commercial=publicConfig(process.env,{fixture});
await writeFile(out+'/monetization-public.json',JSON.stringify(commercial));
const sellers=adsTxt(commercial);if(sellers)await writeFile(out+'/ads.txt',sellers);
const contact=!fixture&&process.env.VERCEL_ENV==='production'?privacyContact(process.env):null;
if(contact){
 const path=out+'/privacy/index.html',privacy=await readFile(path,'utf8');
 await writeFile(path,privacy.replace('<!--PUBLIC_PRIVACY_CONTACT-->','<p>營運者：'+esc(contact.name)+'；隱私聯絡：<a href="mailto:'+esc(contact.email)+'">'+esc(contact.email)+'</a></p>'));
}

if(apiPath)await rm(out+'/data/markets.json',{force:true});else await writeFile(out+'/data/markets.json',JSON.stringify(d));
for(const route of routes){
 if(route&&!/^[a-zA-Z0-9_/-]+$/.test(route))throw Error('Unsafe route');
 const e=d.events.find(x=>'markets/'+x.id===route);
 const title=e?e.name+'｜'+e.location.city+'市集・MARKET DAYS 市集日和':pageMeta[route].title;
 const desc=e?[e.name,e.location.city,e.organizer,e.startsOn+' 至 '+e.endsOn,'攤商招募與官方來源，查核 '+e.application.checkedOn].join('・'):pageMeta[route].desc;
 const url=origin?origin+'/'+route:null;
 const noindex=!canIndex||['favorites','feedback'].includes(route);
 const meta='<meta property="og:site_name" content="MARKET DAYS 市集日和"><meta property="og:locale" content="zh_TW"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(desc)+'"><meta property="og:type" content="website"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(desc)+'">'+(url?'<link rel="canonical" href="'+esc(url)+'"><meta property="og:url" content="'+esc(url)+'">':'')+(noindex?'<meta name="robots" content="noindex,follow">':'');
 let structured=url&&!route?'<script type="application/ld+json">'+json(websiteSchema(origin))+'</script>':'';if(url&&e){structured='<script type="application/ld+json">'+json({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'首頁',item:origin+'/'},{'@type':'ListItem',position:2,name:'找市集',item:origin+'/markets'},{'@type':'ListItem',position:3,name:e.name,item:url}]})+'</script>'}
 const fallback=apiPath?'<h1>'+esc(titles[route]||'全台市集攤商招募')+'</h1><p>'+esc(pageMeta[route].desc)+'</p><p>最新公開市集資訊須透過資料服務取得，請啟用 JavaScript。</p>':e?eventBody(e):(!route||route==='markets')?'<h1>'+esc(titles[route]||'全台市集攤商招募')+'</h1><p>資料快照 '+esc(d.asOfDate)+'，非即時招募狀態。</p><ul>'+marketLinks+'</ul>':'<h1>'+esc(titles[route])+'</h1><p>請啟用 JavaScript 使用完整功能。</p>';
 const html=template.replace(/<title>.*?<\/title>/,()=>'<title>'+esc(title)+'</title>').replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+esc(desc)+'">').replace('</head>',()=>meta+structured+(apiPath?'<meta name="market-snapshot-api" content="'+apiPath+'">':'')+'</head>').replace('<p class="loading" role="status">正在載入市集資料…</p>',()=>fallback+'<noscript><p>篩選及收藏需要 JavaScript。</p></noscript>');
 const dir=out+(route?'/'+route:'');await mkdir(dir,{recursive:true});await writeFile(dir+'/index.html',html);
}
// Unknown detail IDs (added after deploy) use a generic client-rendered shell.
const detailShell=template.replace('</head>',()=>'<meta name="robots" content="noindex,follow">'+(apiPath?'<meta name="market-snapshot-api" content="'+apiPath+'">':'')+'</head>');
await writeFile(out+'/market-detail.html',detailShell);
if(canIndex){if(!apiPath){const urls=routes.filter(r=>!['favorites','feedback'].includes(r));await writeFile(out+'/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(r=>'<url><loc>'+esc(origin+'/'+r)+'</loc></url>').join('')+'</urlset>')}await writeFile(out+'/robots.txt','User-agent: *\nDisallow: /admin/\nSitemap: '+origin+'/sitemap.xml\n')}else{await writeFile(out+'/robots.txt','User-agent: *\nDisallow: /\n')}
console.log('Built '+routes.length+' routes; canonical/sitemap '+(origin?'enabled':'disabled until SITE_URL is configured')+'.');

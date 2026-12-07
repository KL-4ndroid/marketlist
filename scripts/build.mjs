import {readFile,mkdir,cp,writeFile,rm} from 'node:fs/promises';
const d=JSON.parse(await readFile('public/data/markets.json','utf8')),template=await readFile('public/index.html','utf8');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
await rm('dist',{recursive:true,force:true});await cp('public','dist',{recursive:true});
const routes=['markets','calendar','favorites','about','feedback',...d.events.map(e=>'markets/'+e.id)];
for(const route of routes){if(!/^[a-zA-Z0-9_:/-]+$/.test(route))throw Error('Unsafe route');await mkdir('dist/'+route,{recursive:true});const e=d.events.find(x=>'markets/'+x.id===route);const title=e?e.name+'｜MARKET DAYS':({'markets':'找市集','calendar':'市集行事曆','favorites':'我的收藏','about':'關於平台','feedback':'資訊回報'}[route]||'MARKET DAYS')+'｜市集日和';await writeFile('dist/'+route+'/index.html',template.replace(/<title>.*?<\/title>/,'<title>'+esc(title)+'</title>'))}
console.log('Built '+routes.length+' routes + home.');
import {readFile} from 'node:fs/promises';
import {sessionDecision,publicDisplaySnapshot,todayTW} from '../public/data.js';
const [file,date]=process.argv.slice(2);
if(!file||!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw Error('Usage: node scripts/diagnose-recruitment.mjs snapshot.json YYYY-MM-DD');
const now=new Date(date+'T12:00:00+08:00');
const raw=JSON.parse(await readFile(file,'utf8'));
const d=publicDisplaySnapshot(raw,now);
const tally=(items)=>items.reduce((a,k)=>(a[k]=(a[k]||0)+1,a),Object.create(null));
const checkedDates=tally(d.events.map(e=>e.application.checkedOn||'missing'));
const scenarios=[7,14,30].map(days=>{
 const rows=d.events.map(e=>e.sessions.map(s=>sessionDecision(e,s,now,days)));
 return {days,eventDetails:d.events.map((e,i)=>({id:e.id,sourceStatus:e.application.status,checkedOn:e.application.checkedOn||null,sessionStates:tally(rows[i].map(x=>x.state)),sessionReasons:tally(rows[i].map(x=>x.reason))})),openEvents:rows.filter(r=>r.some(x=>x.state==='open')).length,sessionStates:tally(rows.flat().map(x=>x.state)),sessionReasons:tally(rows.flat().map(x=>x.reason)),eventReasons:tally(rows.flatMap(r=>[...new Set(r.map(x=>x.reason))]))};
});
const stale=d.events.filter(e=>e.application.checkedOn&&((Date.parse(date)-Date.parse(e.application.checkedOn))/86400000)>7).length;
console.log(JSON.stringify({snapshotDate:d.asOfDate,analysisDate:todayTW(now),rawEvents:raw.events.length,publicEvents:d.events.length,checkedDates,staleEvents:stale,staleRatio:d.events.length?stale/d.events.length:null,scenarios},null,2));

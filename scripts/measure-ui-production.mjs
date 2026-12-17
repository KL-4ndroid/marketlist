// Read-only, repeatable lab sample of the existing public Production URL.
// No credentials, fixture injection, writes, external links or real-user INP claims.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
const base='https://marketlist-beta.vercel.app', out='ui-perf-evidence', viewport={width:1438,height:842}, samples=10;
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const result={method:'Chromium Event Timing (durationThreshold=16ms), buffered LCP and layout-shift; 10 fresh contexts per route, 2s after loaded UI, same-origin GET/HEAD only; no network/CPU throttle; not field INP',origin:base,startedAt:new Date().toISOString(),environment:{os:os.platform()+' '+os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,ramBytes:os.totalmem(),browser:browser.version(),viewport,deviceScaleFactor:1,timezone:'Asia/Taipei',runner:process.env.RUNNER_NAME??null},rows:[],errors:[]};
function setup(){
 const bag=window.__marketLab={events:[],lcp:[],shifts:[],supported:PerformanceObserver.supportedEntryTypes||[]};
 for(const type of ['event','largest-contentful-paint','layout-shift']){
  if(!bag.supported.includes(type))continue;
  try{new PerformanceObserver(list=>{for(const e of list.getEntries()){
   if(type==='event')bag.events.push({name:e.name,startTime:e.startTime,duration:e.duration,interactionId:e.interactionId,processingStart:e.processingStart,processingEnd:e.processingEnd});
   else if(type==='largest-contentful-paint')bag.lcp.push({startTime:e.startTime,size:e.size});
   else bag.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput});
  }}).observe(type==='event'?{type,buffered:true,durationThreshold:16}:{type,buffered:true})}catch{}
 }
}
const cls=entries=>{let best=0,total=0,start=-Infinity,last=-Infinity;for(const e of entries.filter(e=>!e.hadRecentInput).sort((a,b)=>a.startTime-b.startTime)){if(e.startTime-last>=1000||e.startTime-start>=5000){total=0;start=e.startTime}total+=e.value;best=Math.max(best,total);last=e.startTime}return best};
const dist=values=>{const a=values.filter(Number.isFinite).sort((a,b)=>a-b),q=p=>a.length?a[Math.ceil(a.length*p)-1]:null;return {observed:a.length,min:a[0]??null,p50:q(.5),p75:q(.75),max:a.at(-1)??null,over200:a.filter(x=>x>200).length}};
async function interaction(page,button,name,verify){
 await button.scrollIntoViewIfNeeded();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const mark=await page.evaluate(()=>performance.now());await button.click();await verify();await page.waitForTimeout(350);
 const timing=await page.evaluate(mark=>{
  const entries=window.__marketLab.events.filter(e=>e.startTime>=mark&&e.interactionId>0);
  const click=entries.find(e=>e.name==='click');const group=click?entries.filter(e=>e.interactionId===click.interactionId):[];
  return {entries:group,eventDurationMs:group.length?Math.max(...group.map(e=>e.duration)):null,clickObserved:!!click,allObservedEntries:entries.length,supported:window.__marketLab.supported.includes('event')};
 },mark);
 return {name,...timing,missingReason:timing.clickObserved?null:'No matching Event Timing click entry at the 16ms threshold; not assumed zero'};
}
async function newContext(size=viewport){
 const ctx=await browser.newContext({viewport:size,deviceScaleFactor:1,timezoneId:'Asia/Taipei',serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const req=r.request();return ['GET','HEAD'].includes(req.method())&&new URL(req.url()).origin===base?r.continue():r.abort()});
 await ctx.addInitScript(setup);return ctx;
}
async function load(page,route){
 const response=await page.goto(base+route,{waitUntil:'load',timeout:30000});if(!response?.ok())throw Error('HTTP '+response?.status()+' '+route);
 await page.locator('main[aria-busy="false"]').waitFor({state:'visible',timeout:20000});
 await page.locator(route==='/'?'#home-snapshot':route==='/markets'?'#market-result-count':'.cal-sheet').waitFor({state:'visible'});
 await page.waitForTimeout(2000);
 const observed=await page.evaluate(()=>({lcp:window.__marketLab.lcp.at(-1)?.startTime??null,shifts:window.__marketLab.shifts,supported:window.__marketLab.supported,snapshot:document.querySelector('#home-snapshot .snapshot-head,.market-results-head small,.cal-footnote')?.textContent?.trim()??null,results:document.querySelector('#market-result-count,#home-snapshot .stats,.cal-stats')?.textContent?.trim()??null,observationWindowMs:performance.now()}));
 return {...observed,cls:observed.supported.includes('layout-shift')?cls(observed.shifts):null};
}
try{
 for(const route of ['/','/markets','/calendar']){
  for(let n=1;n<=samples;n++){
   const ctx=await newContext();const name=(route==='/'?'home':route.slice(1))+'-'+String(n).padStart(2,'0');let started=false;
   try{
    await ctx.tracing.start({screenshots:true,snapshots:true,sources:false});started=true;
    const page=await ctx.newPage();const row={route,sample:n,load:await load(page,route),interactions:[]};result.rows.push(row);
    if(route==='/'){
     const target=page.locator('[data-home-period="30days"]');
     row.interactions.push(await interaction(page,target,'home-period-30days',()=>page.waitForFunction(()=>document.querySelector('[data-home-period="30days"]')?.getAttribute('aria-pressed')==='true')));
    }else if(route==='/markets'){
     const dialog=page.locator('#market-filter-dialog');
     row.interactions.push(await interaction(page,page.locator('.market-filter-open'),'filter-open',()=>dialog.waitFor({state:'visible'})));
     await dialog.locator('input[name="region"][value="south"]').check();await page.waitForTimeout(200);
     row.interactions.push(await interaction(page,dialog.getByRole('button',{name:/套用篩選/}),'filter-apply',async()=>{await dialog.waitFor({state:'hidden'});await page.waitForURL(/region=south/);await page.locator('#market-result-count').waitFor({state:'visible'})}));
    }
    console.log('LAB '+JSON.stringify({route,n,snapshot:row.load.snapshot,lcp:row.load.lcp,cls:row.load.cls,interactions:row.interactions.map(x=>({name:x.name,eventDurationMs:x.eventDurationMs,clickObserved:x.clickObserved}))}));
   }catch(e){result.errors.push({route,sample:n,error:String(e)});console.log('LAB ERROR '+route+' '+n+' '+String(e));}
   finally{if(started)await ctx.tracing.stop({path:out+'/'+name+'.zip'});await ctx.close()}
  }
 }
 // Actual Production narrow screenshots and geometry, separate from perf samples.
 result.narrow=[];
 for(const width of [320,390]){
  const ctx=await newContext({width,height:850});try{
   const page=await ctx.newPage();await load(page,'/markets');await page.getByRole('combobox',{name:'排序',exact:true}).focus();
   const sort=await page.locator('.market-sort>span').evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const t=r.getBoundingClientRect(),s=el.parentElement.querySelector('select').getBoundingClientRect();return {textWidth:t.width,gap:s.left-t.right,scrollWidth:document.documentElement.scrollWidth}});
   await page.screenshot({path:out+'/production-sort-'+width+'.png'});
   await load(page,'/calendar');const cal=await page.evaluate(()=>{const box=sel=>{const r=document.querySelector(sel).getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,bottom:r.bottom,withinViewport:r.top>=0&&r.bottom<=innerHeight}};const dates=[...document.querySelectorAll('.cal-grid button.day')].map(x=>x.getBoundingClientRect());return {picker:box('#cal-date-picker'),list:box('[data-calmode="list"]'),minWidth:Math.min(...dates.map(r=>r.width)),minHeight:Math.min(...dates.map(r=>r.height)),below44:dates.filter(r=>r.width<44).length,scrollWidth:document.documentElement.scrollWidth}});
   await page.screenshot({path:out+'/production-calendar-'+width+'.png'});result.narrow.push({width,sort,cal});
  }catch(e){result.errors.push({width,error:String(e)})}finally{await ctx.close()}
 }
}finally{
 result.finishedAt=new Date().toISOString();result.summary={loads:Object.fromEntries(['/','/markets','/calendar'].map(route=>[route,{lcp:dist(result.rows.filter(x=>x.route===route).map(x=>x.load.lcp)),cls:dist(result.rows.filter(x=>x.route===route).map(x=>x.load.cls))}])),interactions:Object.fromEntries(['home-period-30days','filter-open','filter-apply'].map(name=>{const a=result.rows.flatMap(x=>x.interactions).filter(x=>x.name===name);return [name,{attempts:a.length,missing:a.filter(x=>!x.clickObserved).length,...dist(a.map(x=>x.eventDurationMs))}]}))};
 console.log('LAB SUMMARY '+JSON.stringify(result.summary));console.log('LAB NARROW '+JSON.stringify(result.narrow));await writeFile(out+'/results.json',JSON.stringify(result,null,2));await browser.close();
 if(result.errors.length)process.exitCode=1;
}

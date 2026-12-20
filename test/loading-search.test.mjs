import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const shell=source.slice(source.indexOf('function loadingShell(){'),source.indexOf('async function init(){'));
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
test('loading search preserves repeated filters and replaces only q',()=>{
 const p=new URLSearchParams('city=台南市&city=宜蘭縣&region=south&status=open&from=2026-12-20&hideExpired=1&sort=date&q=old&q=duplicate');
 const html=vm.runInNewContext(shell+'\nloadingShell()', {path:'/markets',p,esc,heading:()=>''});
 for(const [k,v] of p)if(k!=='q')assert.ok(html.includes(`name="${k}" value="${v}"`));
 assert.equal((html.match(/name="q"/g)||[]).length,1);
 assert.ok(html.includes('name="q" value="old"'));
});
test('loading search draft is restored after render without mutating URL',()=>{
 const block=source.slice(source.indexOf(' const loadingInput=document.querySelector'),source.indexOf(' if(returning&&!loadingDraft?.focused)'));
 const input={value:'手作',selectionStart:1,selectionEnd:2};let focused=false,range;
 const target={value:'',focus(){focused=true},setSelectionRange(...args){range=args}};
 vm.runInNewContext(block,{document:{querySelector:()=>input,activeElement:input},main:{querySelector:()=>target},render(){}});
 assert.equal(target.value,'手作');assert.equal(focused,true);assert.deepEqual(range,[1,2]);
});

test('failure and retry retain original search form',()=>{
 const helper=source.slice(source.indexOf('function preserveLoadingSearch(draw)'),source.indexOf('function loadingShell(){'));
 const original={value:'手作',remove(){}};let current=original;
 const main={querySelector:()=>current,prepend(form){current=form}};
 vm.runInNewContext(helper+'\npreserveLoadingSearch(draw);preserveLoadingSearch(draw);',{main,draw(){current={remove(){current=null}}}});
 assert.equal(current,original);assert.equal(current.value,'手作');
});
test('loading transition waits for composition to finish',async()=>{
 const helper=source.slice(source.indexOf('async function waitLoadingComposition(){'),source.indexOf('function preserveLoadingSearch(draw)'));
 let release;const context={loadingComposing:true,setTimeout(fn){release=fn}};
 const pending=vm.runInNewContext(helper+'\nwaitLoadingComposition()',context);
 let finished=false;pending.then(()=>{finished=true});
 await Promise.resolve();assert.equal(finished,false);
 context.loadingComposing=false;release();await pending;assert.equal(finished,true);
});

test('composition wait expires after five seconds without compositionend',async()=>{
 const helper=source.slice(source.indexOf('async function waitLoadingComposition(){'),source.indexOf('function preserveLoadingSearch(draw)'));
 let now=0;
 const context={loadingComposing:true,Date:{now:()=>now},setTimeout(fn,ms){now+=ms;fn()}};
 await vm.runInNewContext(helper+'\nwaitLoadingComposition()',context);
 assert.equal(now,5000);assert.equal(context.loadingComposing,false);
});
test('loading search blur resets composition flag',()=>{
 const start=source.indexOf("main.addEventListener('blur',ev=>{if(ev.target.matches('#loading-search");
 assert.ok(start>=0);
 const handler=source.slice(start,source.indexOf('\n',start));
 let listener,capture;
 const context={loadingComposing:true,main:{addEventListener(type,fn,c){assert.equal(type,'blur');listener=fn;capture=c}}};
 vm.runInNewContext(handler,context);
 assert.equal(capture,true);
 listener({target:{matches:()=>false}});assert.equal(context.loadingComposing,true);
 listener({target:{matches:()=>true}});assert.equal(context.loadingComposing,false);
});

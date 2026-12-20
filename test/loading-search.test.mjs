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

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {prepareImport,validateCandidate,digest} from '../backend/intake/engine.mjs';
import {createIntakeServer} from '../backend/intake/server.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const candidate=()=>{const d=structuredClone(base);d.asOfDate='2026-12-08';d.events=[d.events[0]];d.events[0].application.checkedOn='2026-12-08';return d};
test('incremental intake retains absent markets and unchanged check dates',()=>{
 const d=candidate(),before=JSON.stringify(base),r=prepareImport(base,d);
 assert.equal(r.proposed.events.length,35);assert.equal(r.proposed.coverage.sessionDateCount,98);assert.equal(r.report.retainedMissing.length,34);
 assert.equal(r.proposed.events[0].application.checkedOn,'2026-12-08');assert.equal(r.proposed.events[1].application.checkedOn,base.events[1].application.checkedOn);
 assert.equal(r.state,'pending_review');assert.equal(JSON.stringify(base),before);
});
test('new records preserve IDs and explicit zero fees',()=>{
 const d=candidate(),e=structuredClone(base.events.find(e=>e.fees.options.some(o=>o.amountTwd===0)));
 e.id='new-market';e.name+='新梯次';e.sessions=e.sessions.map((s,i)=>({...s,id:'new-market:'+i}));
 d.events.push(e);const r=prepareImport(base,d);assert.equal(r.proposed.events.length,36);assert.ok(r.proposed.events.find(x=>x.id===e.id).fees.options.some(o=>o.amountTwd===0));
});
test('suspected identity change, missing sessions and stale edits hold original data',()=>{
 const d=candidate();d.events[0].id='new-id';d.events[0].sessions=d.events[0].sessions.map((s,i)=>({...s,id:'new-id:'+i}));
 assert.ok(prepareImport(base,d).report.held.some(x=>x.reasons.includes('possible_id_change')));
 const multi=structuredClone(base.events.find(e=>e.sessions.length>1));multi.sessions.pop();multi.application.checkedOn='2026-12-08';d.events=[multi];
 const r=prepareImport(base,d);assert.ok(r.report.held[0].reasons.includes('missing_sessions'));assert.equal(r.proposed.events.find(e=>e.id===multi.id).sessions.length,base.events.find(e=>e.id===multi.id).sessions.length);
 const same=candidate();same.events[0].application.checkedOn=base.events[0].application.checkedOn;same.events[0].name+='異動';assert.ok(prepareImport(base,same).report.held[0].reasons.includes('same_day_change'));
});
test('invalid, empty and older candidates rejected; hashes ignore object key order',()=>{
 assert.equal(validateCandidate(base),base);assert.throws(()=>prepareImport(base,{...base,events:[]}));assert.throws(()=>prepareImport(base,{...base,asOfDate:'2026-12-06'}));
 const bad=candidate();bad.events[0].sources[0].url='javascript:alert(1)';assert.throws(()=>validateCandidate(bad));
 assert.equal(digest({a:1,b:2}),digest({b:2,a:1}));
});
test('manual and automated HTTP intake share validation, persistence, auth and idempotency',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'market-intake-')),baseFile=join(dir,'base.json'),inbox=join(dir,'inbox'),token='test-only-token-12345678901234567890';
 await writeFile(baseFile,JSON.stringify(base));const server=createIntakeServer({token,inbox,baseFile});server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port,headers={Authorization:'Bearer '+token,'Content-Type':'application/json'},post=(body,mode='automatic')=>fetch(root+'/api/v1/imports',{method:'POST',headers:{...headers,'X-Intake-Mode':mode},body:JSON.stringify(body)});
 try{
  assert.equal((await fetch(root+'/api/v1/imports')).status,401);
  assert.match(await (await fetch(root)).text(),/JSON 資料接收中心/);
  assert.equal((await post({...base,events:[]})).status,422);
  const a=await post(candidate(),'manual');assert.equal(a.status,201);const r=await a.json();assert.equal(r.mode,'manual');assert.equal(r.state,'pending_review');
  const b=await post(candidate());assert.equal(b.status,200);const duplicate=await b.json();assert.equal(duplicate.id,r.id);assert.equal(duplicate.duplicate,true);
  const other=candidate();other.events[0].application.notes+='重新查核';const c=await post(other);assert.equal(c.status,201);assert.equal((await c.json()).mode,'automatic');
  const list=await (await fetch(root+'/api/v1/imports',{headers})).json();assert.equal(list.items.length,2);
  const preview=await (await fetch(root+'/api/v1/imports/'+r.id+'/preview',{headers})).json();assert.equal(preview.events.length,35);
  assert.equal((await fetch(root+'/api/v1/imports/'+r.id+'/preview')).status,401);
  assert.equal((await readdir(inbox)).length,2);assert.deepEqual(JSON.parse(await readFile(baseFile,'utf8')),base);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true})}
});

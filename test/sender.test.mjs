import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSender} from '../scripts/send-market-json.mjs';
const candidate=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const origin='https://collector.example.invalid',token='test-only-receiver-token-long-enough-12345',id='a'.repeat(64);
test('sender posts validated JSON to exact configured HTTPS endpoint and confirms known receipt',async()=>{
 const calls=[];const c=createSender({origin,token,fetcher:async(u,o)=>{calls.push([u,o]);return new Response(JSON.stringify({id,state:'published',mode:'automatic',summary:{quarantined:[]}}),{status:201})}});
 assert.equal((await c.submit(candidate)).outcome,'published');
 assert.equal(calls[0][0],origin+'/api/v1/imports');assert.equal(calls[0][1].headers.Authorization,'Bearer '+token);
 assert.equal(calls[0][1].redirect,'error');assert.deepEqual(JSON.parse(calls[0][1].body),candidate);
 assert.equal((await c.status(id)).outcome,'published');assert.equal(calls[1][0],origin+'/api/v1/imports/'+id+'/status');
 await assert.rejects(c.status('../bad'));await assert.rejects(c.submit({...candidate,events:[]}));assert.equal(calls.length,2);
 assert.throws(()=>createSender({origin:'http://example.invalid',token}));assert.throws(()=>createSender({origin:origin+'/api',token}));
});
test('sender never treats transport errors or pending receipts as confirmed publication',async()=>{
 const make=(d,status=200)=>createSender({origin,token,fetcher:async()=>new Response(JSON.stringify(d),{status})});
 assert.equal((await make({id,state:'pending_review',publicationUnconfirmed:true}).submit(candidate)).outcome,'unconfirmed');
 assert.equal((await make({id,state:'pending_review'}).submit(candidate)).outcome,'attention');
 assert.equal((await make({id,state:'published',summary:{quarantined:[{id:'x'}]}}).submit(candidate)).outcome,'published_with_quarantine');
 assert.equal((await make({id,state:'rejected',summary:{outcome:'no_change'}}).submit(candidate)).outcome,'no_change');
 assert.deepEqual(await make({secret:token},503).submit(candidate),{outcome:'unconfirmed',httpStatus:503});
 assert.deepEqual(await createSender({origin,token,fetcher:async()=>{throw Error(token)}}).submit(candidate),{outcome:'unconfirmed',reason:'network_or_timeout'});
});

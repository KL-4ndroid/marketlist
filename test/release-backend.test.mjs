import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkConfig,checkDatabase} from '../backend/repository/preflight.mjs';
import {bootstrap} from '../backend/repository/bootstrap.mjs';
import {schemaBundle,schemaFiles} from '../backend/repository/schema-bundle.mjs';
const base=JSON.parse(await readFile(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const now=new Date('2026-12-08T10:00:00+08:00');
test('release config validates staged toggles and never outputs secrets',()=>{
 assert.equal(checkConfig({}).ok,true);assert.equal(checkConfig({}).mode,'static');
 const bad=checkConfig({MARKET_SNAPSHOT_API:'/api/v1/snapshot',INTAKE_AUTO_PUBLISH:'true',NEXT_PUBLIC_SUPABASE_SECRET_KEY:'secret-value'});
 assert.equal(bad.ok,false);assert.ok(!JSON.stringify(bad).includes('secret-value'));
 const valid={MARKET_DATA_BACKEND:'supabase',MARKET_REMOTE_INTAKE:'true',INTAKE_AUTO_PUBLISH:'false',MARKET_SNAPSHOT_API:'/api/v1/snapshot',SUPABASE_URL:'https://project.example.invalid',SUPABASE_SECRET_KEY:'sb_secret_fake',INTAKE_TOKEN:'r'.repeat(32),INTAKE_ADMIN_TOKEN:'a'.repeat(32)};
 assert.equal(checkConfig(valid).ok,true);assert.equal(checkConfig({...valid,INTAKE_ADMIN_TOKEN:valid.INTAKE_TOKEN}).ok,false);
 assert.ok(!JSON.stringify(checkConfig(valid)).includes(valid.SUPABASE_SECRET_KEY));
});
test('database preflight distinguishes schema permission checks from initialization',async()=>{
 const d={schemaReady:true,anonymousRawAccess:false,anonymousRPC:false,serviceMaintenanceAccess:false,rlsEnabled:true,initialized:false};
 const r=await checkDatabase(async()=>JSON.stringify(d));assert.equal(r.ok,true);assert.equal(r.initialized,false);
 assert.equal((await checkDatabase(async()=>JSON.stringify({...d,anonymousRPC:true}))).ok,false);
});
test('first initialization is preview-first, refuses overwrite, and can be safely retried',async()=>{
 const calls=[],execute=async sql=>{calls.push(sql);return calls.length===1?'':'1'};
 const p=await bootstrap({candidate:base,now,execute});assert.equal(p.applied,false);assert.equal(p.activeEvents,35);assert.equal(calls.length,1);
 calls.length=0;await assert.rejects(bootstrap({candidate:base,now,execute,confirmation:'bad',reason:'test'}));assert.equal(calls.length,1);
 calls.length=0;const b=await bootstrap({candidate:base,now,execute,confirmation:p.confirmation,reason:'reviewed'});assert.equal(b.version,'1');assert.match(calls[1],/^select market_private\.publish_reviewed_draft\(market_private\.stage_validated_snapshot\(/);
 const existing=async()=>JSON.stringify({current:base,versionId:'1'});
 assert.equal((await bootstrap({candidate:base,now,execute:existing})).alreadyInitialized,true);
 const different=structuredClone(base);different.events[0].name+='異動';await assert.rejects(bootstrap({candidate:different,now,execute:existing}));
 await assert.rejects(bootstrap({candidate:base,now:new Date('2027-06-01T00:00:00+08:00'),execute}));
});
test('schema export is ordered and reproducible, with one outer transaction',async()=>{
 const b=await schemaBundle(),a=await schemaBundle();assert.deepEqual(a,b);
 assert.deepEqual(b.manifest.map(x=>x.name),schemaFiles);assert.ok(b.manifest.every(x=>/^[a-f0-9]{64}$/.test(x.sha256)));
 assert.equal(b.script.match(/^begin;$/gm).length,1);assert.equal(b.script.match(/^commit;$/gm).length,1);
 assert.match(b.script,/schema already exists/);
 await assert.rejects(schemaBundle(async()=> 'select 1;'));
});

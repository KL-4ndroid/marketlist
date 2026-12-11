// Disposable PostgreSQL rehearsal. Never use live credentials or publish fixtures.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {digest} from '../backend/intake/engine.mjs';
if(!process.argv[2])throw Error('Pass the local PGlite module path');
const {PGlite}=await import(pathToFileURL(resolve(process.argv[2])));
const pg=new PGlite();
const sql=name=>readFileSync(new URL('../backend/sql/'+name,import.meta.url),'utf8');
const base=JSON.parse(readFileSync(new URL('../test/fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const query=async(q,v=[])=> (await pg.query(q,v)).rows;
const bundle=async()=> (await query('select public.market_read_bundle() as value'))[0].value;
const stage=async(b,doc)=> (await query('select market_private.stage_validated_snapshot($1::jsonb,$1::jsonb,$2,$2,$3,$4,$5,$6::jsonb)::text as id',[JSON.stringify(doc),digest(doc),b.versionId,b.epoch,'TEST ONLY','{}']))[0].id;
const publish=(b,id)=>query('select market_private.publish_reviewed_draft($1,$2,$3,$4,$5)',[id,b.versionId,b.epoch,'test-only','TEST ONLY']);
function coverage(doc){
 const regions=Object.fromEntries(Object.keys(doc.labels.regions).map(k=>[k,{events:0,sessionDates:0}]));
 for(const e of doc.events){regions[e.location.region].events++;regions[e.location.region].sessionDates+=e.sessions.length}
 doc.coverage={...doc.coverage,regions,eventCount:doc.events.length,sessionDateCount:doc.events.reduce((n,e)=>n+e.sessions.length,0)};
}
try{
 await pg.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;');
 for(const f of readdirSync(new URL('../backend/sql/',import.meta.url)).filter(n=>/^00[1-9]_.*\.sql$/.test(n)).sort())await pg.exec(sql(f));
 await query('select public.market_bootstrap($1::jsonb,$2,$3)',[JSON.stringify(base),digest(base),'TEST ONLY']);
 const b=await bundle();
 const proposal=structuredClone(base);proposal.asOfDate='2026-12-08';
 const old=proposal.events[0],oldSession=old.sessions[0];
 const added={...oldSession,id:old.id+':test-only-new-session',date:oldSession.date};
 old.sessions.push(added);
 const newEvent=structuredClone(proposal.events[1]);newEvent.id='test-only-first-collection-event';newEvent.name='TEST ONLY first collection event';newEvent.sessions=newEvent.sessions.map((s,i)=>({...s,id:newEvent.id+':'+i,groupId:newEvent.id+':g1'}));proposal.events.push(newEvent);coverage(proposal);
 const draft=await stage(b,proposal);
 await pg.exec(sql('013_first_collection_dev.sql'));
 await pg.exec('set role service_role');
 const seed=await bundle();
 assert.equal(digest(seed.current),digest(base));assert.equal(seed.versionId,b.versionId);assert.equal(seed.epoch,b.epoch);
 assert.equal(Object.keys(seed.firstCollected.events).length,base.events.length);
 assert.equal(Object.keys(seed.firstCollected.sessions).length,base.events.reduce((n,e)=>n+e.sessions.length,0));
 assert.equal(seed.firstCollected.sessions[added.id],undefined);
 assert.equal(seed.firstCollected.events[newEvent.id],undefined);
 console.log('PASS migration preserves approved snapshot and only backfills actual publication, not draft');
 await publish(b,draft);
 const next=await bundle();
 assert.equal(digest(next.current),digest(proposal));
 assert.equal(next.firstCollected.events[old.id],seed.firstCollected.events[old.id]);
 assert.equal(next.firstCollected.sessions[oldSession.id],seed.firstCollected.sessions[oldSession.id]);
 assert.equal(next.firstCollected.sessions[added.id],next.publishedAt);
 assert.equal(next.firstCollected.events[newEvent.id],next.publishedAt);
 assert.equal(next.firstCollected.sessions[newEvent.sessions[0].id],next.publishedAt);
 const recheck=structuredClone(proposal);recheck.asOfDate='2026-12-09';
 const d2=await stage(next,recheck);await publish(next,d2);
 const latest=await bundle();assert.deepEqual(latest.firstCollected,next.firstCollected);
 console.log('PASS new event/session timestamp, service-role publication, recheck does not reset');
 await pg.exec('reset role');
 await query('select market_private.rollback_published_version($1,$2,$3,$4,$5)',[b.versionId,latest.versionId,latest.epoch,'test-only','TEST ONLY rollback']);
 await pg.exec('set role service_role');
 const rolled=await bundle();assert.equal(digest(rolled.current),digest(base));assert.deepEqual(rolled.firstCollected,seed.firstCollected);
 await pg.exec('reset role');
 const persisted=await query('select first_epoch::text as epoch from market_private.published_session_ids where session_id=$1',[added.id]);
 assert.equal(persisted[0].epoch,next.epoch);
 const perms=(await query("select has_table_privilege('anon','market_private.published_session_ids','SELECT') as anon_read,has_table_privilege('authenticated','market_private.published_session_ids','SELECT') as auth_read,has_table_privilege('service_role','market_private.published_session_ids','UPDATE') as service_update,has_function_privilege('anon','public.market_read_bundle()','EXECUTE') as anon_rpc"))[0];
 assert.deepEqual(perms,{anon_read:false,auth_read:false,service_update:false,anon_rpc:false});
 console.log('PASS rollback retains original first epoch, private ledger and read-only metadata permissions');
}finally{await pg.close()}

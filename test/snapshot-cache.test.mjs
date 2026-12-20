import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRecord,validRecord,isFresh,TTL,readCache,writeCache} from '../public/snapshot-cache.js';
import {publicDisplaySnapshot} from '../public/data.js';
const source=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const now=Date.parse('2026-12-20T12:00:00+08:00');
test('cache TTL exact boundary',()=>{
 const r=makeRecord(source,now);
 assert.equal(TTL,43200000);
 assert.ok(isFresh(r,now+TTL-1));
 assert.equal(isFresh(r,now+TTL),false);
 assert.equal(isFresh(r,now-1),false);
});
test('cache metadata and corruption validation',()=>{
 const r=makeRecord(source,now);
 assert.deepEqual(validRecord(r,now),r);
 for(const patch of [{cacheVersion:2},{schemaVersion:'bad'},{snapshotDate:'bad'},{snapshotVersion:'bad'},{fetchedAt:now+1},{snapshot:null}])assert.equal(validRecord({...r,...patch},now),null);
});
test('cached raw snapshot is recomputed using current date',()=>{
 const r=makeRecord(source,now);
 assert.ok(publicDisplaySnapshot(r.snapshot,new Date('2026-12-08T10:00:00+08:00')).events.length>0);
 assert.equal(publicDisplaySnapshot(r.snapshot,new Date('2027-06-01T10:00:00+08:00')).events.length,0);
});
test('unavailable IndexedDB fails safely',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 try{Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:undefined});assert.equal(await readCache(),null);assert.equal(await writeCache(makeRecord(source,now)),false)}
 finally{if(descriptor)Object.defineProperty(globalThis,'indexedDB',descriptor);else delete globalThis.indexedDB}
});

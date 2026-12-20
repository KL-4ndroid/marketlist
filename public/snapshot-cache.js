import {validateDisplaySnapshot} from './data.js';
export const TTL=12*60*60*1000;
export const CACHE_VERSION=1;
const DB='market-days-public-snapshot',STORE='snapshot',KEY='current';
export function makeRecord(snapshot,fetchedAt=Date.now()){
 snapshot=validateDisplaySnapshot(snapshot);
 return {cacheVersion:CACHE_VERSION,fetchedAt,schemaVersion:snapshot.schemaVersion,snapshotDate:snapshot.asOfDate,snapshotVersion:snapshot.snapshotVersion??null,snapshot};
}
export function validRecord(record,now=Date.now()){
 try{
  if(!record||record.cacheVersion!==CACHE_VERSION||!Number.isFinite(record.fetchedAt)||record.fetchedAt<=0||record.fetchedAt>now)return null;
  const expected=makeRecord(record.snapshot,record.fetchedAt);
  return record.schemaVersion===expected.schemaVersion&&record.snapshotDate===expected.snapshotDate&&record.snapshotVersion===expected.snapshotVersion?expected:null;
 }catch{return null}
}
export const isFresh=(record,now=Date.now())=>!!record&&now>=record.fetchedAt&&now-record.fetchedAt<TTL;
async function access(mode,operation){
 let db,timer,expired=false;
 try{return await Promise.race([new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE)};
  req.onerror=req.onblocked=()=>reject(Error('cache unavailable'));
  req.onsuccess=()=>{
   db=req.result;if(expired){db.close();return}
   try{const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);let result;
    operation(store,v=>{result=v});
    tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(Error('cache transaction failed'));
   }catch(e){reject(e)}
  };
 }),new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('cache timeout'))},1500)})])}
 finally{expired=true;clearTimeout(timer);db?.close()}
}
export async function readCache(){
 try{return validRecord(await access('readonly',(store,done)=>{const req=store.get(KEY);req.onsuccess=()=>done(req.result)}))}catch{return null}
}
export async function writeCache(record){
 try{await access('readwrite',(store,done)=>{const req=store.get(KEY);req.onsuccess=()=>{const old=validRecord(req.result);if(!old||old.fetchedAt<=record.fetchedAt)store.put(record,KEY);done(true)}});return true}catch{return false}
}

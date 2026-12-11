import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collectionUntil,publicCollectionMetadata,newBadge,newCardAttr,newSessionSummary,expireCollectionMarks,NEW_COLLECTION_MS} from '../public/new-collection.js';
import {buildPublicView} from '../backend/public/api.mjs';
import {digest} from '../backend/intake/engine.mjs';
const at='2026-12-11T10:00:00+08:00',start=new Date(at),end=new Date(+start+NEW_COLLECTION_MS);
const event={id:'event-1',sessions:[{id:'session-1',date:'2027-01-10',startTime:'11:00'},{id:'session-2',date:'2027-01-11',startTime:null}]};
const meta={events:{[event.id]:at},sessions:{'session-1':at}};
test('new collection starts at actual publication and expires exactly at 72 hours, across days and offsets',()=>{
 assert.equal(collectionUntil(meta,'events',event.id,start),+end);
 assert.equal(collectionUntil(meta,'events',event.id,new Date(+end-1)),+end);
 assert.equal(collectionUntil(meta,'events',event.id,end),null);
 assert.equal(collectionUntil(meta,'events',event.id,new Date(+start-1)),null);
 assert.equal(newBadge(meta,'events',event.id,end),'');
 assert.equal(newCardAttr(meta,'events',event.id,end),'');
});
test('unknown or invalid timestamps, unknown IDs and inherited properties never mark NEW',()=>{
 for(const value of [null,1,'2026-12-11','invalid','2026-12-11T10:00:00',{}])assert.equal(collectionUntil({events:{[event.id]:value}},'events',event.id,start),null);
 assert.equal(collectionUntil({events:Object.create({[event.id]:at})},'events',event.id,start),null);
 assert.equal(newBadge(undefined,'events',event.id,start),'');
});
test('old event new session is a dated session indicator, not an event badge',()=>{
 const sessionOnly={events:{},sessions:meta.sessions};
 assert.equal(newBadge(sessionOnly,'events',event.id,start),'');
 assert.equal(newCardAttr(sessionOnly,'events',event.id,start),'');
 const mark=newSessionSummary(sessionOnly,event,event.sessions,start);
 assert.match(mark,/2027\/01\/10 11:00/);assert.match(mark,/新收錄場次/);assert.doesNotMatch(mark,/2027\/01\/11/);
 assert.equal(newSessionSummary(meta,event,event.sessions,start),'');
 assert.equal(newSessionSummary(sessionOnly,event,[event.sessions[1]],start),'');
});
test('accessible event badge is distinct from session badge, with text as well as color',()=>{
 assert.match(newBadge(meta,'events',event.id,start),/aria-hidden="true">NEW<\/span><span class="new-collection-sr">新收錄市集/);
 assert.match(newBadge(meta,'sessions','session-1',start),/新收錄場次/);
});
test('metadata projection drops invisible, unknown, stale and future IDs',()=>{
 const bad={events:{...meta.events,ghost:at},sessions:{'session-1':at,'session-2':'2026-12-12T10:00:00+08:00',ghost:at}};
 const p=publicCollectionMetadata(bad,[event],start);
 assert.deepEqual(Object.keys(p.events),[event.id]);assert.deepEqual(Object.keys(p.sessions),['session-1']);
 assert.equal(p.events[event.id],start.toISOString());
});
test('expiry removes only decoration, leaving other card content and controls alone',()=>{
 let removed=0,cleared=0;
 const past={dataset:{newUntil:String(+end)},remove:()=>removed++};
 const future={dataset:{newUntil:String(+end+1)},remove:()=>{throw Error('premature expiry')}};
 const card={dataset:{newCardUntil:String(+end)},removeAttribute:a=>{assert.equal(a,'data-new-card-until');cleared++}};
 expireCollectionMarks({querySelectorAll:s=>s==='[data-new-until]'?[past,future]:[card]},end);
 assert.equal(removed,1);assert.equal(cleared,1);
});
test('public snapshot exposes only authoritative optional provenance and leaves source hash unchanged',()=>{
 const current=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
 const now=new Date('2026-12-07T10:00:00+08:00'),fresh=now.toISOString(),hash=digest(current);
 const e=current.events[0],s=e.sessions[0];
 const state={current,history:[],versions:{},firstCollected:{events:{[e.id]:fresh,ghost:fresh},sessions:{[s.id]:fresh,ghost:fresh}}};
 const {snapshot,metadata}=buildPublicView(state,now);
 assert.equal(metadata.versionHash,hash);assert.equal(digest(current),hash);
 assert.equal(snapshot.firstCollected.events[e.id],fresh);assert.equal(snapshot.firstCollected.sessions[s.id],fresh);
 assert.equal(snapshot.firstCollected.events.ghost,undefined);
 assert.equal(snapshot.events[0].firstCollected,undefined);
 const old={...current,firstCollected:state.firstCollected};
 assert.equal(buildPublicView({current:old,history:[],versions:{}},now).snapshot.firstCollected,undefined);
});

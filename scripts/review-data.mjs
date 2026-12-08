import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateSnapshot} from '../public/data.js';
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const withoutCheck=e=>({...e,application:{...e.application,checkedOn:null}});
const identity=e=>[e.name,e.organizer,e.location.city].map(x=>String(x??'').normalize('NFKC').replaceAll('臺','台').replace(/\s+/g,'').toLowerCase()).join('|');
export function reviewSnapshot(previous,candidate){
 validateSnapshot(previous);validateSnapshot(candidate);
 if(candidate.asOfDate<previous.asOfDate)throw Error('候選快照早於目前版本，不可直接發布');
 const old=new Map(previous.events.map(e=>[e.id,e])),next=new Map(candidate.events.map(e=>[e.id,e]));
 const added=[],missing=[],changed=[],rechecked=[],unchanged=[],possibleIdChanges=[];
 for(const [id,e] of next){
  if(!old.has(id)){added.push(id);continue}
  const before=old.get(id);
  if(equal(before,e)){unchanged.push(id);continue}
  if(equal(withoutCheck(before),withoutCheck(e))){rechecked.push(id);continue}
  const fields=[...new Set([...Object.keys(before),...Object.keys(e)])].filter(k=>!equal(before[k],e[k]));
  const prevSessions=new Map(before.sessions.map(s=>[s.id,s])),newSessions=new Map(e.sessions.map(s=>[s.id,s]));
  changed.push({id,fields,addedSessions:[...newSessions.keys()].filter(k=>!prevSessions.has(k)),missingSessions:[...prevSessions.keys()].filter(k=>!newSessions.has(k)),changedSessions:[...newSessions.keys()].filter(k=>prevSessions.has(k)&&!equal(prevSessions.get(k),newSessions.get(k)))});
 }
 for(const id of old.keys())if(!next.has(id))missing.push(id);
 for(const id of added)for(const prevId of missing)if(identity(next.get(id))===identity(old.get(prevId)))possibleIdChanges.push({previousId:prevId,candidateId:id});
 return {previousDate:previous.asOfDate,candidateDate:candidate.asOfDate,counts:{previous:old.size,candidate:next.size,added:added.length,missing:missing.length,changed:changed.length,rechecked:rechecked.length,unchanged:unchanged.length},added,missing,changed,rechecked,unchanged,possibleIdChanges,warnings:[...(previous.asOfDate===candidate.asOfDate?['同日修訂，需保留發布版本與時間']:[]),...(missing.length?['候選檔未收錄的活動不等於已取消或截止，不可自動刪除']:[]),...(possibleIdChanges.length?['疑似 ID 變動，請人工確認，不自動合併']:[])],writes:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const file=process.argv[2];if(!file)throw Error('用法：npm run data:review -- path/to/candidate.json [previous.json]');
  const previous=JSON.parse(await readFile(process.argv[3]||'public/data/markets.json','utf8')),candidate=JSON.parse(await readFile(file,'utf8'));
  console.log(JSON.stringify(reviewSnapshot(previous,candidate),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}

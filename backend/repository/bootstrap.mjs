import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runPsql,json,literal} from './stage.mjs';
import {digest,validateCandidate} from '../intake/engine.mjs';
import {todayTW,publicSnapshot} from '../../public/data.js';
// Only first initialization, never an overwrite. A single statement creates and publishes.
export async function bootstrap({candidate,execute=runPsql,now=new Date(),confirmation=null,reason=''}){
 validateCandidate(candidate);
 if(candidate.asOfDate>todayTW(now))throw Error('未來日期不可初始化');
 const active=publicSnapshot(candidate,now),hash=digest(candidate);
 if(!active.events.length)throw Error('沒有有效市集，請使用最新已查核候選資料');
 const existing=await execute('select public.market_read_bundle();');
 if(existing&&existing!=='null'){
  const b=JSON.parse(existing);
  if(!b?.current||!b.versionId)throw Error('已發布快照無法驗證');
  if(digest(b.current)!==hash)throw Error('已有發布版本，請使用正常接收與審核流程');
  return {alreadyInitialized:true,version:b.versionId,applied:false};
 }
 const preview={asOfDate:candidate.asOfDate,eventCount:candidate.events.length,activeEvents:active.events.length,activeSessions:active.coverage.sessionDateCount,confirmation:hash,applied:false};
 if(!confirmation)return preview;
 if(confirmation!==hash||typeof reason!=='string'||!reason.trim()||reason.trim().length>500)throw Error('需要正確預覽確認值與 1–500 字人工核對理由');
 const report={held:[],applied:candidate.events.map(e=>e.id)};
 const stage='market_private.stage_validated_snapshot('+[json(candidate),json(candidate),literal(hash),literal(hash),'null','null',literal('bootstrap'),json(report)].join(',')+')';
 const version=await execute('select market_private.publish_reviewed_draft('+stage+',null,null,\'administrator\','+literal(reason.trim())+');');
 if(!/^[1-9][0-9]*$/.test(version))throw Error('初始化結果未確認，請查詢目前版本');
 return {...preview,applied:true,version};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const [file,...args]=process.argv.slice(2);
  if(!file||args.length!==0&&!(args.length===3&&args[0]==='--apply'&&/^[a-f0-9]{64}$/.test(args[1])))throw Error('usage: npm run data:bootstrap -- candidate.json [--apply <confirmation> "<reason>"]');
  if(!process.env.PGHOST||!process.env.PGUSER||!process.env.PGDATABASE)throw Error('explicit PGHOST, PGUSER and PGDATABASE required');
  console.log(JSON.stringify(await bootstrap({candidate:JSON.parse(await readFile(file,'utf8')),confirmation:args[1]||null,reason:args[2]||''}),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}

// Trusted database operator only. Preview is the default, no hosted credentials required for tests.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runPsql,literal,json,id} from './stage.mjs';
import {publicSnapshot} from '../../public/data.js';
import {digest,validateCandidate} from '../intake/engine.mjs';
import {retentionPreview} from './retention.mjs';
export function planCompaction(bundle,now=new Date()){
 if(!bundle?.current||!/^\d+$/.test(bundle.versionId)||!/^\d+$/.test(bundle.epoch))throw Error('已發布基準不可用');
 const current=validateCandidate(bundle.current,{allowEmpty:true}),proposal=publicSnapshot(current,now);
 const preview=retentionPreview(current,now);
 const changed=digest(current.events)!==digest(proposal.events);
 return {baseVersion:bundle.versionId,baseEpoch:bundle.epoch,proposalHash:digest(proposal),confirmation:digest([bundle.versionId,bundle.epoch,proposal]),changed,asOfDate:current.asOfDate,retiredMarkets:preview.retiredMarkets,retiredSessions:preview.retiredSessions,activeEvents:preview.activeEvents,activeSessions:preview.activeSessions,proposal};
}
export async function compactActive({execute=runPsql,now=new Date(),confirmation=null,reason=''}={}){
 const raw=await execute('select public.market_read_bundle();');
 const {proposal,...plan}=planCompaction(raw?JSON.parse(raw):null,now);
 if(!confirmation)return {...plan,applied:false};
 if(!plan.changed||confirmation!==plan.confirmation)throw Error('預覽已變更或無需壓縮，請重新預覽');
 if(!reason.trim()||reason.trim().length>500)throw Error('需填寫 1–500 字壓縮理由');
 const version=await execute('select market_private.compact_active_snapshot('+[json(proposal),literal(plan.proposalHash),id(plan.baseVersion),id(plan.baseEpoch),literal(reason.trim())].join(',')+');');
 if(!/^[1-9][0-9]*$/.test(version))throw Error('壓縮結果未確認，請查詢目前版本');
 return {...plan,applied:true,version};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2);if(args.length!==0&&!(args.length===3&&args[0]==='--apply'&&/^[a-f0-9]{64}$/.test(args[1])))throw Error('用法：npm run data:compact [-- --apply <confirmation> "<reason>"]');
  if(!process.env.PGHOST||!process.env.PGUSER||!process.env.PGDATABASE)throw Error('需明確設定 PGHOST、PGUSER、PGDATABASE');
  console.log(JSON.stringify(await compactActive({confirmation:args[1]||null,reason:args[2]||''}),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}

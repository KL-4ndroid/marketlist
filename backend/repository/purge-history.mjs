// Trusted operator only. Never sends database credentials to the browser.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runPsql,json,literal} from './stage.mjs';
import {digest} from '../intake/engine.mjs';
export async function cleanupHistory({execute=runPsql,confirmation=null,reason=''}={}){
 const plan=JSON.parse(await execute('select market_private.history_cleanup_plan();'));
 if(!plan||!Array.isArray(plan.versionIds)||!Array.isArray(plan.batchIds)||plan.retentionDays!==7)throw Error('無效清理預覽');
 const hash=digest(plan);
 if(!confirmation)return {...plan,confirmation:hash,applied:false};
 if(hash!==confirmation||(!plan.versionIds.length&&!plan.batchIds.length))throw Error('清理清單已變更或無可清理資料，請重新預覽');
 if(typeof reason!=='string'||!reason.trim()||reason.trim().length>500)throw Error('需填寫 1–500 字清理理由');
 const result=JSON.parse(await execute('select market_private.purge_history('+json(plan)+','+literal(reason.trim())+');'));
 if(result.applied!==true)throw Error('清理結果未確認，請重新查詢');
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2);
  if(args.length!==0&&!(args.length===3&&args[0]==='--apply'&&/^[a-f0-9]{64}$/.test(args[1])))throw Error('用法：npm run data:purge-history [-- --apply <confirmation> "<reason>"]');
  if(!process.env.PGHOST||!process.env.PGUSER||!process.env.PGDATABASE)throw Error('需明確設定 PGHOST、PGUSER、PGDATABASE');
  console.log(JSON.stringify(await cleanupHistory({confirmation:args[1]||null,reason:args[2]||''}),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}

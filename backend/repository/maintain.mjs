import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runPsql} from './stage.mjs';
import {compactActive} from './compact.mjs';
import {cleanupHistory} from './purge-history.mjs';
// Operator-only daily maintenance. Each write is its own guarded transaction;
// an interrupted run is safe to inspect and retry, not an all-or-nothing batch.
export async function dailyMaintenance({execute=runPsql,apply=false,allowApply=false,now=()=>new Date()}={}){
 if(apply&&!allowApply)throw Error('需明確授權 MARKET_MAINTENANCE_APPLY=true');
 const result={mode:apply?'apply':'preview',steps:[],completed:false};
 try{
  const compact=await compactActive({execute,now:now()});
  result.steps.push({operation:'compaction',applied:false,changed:compact.changed,activeEvents:compact.activeEvents,activeSessions:compact.activeSessions,retiredMarkets:compact.retiredMarkets.length,retiredSessions:compact.retiredSessions.length});
  if(apply&&compact.changed){
   const applied=await compactActive({execute,now:now(),confirmation:compact.confirmation,reason:'每日有效場次維護'});
   Object.assign(result.steps.at(-1),{applied:applied.applied,version:applied.version});
  }
  const receipts=JSON.parse(await execute('select public.market_cleanup_receipts(false);'));
  if(!Number.isSafeInteger(receipts?.eligible)||receipts.eligible<0||receipts.applied!==false)throw Error('receipt cleanup preview unconfirmed');
  result.steps.push({operation:'receipts',eligible:receipts.eligible,applied:false});
  if(apply&&receipts.eligible>0){
   const applied=JSON.parse(await execute('select public.market_cleanup_receipts(true);'));
   if(applied?.applied!==true||!Number.isSafeInteger(applied.eligible)||applied.eligible<0)throw Error('receipt cleanup unconfirmed');
   Object.assign(result.steps.at(-1),{applied:true,eligible:applied.eligible});
  }
  const history=await cleanupHistory({execute});
  result.steps.push({operation:'history',versions:history.versionIds.length,batches:history.batchIds.length,applied:false});
  if(apply&&(history.versionIds.length||history.batchIds.length)){
   const applied=await cleanupHistory({execute,confirmation:history.confirmation,reason:'每日七天保存政策維護'});
   Object.assign(result.steps.at(-1),{applied:applied.applied});
  }
  result.completed=true;
 }catch{result.error='maintenance_step_failed_or_unconfirmed';}
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2);if(args.length>1||args[0]&&args[0]!=='--apply')throw Error('usage: npm run data:maintain [-- --apply]');
  if(!process.env.PGHOST||!process.env.PGUSER||!process.env.PGDATABASE)throw Error('explicit PGHOST, PGUSER and PGDATABASE required');
  const apply=args[0]==='--apply';
  if(apply&&process.env.PGSSLMODE!=='verify-full')throw Error('apply requires PGSSLMODE=verify-full');
  const result=await dailyMaintenance({apply,allowApply:process.env.MARKET_MAINTENANCE_APPLY==='true'});
  console.log(JSON.stringify(result,null,2));if(!result.completed)process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1}
}

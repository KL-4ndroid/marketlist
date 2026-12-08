// Trusted operator CLI. psql uses standard PG* environment / .pgpass, never a URL in argv.
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {digest,prepareImport,validateCandidate} from '../intake/engine.mjs';
import {todayTW} from '../../public/data.js';
import {retentionPreview} from './retention.mjs';
export const literal=v=>"convert_from(decode('"+Buffer.from(String(v),'utf8').toString('hex')+"','hex'),'UTF8')";
export const json=v=>literal(JSON.stringify(v))+'::jsonb';
export const id=v=>v===null?'null':/^[1-9][0-9]*$/.test(v)?v+'::bigint':(()=>{throw Error('invalid database version')})();
export function runPsql(sql){
 return new Promise((resolve,reject)=>{
  const child=spawn('psql',['-X','-w','-qAt','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});
  const chunks=[];let bytes=0;
  child.stdout.on('data',b=>{bytes+=b.length;if(bytes>32*1024*1024){child.kill();reject(Error('database output too large'));return}chunks.push(b)});
  child.stderr.resume();child.on('error',()=>reject(Error('psql unavailable')));child.stdin.on('error',()=>{});
  child.on('close',code=>code===0?resolve(Buffer.concat(chunks).toString('utf8').trim()):reject(Error('database command failed; inspect trusted database logs')));
  child.stdin.end(sql+'\n');
 });
}
export async function stageCandidate({candidate,execute=runPsql,write=false,now=new Date(),source='operator'}){
 validateCandidate(candidate);
 if(candidate.asOfDate>todayTW(now))throw Error('future candidate');
 const raw=await execute('select public.market_read_bundle();'),bundle=raw?JSON.parse(raw):null;
 if(bundle&&(!bundle.current||!bundle.versionId||!bundle.epoch))throw Error('invalid database bundle');
 const proposed=bundle?prepareImport(bundle.current,candidate):{proposed:candidate,report:{held:[],applied:candidate.events.map(e=>e.id)},candidateHash:digest(candidate),proposedHash:digest(candidate)};
 if(proposed.report.held.length||!proposed.report.applied.length)throw Error('resolve candidate conflicts or no-op before staging');
 const retention=retentionPreview(proposed.proposed,now);
 const summary={mode:write?'stage':'preview',baseVersion:bundle?.versionId??null,baseEpoch:bundle?.epoch??null,candidateHash:proposed.candidateHash,proposalHash:proposed.proposedHash,activeEvents:retention.activeEvents,activeSessions:retention.activeSessions,retention,report:proposed.report};
 if(!write)return summary;
 const sql='select market_private.stage_validated_snapshot('+[json(candidate),json(proposed.proposed),literal(proposed.candidateHash),literal(proposed.proposedHash),id(summary.baseVersion),id(summary.baseEpoch),literal(source),json(proposed.report)].join(',')+');';
 const draftId=await execute(sql);if(!/^[1-9][0-9]*$/.test(draftId))throw Error('invalid draft receipt');
 return {...summary,draftId,published:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const file=process.argv[2];if(!file||process.argv.slice(3).some(x=>x!=='--stage'))throw Error('usage: node backend/repository/stage.mjs candidate.json [--stage]');
  if(!process.env.PGHOST||!process.env.PGUSER||!process.env.PGDATABASE)throw Error('explicit PGHOST, PGUSER and PGDATABASE required');
  const candidate=JSON.parse(await readFile(file,'utf8'));
  console.log(JSON.stringify(await stageCandidate({candidate,write:process.argv.includes('--stage')}),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}

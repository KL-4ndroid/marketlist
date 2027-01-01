import {readFile,writeFile} from 'node:fs/promises';
import {formatPreflight,preflightIndexedCandidate} from '../backend/intake/indexed-preflight.mjs';

const DEFAULT_BASE='https://marketlist-beta.vercel.app/api/v1/snapshot';
const usage='用法：npm run data:preflight -- candidate.json [--base full-bundle-or-snapshot.json] [--base-url HTTPS_PUBLIC_SNAPSHOT] [--verbose] [--json] [--out report.json]';
const argv=process.argv.slice(2),flags={};
const valueFlags=new Set(['--base','--base-url','--out']);
for(let i=0;i<argv.length;i++){
 const arg=argv[i];if(arg==='--json'||arg==='--verbose'){flags[arg.slice(2)]=true;continue}if(valueFlags.has(arg)){if(!argv[i+1]||argv[i+1].startsWith('--'))throw Error(arg+' 缺少值');flags[arg]=argv[++i];continue}if(!flags.file&&!arg.startsWith('--')){flags.file=arg;continue}throw Error('未知參數：'+arg);
}
if(!flags.file){console.error(usage);process.exit(2)}

try{
 const candidate=JSON.parse((await readFile(flags.file,'utf8')).replace(/^\uFEFF/,'')),baseMode=flags['--base']?'exact':'public-projection';
 let base;
 if(baseMode==='exact'){
  const doc=JSON.parse((await readFile(flags['--base'],'utf8')).replace(/^\uFEFF/,''));base=doc?.current&&doc.current.events?doc.current:doc;
 }else{
  const url=new URL(flags['--base-url']||DEFAULT_BASE);if(url.protocol!=='https:')throw Error('公開快照網址必須使用 HTTPS');
  const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000),cache:'no-store'});if(!response.ok)throw Error('無法讀取公開快照 HTTP '+response.status);base=await response.json();
 }
 const report=preflightIndexedCandidate({base,candidate,baseMode,now:new Date()});
 if(flags['--out'])await writeFile(flags['--out'],JSON.stringify(report,null,2)+'\n');
 console.log(flags.json?JSON.stringify(report,null,2):formatPreflight(report,{verbose:flags.verbose}));
 process.exit(['manual-review-only','automatic-eligible'].includes(report.status)?0:2);
}catch(e){console.error('preflight 無法完成：'+e.message);process.exit(1)}

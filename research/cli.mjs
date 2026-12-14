import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,relative,isAbsolute} from 'node:path';
import {plan,report} from './core.mjs';
const [cmd,...args]=process.argv.slice(2);
try{
 if(cmd==='plan'&&args.length===0)console.log(JSON.stringify(plan(),null,2));
 else if(cmd==='report'&&args.length>=2){
  const [manifest,out,...rest]=args;
  let base=null,queries=null;
  if(rest.length===1&&!rest[0].startsWith('--'))base=rest[0];
  else for(let i=0;i<rest.length;i+=2){const flag=rest[i],value=rest[i+1];if(!value||value.startsWith('--'))throw Error('missing flag value');if(flag==='--base'&&!base)base=value;else if(flag==='--queries'&&!queries)queries=value;else throw Error('unknown or repeated flag');}
  const root=dirname(realpathSync(manifest));
  const repo=realpathSync(new URL('../',import.meta.url));
  const destination=resolve(realpathSync(dirname(out)),out.split(/[\\/]/).pop());
  const rel=relative(repo,destination);
  if(!rel.startsWith('..')&&!isAbsolute(rel))throw Error('private report must be outside repository');
  const r=report({entries:JSON.parse(readFileSync(manifest,'utf8')),root,base:base?JSON.parse(readFileSync(base,'utf8')):null,queryLog:queries?JSON.parse(readFileSync(queries,'utf8')):[]});
  writeFileSync(destination,JSON.stringify(r,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log('REVIEW_REQUIRED; private research report only');
 }else throw Error('Usage: node research/cli.mjs plan | report MANIFEST OUTPUT [--base LOCAL_REFERENCE_SNAPSHOT] [--queries QUERY_LOG]');
}catch(e){console.error(e.message);process.exitCode=1}

import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {dirname,resolve,relative,isAbsolute} from 'node:path';
import {plan,report} from './core.mjs';
const [cmd,...args]=process.argv.slice(2);
try{
 if(cmd==='plan'&&args.length===0)console.log(JSON.stringify(plan(),null,2));
 else if(cmd==='report'&&(args.length===2||args.length===3)){
  const [manifest,out,base]=args;
  const root=dirname(realpathSync(manifest));
  const repo=realpathSync(new URL('../',import.meta.url));
  const destination=resolve(realpathSync(dirname(out)),out.split(/[\\/]/).pop());
  const rel=relative(repo,destination);
  if(!rel.startsWith('..')&&!isAbsolute(rel))throw Error('private report must be outside repository');
  const r=report({entries:JSON.parse(readFileSync(manifest,'utf8')),root,base:base?JSON.parse(readFileSync(base,'utf8')):null});
  writeFileSync(destination,JSON.stringify(r,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log('REVIEW_REQUIRED; private research report only');
 }else throw Error('Usage: node research/cli.mjs plan | report MANIFEST OUTPUT [LOCAL_REFERENCE_SNAPSHOT]');
}catch(e){console.error(e.message);process.exitCode=1}

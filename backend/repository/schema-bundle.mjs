import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export const schemaFiles=['001_initial_schema.sql','002_publication.sql','003_history.sql','004_repository.sql','005_remote_intake.sql','006_admin.sql','007_compaction.sql','008_history_retention.sql','009_admin_bootstrap.sql','010_public_visibility.sql','011_advertising_settings.sql'];
export async function schemaBundle(read=name=>readFile(new URL('../sql/'+name,import.meta.url),'utf8')){
 const entries=[];
 for(const name of schemaFiles){
  const source=await read(name);
  if(!/^\s*begin;\s*$/im.test(source)||! /\ncommit;\s*$/i.test(source))throw Error('invalid transaction wrapper: '+name);
  const sql=source.replace(/^\s*begin;\s*$/im,'').replace(/\ncommit;\s*$/i,'');
  if(/^\s*\\/m.test(sql))throw Error('unexpected psql command: '+name);
  entries.push({name,sha256:createHash('sha256').update(source).digest('hex'),sql});
 }
 const manifest=entries.map(({name,sha256})=>({name,sha256}));
 const script=['-- MARKET DAYS v1.1 fresh-development-database installation bundle.','-- Review before use. Not a Supabase migration-history entry.','begin;',
 "select pg_advisory_xact_lock(1835102827);",
 "do $install$ begin if exists(select 1 from pg_namespace where nspname='market_private') or to_regclass('public.market_snapshot') is not null then raise exception 'MARKET DAYS schema already exists; do not replay installation'; end if; if (select count(*) from pg_roles where rolname in ('anon','authenticated','service_role'))<>3 then raise exception 'required roles missing'; end if; end $install$;",
 ...entries.map(e=>'-- '+e.name+' sha256='+e.sha256+'\n'+e.sql),'commit;',''].join('\n');
 return {manifest,script};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2);if(args.length>1||args[0]&&args[0]!=='--manifest')throw Error('usage: node backend/repository/schema-bundle.mjs [--manifest]');
  const b=await schemaBundle();process.stdout.write(args[0]?JSON.stringify(b.manifest,null,2)+'\n':b.script);
 }catch(e){console.error(e.message);process.exitCode=1}
}

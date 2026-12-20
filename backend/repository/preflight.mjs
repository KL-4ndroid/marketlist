import {checkDatabaseBinding} from './database-binding.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runPsql} from './stage.mjs';
const httpsOrigin=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash}catch{return false}};
export function checkConfig(env=process.env){
 const issues=[],enabled=env.MARKET_DATA_BACKEND==='supabase',remote=env.MARKET_REMOTE_INTAKE==='true',auto=env.INTAKE_AUTO_PUBLISH==='true',frontend=env.MARKET_SNAPSHOT_API==='/api/v1/snapshot';
 if(env.MARKET_DATA_BACKEND&&!enabled)issues.push('MARKET_DATA_BACKEND invalid');
 if(env.MARKET_SNAPSHOT_API&&!frontend)issues.push('MARKET_SNAPSHOT_API invalid');
 for(const key of ['MARKET_REMOTE_INTAKE','INTAKE_AUTO_PUBLISH','INTAKE_BOOTSTRAP_ENABLED'])if(env[key]&&!['true','false'].includes(env[key]))issues.push(key+' invalid');
 if((remote||frontend)&&!enabled)issues.push('backend must be enabled before remote intake or frontend API');
 if(env.INTAKE_AUTO_POLICY&&!['conservative','risk-v1'].includes(env.INTAKE_AUTO_POLICY))issues.push('INTAKE_AUTO_POLICY invalid');
 if(env.INTAKE_BOOTSTRAP_ENABLED==='true'&&!remote)issues.push('bootstrap requires remote intake');
 if(auto&&!remote)issues.push('automatic publication requires remote intake');
 if(enabled&&(!httpsOrigin(env.SUPABASE_URL)||!env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_')))issues.push('server-side Supabase URL or secret key missing/invalid');
 if(enabled&&(env.VERCEL==='1'||env.VERCEL_ENV!==undefined)&&!checkDatabaseBinding(env).ok)issues.push('database environment binding invalid');
 if(remote&&(!env.INTAKE_TOKEN||env.INTAKE_TOKEN.length<32||!env.INTAKE_ADMIN_TOKEN||env.INTAKE_ADMIN_TOKEN.length<32||env.INTAKE_TOKEN===env.INTAKE_ADMIN_TOKEN))issues.push('distinct receiver and administrator tokens required');
 if(env.SITE_URL&&!httpsOrigin(env.SITE_URL))issues.push('SITE_URL must be HTTPS origin');
 for(const k of Object.keys(env))if(/^(NEXT_PUBLIC_|VITE_|PUBLIC_)/.test(k)&&/(SECRET|INTAKE_TOKEN|ADMIN_TOKEN|SERVICE_ROLE|PGPASSWORD)/i.test(k)&&env[k])issues.push('public-prefixed secret variable detected');
 return {ok:issues.length===0,mode:enabled?'supabase':'static',remote,auto,frontend,issues};
}
export const databaseCheckSql=`select jsonb_build_object(
 'schemaReady',to_regprocedure('market_private.purge_history(jsonb,text)') is not null and to_regprocedure('market_private.compact_active_snapshot(jsonb,text,bigint,bigint,text)') is not null and to_regprocedure('public.market_admin_status()') is not null and to_regprocedure('public.market_bootstrap(jsonb,text,text)') is not null,
 'serviceBootstrapAccess',coalesce(has_function_privilege('service_role',to_regprocedure('public.market_bootstrap(jsonb,text,text)'),'EXECUTE'),false),
 'anonymousRawAccess',has_table_privilege('anon','public.market_snapshot','SELECT') or has_table_privilege('authenticated','public.market_snapshot','SELECT'),
 'anonymousRPC',exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'market\\_%' escape '\\' and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))),
 'serviceMaintenanceAccess',has_function_privilege('service_role','market_private.purge_history(jsonb,text)','EXECUTE') or has_function_privilege('service_role','market_private.compact_active_snapshot(jsonb,text,bigint,bigint,text)','EXECUTE'),
 'rlsEnabled',(select relrowsecurity from pg_class where oid='public.market_snapshot'::regclass),
 'initialized',exists(select 1 from public.market_snapshot where singleton));`;
export async function checkDatabase(execute=runPsql){
 const r=JSON.parse(await execute(databaseCheckSql));
 return {...r,ok:r.schemaReady===true&&r.anonymousRawAccess===false&&r.anonymousRPC===false&&r.serviceMaintenanceAccess===false&&r.rlsEnabled===true&&r.serviceBootstrapAccess===true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2);if(args.some(x=>x!=='--database'))throw Error('usage: npm run release:check [-- --database]');
  const config=checkConfig();
  let database=null;
  if(args.includes('--database')){
   if(!process.env.PGHOST||!process.env.PGUSER||!process.env.PGDATABASE)throw Error('explicit PGHOST, PGUSER and PGDATABASE required');
   database=await checkDatabase();
  }
  console.log(JSON.stringify({config,database,hostedAcceptance:false},null,2));if(!config.ok||database&&!database.ok)process.exitCode=1;
 }catch{console.error('Preflight failed; check database configuration and schema without exposing credentials.');process.exitCode=1}
}

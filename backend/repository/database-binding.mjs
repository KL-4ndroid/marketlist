// Server-only exact project binding. No request-derived inputs or network I/O.
export const DEV_ORIGIN='https://cfmheaxlhyelkedafmul.supabase.co';
export const PROD_ORIGIN='https://fvdufmvoaiypgaxnuixz.supabase.co';
export function databaseTarget(env){
 if(env.VERCEL_ENV==='preview'&&env.SUPABASE_URL===DEV_ORIGIN)return 'dev';
 if(env.VERCEL_ENV==='production'&&env.SUPABASE_URL===PROD_ORIGIN)return 'prod';
 return null;
}
export function checkDatabaseBinding(env){
 const target=databaseTarget(env),key=env.SUPABASE_SECRET_KEY;
 return target&&typeof key==='string'&&/^sb_secret_[A-Za-z0-9_-]+$/.test(key)?{ok:true,target}:{ok:false,code:'database_binding_invalid'};
}

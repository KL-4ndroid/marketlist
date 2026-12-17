-- v1.3: update only the existing private workset predicate; no snapshot writes or new columns.
begin;
set local lock_timeout='5s';
create or replace function market_private.session_is_active(e jsonb,s jsonb,at_time timestamptz)
returns boolean language plpgsql stable security invoker set search_path=pg_catalog as $active$
declare ending timestamptz;
begin
 if e->'application'->>'status'='cancelled' or s->>'availability'='cancelled' then return false; end if;
 if s->>'endTime' is null then ending:=((s->>'date')::date+1)::timestamp at time zone 'Asia/Taipei';
 else ending:=((s->>'date')::date+coalesce((s->>'endDayOffset')::int,0)+(s->>'endTime')::time) at time zone 'Asia/Taipei'; end if;
 return ending>at_time;
end $active$;
revoke all on function market_private.session_is_active(jsonb,jsonb,timestamptz) from public,anon,authenticated,service_role;

-- Existing hosted maintenance is optional. Keep its private function and ACL intact;
-- update only the stale coverage text when that exact installed reference is present.
do $native$
declare f regprocedure:=to_regprocedure('market_private.native_compact_active(boolean)'); definition text;
begin
 if f is not null then
  definition:=pg_get_functiondef(f);
  if position('僅顯示尚未結束、未取消且符合招募期限規則的場次。' in definition)>0 then
   execute replace(definition,'僅顯示尚未結束、未取消且符合招募期限規則的場次。','顯示尚未結束、未取消的場次；報名過期或期限未確認仍可瀏覽。');
  elsif position('顯示尚未結束、未取消的場次；報名過期或期限未確認仍可瀏覽。' in definition)=0 then
   raise exception 'unexpected native compaction coverage text; review installed function';
  end if;
 end if;
end $native$;
commit;

\set ON_ERROR_STOP on
begin;
set local timezone='Asia/Taipei';
create temporary table fixture(payload jsonb not null);
insert into fixture values (:'fixture'::jsonb);
select market_private.stage_validated_snapshot(payload,payload,repeat('a',64),repeat('b',64),null,null,'fixture','{}') as draft from fixture \gset
select market_private.publish_reviewed_draft(:draft,null,null,'tester','bootstrap');
select id as epoch from market_private.publication_history order by id desc limit 1 \gset
select market_private.stage_validated_snapshot(payload,jsonb_set(payload,'{coverage,notes}','"admin fixture"'),repeat('a',64),repeat('c',64),:draft,:epoch,'fixture','{}') as next_draft from fixture \gset
select market_private.publish_reviewed_draft(:next_draft,:draft,:epoch,'tester','second');
set local role service_role;
do $test$
declare s jsonb:=public.market_admin_status(); v bigint; e bigint; prior bigint; control bigint;
begin
 v:=(s->>'version')::bigint;e:=(s->>'epoch')::bigint;
 prior:=(s#>>'{versions,1,id}')::bigint;control:=(s->>'controlRevision')::bigint;
 if jsonb_array_length(s->'versions')<>2 or jsonb_array_length(s#>'{snapshot,events}')<>35 or (s#>>'{counts,pending}')::int<>0 then raise exception 'admin overview mismatch'; end if;
 if public.market_admin_version(prior) is null then raise exception 'missing historical snapshot'; end if;
 if public.market_admin_pause(true,e,control,'pause test')->>'autoPaused'<>'true' then raise exception 'pause failed'; end if;
 if public.market_admin_pause(false,e,control,'stale test')->>'error'<>'stale_base' then raise exception 'stale control accepted'; end if;
 s:=public.market_admin_status();control:=(s->>'controlRevision')::bigint;
 if public.market_admin_pause(false,e,control,'resume test')->>'autoPaused'<>'false' then raise exception 'resume failed'; end if;
 if public.market_admin_rollback(prior,v,e,'restore test')->>'version'<>prior::text then raise exception 'rollback failed'; end if;
 s:=public.market_admin_status();
 if s->>'autoPaused'<>'true' or s->>'version'<>prior::text or jsonb_array_length(s->'history')<>3 then raise exception 'rollback control/history mismatch'; end if;
 if public.market_admin_pause(false,e,control,'stale epoch')->>'error'<>'stale_base' then raise exception 'stale epoch accepted'; end if;
 if has_function_privilege('anon','public.market_admin_status()','EXECUTE') or has_function_privilege('authenticated','public.market_admin_rollback(bigint,bigint,bigint,text)','EXECUTE') then raise exception 'admin exposed'; end if;
end $test$;
reset role;
rollback;
select 'admin overview, protected history, pause and rollback smoke passed' as result;

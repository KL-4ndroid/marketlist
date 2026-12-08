\set ON_ERROR_STOP on
begin;
set local timezone='Asia/Taipei';
create temporary table fixture(payload jsonb not null);
insert into fixture values (:'fixture'::jsonb);
select market_private.stage_validated_snapshot(payload,payload,repeat('a',64),repeat('b',64),null,null,'fixture','{}') as draft from fixture \gset
select market_private.publish_reviewed_draft(:draft,null,null,'tester','bootstrap');
-- Pass fixture to the service_role transaction without granting table access.
select set_config('market.test_fixture',payload::text,true) from fixture;
set local role service_role;
do $test$
declare b jsonb:=public.market_read_bundle(); p jsonb; r jsonb; v bigint; epoch bigint;
begin
 v:=(b->>'versionId')::bigint;epoch:=(b->>'epoch')::bigint;
 p:=jsonb_set(b->'current','{coverage,notes}','"remote test"');
 r:=public.market_receive(repeat('d',64),repeat('a',64),repeat('c',64),v,epoch,'manual',b->'current',p,'{"held":[],"applied":["fixture"]}','{"activeEvents":35}');
 if r->>'state'<>'pending_review' or (r->>'duplicate')::boolean then raise exception 'receive failed'; end if;
 r:=public.market_receive(repeat('d',64),repeat('a',64),repeat('c',64),v,epoch,'manual',b->'current',p,'{"held":[],"applied":["fixture"]}','{"activeEvents":35}');
 if not (r->>'duplicate')::boolean then raise exception 'duplicate failed'; end if;
 if public.market_read_bundle()->>'versionId'<>v::text then raise exception 'pending candidate leaked'; end if;
 if public.market_decide(repeat('d',64),'publish','administrator','reviewed',repeat('x',64))->>'error'<>'unresolved_candidate' then raise exception 'incorrect hash accepted'; end if;
 r:=public.market_decide(repeat('d',64),'publish','administrator','reviewed',repeat('c',64));
 if r->>'state'<>'published' then raise exception 'publish failed'; end if;
 if public.market_read_bundle()#>>'{current,coverage,notes}'<>'remote test' then raise exception 'publication not atomic'; end if;
 if public.market_receive(repeat('e',64),repeat('a',64),repeat('c',64),v,epoch,'manual',b->'current',p,'{"held":[],"applied":["fixture"]}','{}')->>'error'<>'stale_base' then raise exception 'stale receive accepted'; end if;
 if has_function_privilege('anon','public.market_receipt(text,boolean)','EXECUTE') or has_function_privilege('authenticated','public.market_decide(text,text,text,text,text)','EXECUTE') then raise exception 'public write or private read exposed'; end if;
end $test$;
reset role;
update market_private.remote_receipts set decided_at=clock_timestamp()-interval '8 days';
set local role service_role;
do $test$
begin
 if (public.market_cleanup_receipts(false)->>'eligible')::int<>1 or public.market_receipt(repeat('d',64),true)->'proposal'='null'::jsonb then raise exception 'preview mutated data'; end if;
 if (public.market_cleanup_receipts(true)->>'eligible')::int<>1 then raise exception 'cleanup count mismatch'; end if;
 if public.market_receipt(repeat('d',64),true)->'proposal'<>'null'::jsonb then raise exception 'receipt copy retained'; end if;
 if public.market_read_bundle()#>>'{current,coverage,notes}'<>'remote test' then raise exception 'cleanup changed publication'; end if;
end $test$;
reset role;
rollback;
select 'remote intake, publish and seven-day receipt cleanup smoke passed' as result;

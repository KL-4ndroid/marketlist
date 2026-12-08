\set ON_ERROR_STOP on
begin;
set local timezone='Asia/Taipei';
create temporary table fixture(payload jsonb not null);
insert into fixture values (:'fixture'::jsonb);
select market_private.stage_validated_snapshot(payload,payload,repeat('a',64),repeat('b',64),null,null,'fixture','{}') as v1 from fixture \gset
select market_private.publish_reviewed_draft(:v1,null,null,'tester','first');
select id as e1 from market_private.publication_history order by id desc limit 1 \gset
select market_private.stage_validated_snapshot(jsonb_set(payload,'{coverage,notes}','"second"'),jsonb_set(payload,'{coverage,notes}','"second"'),repeat('c',64),repeat('d',64),:v1,:e1,'fixture','{}') as v2 from fixture \gset
select market_private.publish_reviewed_draft(:v2,:v1,:e1,'tester','second');
select id as e2 from market_private.publication_history order by id desc limit 1 \gset
select market_private.stage_validated_snapshot(jsonb_set(payload,'{coverage,notes}','"third"'),jsonb_set(payload,'{coverage,notes}','"third"'),repeat('e',64),repeat('f',64),:v2,:e2,'fixture','{}') as v3 from fixture \gset
select market_private.publish_reviewed_draft(:v3,:v2,:e2,'tester','third');
update market_private.publication_history set published_at=clock_timestamp()-interval '8 days';
update market_private.import_batches set received_at=clock_timestamp()-interval '8 days';
do $test$
declare p jsonb; first_id bigint; second_id bigint; third_id bigint; result jsonb; e bigint; first_batch bigint;
begin
 select min(id),max(id) into first_id,third_id from market_private.snapshot_versions;
 select id into second_id from market_private.snapshot_versions where id not in(first_id,third_id);
 select batch_id into first_batch from market_private.snapshot_versions where id=first_id;
 select max(id) into e from market_private.publication_history;
 p:=market_private.history_cleanup_plan();
 if p->'versionIds'<>jsonb_build_array(first_id::text) or p->'batchIds'<>jsonb_build_array(first_batch::text) then raise exception 'unexpected retention plan: %',p; end if;
 if has_function_privilege('service_role','market_private.purge_history(jsonb,text)','EXECUTE') or has_function_privilege('anon','market_private.history_cleanup_plan()','EXECUTE') then raise exception 'purge privilege exposed'; end if;
 begin
  perform market_private.purge_history('{}','stale');
  raise exception 'stale cleanup accepted';
 exception when raise_exception then if sqlerrm<>'cleanup plan changed' then raise; end if; end;
 result:=market_private.purge_history(p,'fixture expired');
 if result->>'applied'<>'true' then raise exception 'cleanup failed'; end if;
 if (select payload->>'purged' from market_private.snapshot_versions where id=first_id)<>'true' or (select payload from market_private.import_batches where id=first_batch)<>'{}'::jsonb then raise exception 'old payload retained'; end if;
 if exists(select 1 from market_private.market_revisions where version_id=first_id) or exists(select 1 from market_private.session_revisions where version_id=first_id) then raise exception 'old projections retained'; end if;
 if (select count(*) from market_private.publication_history)<>3 or (select count(*) from market_private.published_market_ids)<>35 or (select count(*) from market_private.retention_audit)<>1 then raise exception 'audit or identity lost'; end if;
 if public.market_admin_version(first_id) is not null or public.market_admin_version(second_id) is null or public.market_admin_version(third_id) is null then raise exception 'recovery availability incorrect'; end if;
 if public.market_read_bundle()#>>'{current,coverage,notes}'<>'third' or public.market_read_bundle()#>>'{previous,coverage,notes}'<>'second' or jsonb_array_length(public.market_read_bundle()->'seenIds')<>35 then raise exception 'read bundle changed'; end if;
 if public.market_admin_rollback(first_id,third_id,e,'no longer available')->>'error'<>'not_found' then raise exception 'purged rollback allowed'; end if;
 if market_private.history_cleanup_plan()->'versionIds'<>'[]'::jsonb then raise exception 'cleanup not idempotent'; end if;
 perform public.market_admin_rollback(second_id,third_id,e,'protected rollback');
 if public.market_read_bundle()#>>'{current,coverage,notes}'<>'second' then raise exception 'protected recovery failed'; end if;
end $test$;
-- Verify post-retention privileges and the actual service_role write path.
set local role service_role;
do $test$
declare b jsonb:=public.market_read_bundle(); p jsonb; v bigint; epoch bigint; draft bigint;
begin
 if jsonb_array_length(b->'seenIds')<>35 or b#>>'{current,coverage,notes}'<>'second' then raise exception 'service read after retention failed'; end if;
 if jsonb_array_length(public.market_admin_status()->'versions')<>2 then raise exception 'purged version listed'; end if;
 v:=(b->>'versionId')::bigint;epoch:=(b->>'epoch')::bigint;
 p:=jsonb_set(b->'current','{coverage,notes}','"service after purge"');
 -- Reuse a candidate hash whose old payload is purged; retain its lightweight batch ID.
 draft:=market_private.stage_validated_snapshot(b->'current',p,repeat('a',64),repeat('1',64),v,epoch,'manual','{}');
 perform market_private.publish_reviewed_draft(draft,v,epoch,'administrator','post purge test');
 if public.market_read_bundle()#>>'{current,coverage,notes}'<>'service after purge' then raise exception 'publication after purge failed'; end if;
end $test$;
reset role;
rollback;
select 'seven-day payload cleanup and recovery protection smoke passed' as result;

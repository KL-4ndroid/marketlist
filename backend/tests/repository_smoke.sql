\set ON_ERROR_STOP on
begin;
set local timezone='Asia/Taipei';
create temporary table fixture(payload jsonb not null);
insert into fixture values (:'fixture'::jsonb);
select market_private.stage_validated_snapshot(payload,payload,repeat('a',64),repeat('b',64),null,null,'fixture','{}'::jsonb) as draft from fixture \gset
do $test$
begin
 if (select count(*) from market_private.market_revisions)<>35 or (select count(*) from market_private.session_revisions)<>98 then raise exception 'staging projection mismatch'; end if;
 if public.market_read_bundle() is not null then raise exception 'draft leaked'; end if;
 if has_function_privilege('anon','public.market_read_bundle()','EXECUTE') or has_function_privilege('authenticated','public.market_read_bundle()','EXECUTE') then raise exception 'read bundle exposed'; end if;
 if has_table_privilege('anon','public.market_snapshot','SELECT') or has_table_privilege('authenticated','public.market_snapshot','SELECT') then raise exception 'raw snapshot exposed'; end if;
 if has_function_privilege('service_role','market_private.stage_validated_snapshot(jsonb,jsonb,text,text,bigint,bigint,text,jsonb)','EXECUTE') then raise exception 'staging exposed'; end if;
 if has_table_privilege('service_role','market_private.import_batches','SELECT') or has_table_privilege('service_role','public.market_snapshot','UPDATE') then raise exception 'excess read-role grants'; end if;
end $test$;
select market_private.publish_reviewed_draft(:draft,null,null,'tester','fixture bootstrap');
select id as epoch from market_private.publication_history order by id desc limit 1 \gset
select market_private.stage_validated_snapshot(payload,jsonb_set(payload,'{coverage,notes}','"repository next"'),repeat('a',64),repeat('c',64),:draft,:epoch,'fixture','{}'::jsonb) as next_draft from fixture \gset
select market_private.publish_reviewed_draft(:next_draft,:draft,:epoch,'tester','second fixture');
set local role service_role;
do $test$
declare b jsonb:=public.market_read_bundle();
begin
 if jsonb_array_length(b#>'{current,events}')<>35 or jsonb_array_length(b#>'{previous,events}')<>35 or jsonb_array_length(b->'seenIds')<>35 then raise exception 'read bundle mismatch'; end if;
 if b ? 'reason' or b ? 'actor' then raise exception 'audit details leaked'; end if;
 if b#>>'{current,coverage,notes}'<>'repository next' then raise exception 'wrong publication'; end if;
end $test$;
reset role;
rollback;
select 'repository staging and protected read bundle smoke passed' as result;

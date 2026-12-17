\set ON_ERROR_STOP on
begin;
set local timezone='Asia/Taipei';
create temporary table fixture(payload jsonb not null);
insert into fixture values (:'fixture'::jsonb);
-- Fixed-time JS projection comparison supplied by CI, covering expiry boundaries.
create temporary table expected(at_time timestamptz,events jsonb);
\copy expected from '/tmp/market-compaction-projections.csv' with (format csv)
do $test$
begin
 if exists(select 1 from expected x cross join fixture f where market_private.active_event_projection(f.payload,x.at_time) is distinct from x.events) then raise exception 'SQL and JS expiry projections differ'; end if;
end $test$;
-- Verify future activities survive old deadlines and the private ACL remains closed.
do $visibility$
declare e jsonb:='{"application":{"status":"closed","deadlineType":"date","deadlineDate":"2026-12-01"}}'; s jsonb:='{"date":"2027-01-31","endTime":"18:00","endDayOffset":0,"availability":"closed"}';
begin
 if not market_private.session_is_active(e,s,'2027-01-10T12:00:00+08:00') then raise exception 'future expired registration removed'; end if;
 if market_private.session_is_active(e,s,'2027-01-31T18:00:00+08:00') then raise exception 'ended session retained'; end if;
 if market_private.session_is_active(e,s||'{"availability":"cancelled"}'::jsonb,'2027-01-10T12:00:00+08:00') then raise exception 'cancelled session retained'; end if;
 if has_function_privilege('anon','market_private.session_is_active(jsonb,jsonb,timestamptz)','EXECUTE') or has_function_privilege('authenticated','market_private.session_is_active(jsonb,jsonb,timestamptz)','EXECUTE') or has_function_privilege('service_role','market_private.session_is_active(jsonb,jsonb,timestamptz)','EXECUTE') then raise exception 'private predicate exposed'; end if;
end $visibility$;
-- An intentionally ended source snapshot ensures the actual clock always allows a zero-active publication.
update fixture f set payload=jsonb_set(f.payload,'{events}',(
 select jsonb_agg(e.value||jsonb_build_object('startsOn','2000-01-01','endsOn','2000-01-01','sessions',(
 select jsonb_agg(s.value||jsonb_build_object('date','2000-01-01')) from jsonb_array_elements(e.value->'sessions') s(value))))
 from jsonb_array_elements(f.payload->'events') e(value)));
select market_private.stage_validated_snapshot(payload,payload,repeat('a',64),repeat('b',64),null,null,'fixture','{}') as draft from fixture \gset
select market_private.publish_reviewed_draft(:draft,null,null,'tester','bootstrap');
select id as epoch from market_private.publication_history order by id desc limit 1 \gset
do $test$
declare p jsonb; v bigint; e bigint; n bigint;
begin
 select payload,version_id into p,v from public.market_snapshot where singleton;
 select max(id) into e from market_private.publication_history;
 if has_function_privilege('service_role','market_private.compact_active_snapshot(jsonb,text,bigint,bigint,text)','EXECUTE') or has_function_privilege('anon','market_private.compact_active_snapshot(jsonb,text,bigint,bigint,text)','EXECUTE') then raise exception 'compaction exposed'; end if;
 begin
  perform market_private.compact_active_snapshot(p,repeat('d',64),v,e,'invalid');
  raise exception 'wrong compaction accepted';
 exception when raise_exception then if sqlerrm<>'compaction changed active content' then raise; end if; end;
 p:=jsonb_set(jsonb_set(jsonb_set(p,'{events}','[]'::jsonb),'{coverage,eventCount}','0'::jsonb),'{coverage,sessionDateCount}','0'::jsonb);
 begin
  perform market_private.compact_active_snapshot(p,repeat('d',64),v,e+1,'stale');
  raise exception 'stale compaction accepted';
 exception when raise_exception then if sqlerrm<>'stale compaction base' then raise; end if; end;
 n:=market_private.compact_active_snapshot(p,repeat('d',64),v,e,'expired fixture');
 if (select version_id from public.market_snapshot)<>n or jsonb_array_length(public.market_read_bundle()#>'{current,events}')<>0 then raise exception 'empty active set not published'; end if;
 if (select count(*) from market_private.market_revisions where version_id=n)<>0 or (select count(*) from market_private.market_revisions where version_id=v)<>35 then raise exception 'active projections or recovery history lost'; end if;
 if (select payload->>'asOfDate' from public.market_snapshot)<>(select payload->>'asOfDate' from market_private.snapshot_versions where id=v) then raise exception 'compaction fabricated freshness'; end if;
end $test$;
rollback;
select 'active projection parity, guarded compaction and zero snapshot smoke passed' as result;

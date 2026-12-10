-- DEV operator-only smoke test. All fixture rows roll back in a subtransaction.
-- Sequence counters may advance; do not run against PROD.
do $test$
declare
 b jsonb; proposal jsonb; v bigint; ep bigint; d bigint; h text; before_count bigint;
 today_text text:=to_char(now() at time zone 'Asia/Taipei','YYYY-MM-DD');
 event_day text:=to_char((now() at time zone 'Asia/Taipei')::date+30,'YYYY-MM-DD');
 test_id text:='test-only-v11-draft-gate';
 e jsonb; r jsonb:='{"policy":"announcement-intake-dev-v1","publishable":false,"writes":false}'::jsonb;
 constraint_name text;
begin
 select payload,version_id into strict b,v from public.market_snapshot where singleton;
 select max(id) into ep from market_private.publication_history;
 select count(*) into before_count from market_private.snapshot_versions;
 if b->>'schemaVersion'<>'1.0.0' or current_user='service_role' then raise exception 'test requires legacy baseline and operator'; end if;
 if exists(select 1 from market_private.markets where id=test_id) then raise exception 'fixture ID already exists'; end if;
 e:=jsonb_build_object('id',test_id,'name','TEST ONLY','organizer','TEST ONLY','categories','[]'::jsonb,
 'location',jsonb_build_object('region','south','city','台南市','venue','TEST ONLY','address',null),
 'startsOn',event_day,'endsOn',event_day,'sessions',jsonb_build_array(jsonb_build_object('id',test_id||'-session','date',event_day,'startTime',null,'endTime',null,'endDayOffset',0,'applicationDeadlineAt',null,'availability','not_reported','groupId',null)),
 'application','{"status":"announced","url":null,"method":null,"loginProvider":null,"deadlineType":"unpublished","deadlineDate":null,"deadlineAt":null,"checkedOn":null,"evidence":null,"waitlistFrom":null,"eligibleCategories":[]}'::jsonb,
 'announcement',jsonb_build_object('kind','organizer_announcement','url','https://example.com/test-only','verification','direct','checkedOn',today_text,'summary','Synthetic fixture only','marketBasis','Synthetic fixture only'),
 'fees','{"currency":"TWD","visibility":"unpublished","options":[],"depositTwd":null,"depositRefundable":null,"mandatoryExtraFees":null}'::jsonb,
 'sources','[{"kind":"organizer_announcement","url":"https://example.com/test-only"}]'::jsonb);
 proposal:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(b,'{schemaVersion}','"1.1.0"'),'{labels,statuses,announced}','"活動預告"'),'{asOfDate}',to_jsonb(today_text)),'{events}',(b->'events')||jsonb_build_array(e));
 -- Test-only unique digest, not the application canonical digest.
 h:=encode(sha256(convert_to(proposal::text,'UTF8')),'hex');
 begin
  perform market_private.stage_validated_snapshot(proposal,proposal,h,h,v,ep,'automatic',r);
  raise exception 'unexpected wrong-source success';
 exception when raise_exception then
  if sqlerrm<>'announcement staging requires operator preflight' then raise; end if;
 end;
 begin
  execute 'set local role service_role';
  perform market_private.stage_validated_snapshot(proposal,proposal,h,h,v,ep,'announcement_dev_preflight',r);
  raise exception 'unexpected service role success';
 exception when raise_exception then
  if sqlerrm<>'announcement staging requires operator preflight' then raise; end if;
 end;
 if current_user='service_role' then raise exception 'test role not restored'; end if;
 begin
  d:=market_private.stage_validated_snapshot(proposal,proposal,h,h,v,ep,'announcement_dev_preflight',r);
  if not exists(select 1 from market_private.snapshot_versions where id=d and schema_version='1.1.0' and review_state='draft' and payload=proposal and parent_version_id=v) then raise exception 'draft not stored correctly'; end if;
  if not exists(select 1 from market_private.market_revisions where version_id=d and market_id=test_id and source_status='announced' and checked_on is null and application_url is null and payload->'announcement'=e->'announcement') then raise exception 'announcement projection mismatch'; end if;
  if not exists(select 1 from market_private.session_revisions where version_id=d and market_id=test_id and application_deadline_at is null and start_time is null and end_time is null) then raise exception 'unknown session projection mismatch'; end if;
  begin
   update market_private.snapshot_versions set review_state='approved',approved_at=now(),approved_by='test-only' where id=d;
   raise exception 'unexpected v1.1 approval';
  exception when check_violation then
   get stacked diagnostics constraint_name=constraint_name;
   if constraint_name<>'snapshot_versions_schema_version_check' then raise; end if;
  end;
  if (select version_id from public.market_snapshot where singleton) is distinct from v then raise exception 'public version changed'; end if;
  raise exception using errcode='ZX001',message='intentional fixture rollback';
 exception when sqlstate 'ZX001' then null;
 end;
 if (select count(*) from market_private.snapshot_versions)<>before_count or exists(select 1 from market_private.markets where id=test_id) or exists(select 1 from market_private.import_batches where content_sha256=h) then raise exception 'fixture rollback incomplete'; end if;
 if (select payload from public.market_snapshot where singleton) is distinct from b or (select max(id) from market_private.publication_history) is distinct from ep then raise exception 'public baseline changed'; end if;
end $test$;
select 'PASS: operator draft, projection, source guard, service-role guard, approval block, rollback, public baseline unchanged' as result;

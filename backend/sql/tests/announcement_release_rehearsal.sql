-- DEV transaction-only rehearsal. No fixture or relaxed constraint commits.
-- Run against DEV only; identity sequences can advance despite rollback.
do $rehearsal$
declare
 b jsonb; proposal jsonb; v bigint; ep bigint; d bigint; h text; base_hash text;
 before_count bigint; new_epoch bigint; paused boolean; pub_time timestamptz;
 today_text text:=to_char(now() at time zone 'Asia/Taipei','YYYY-MM-DD');
 event_day text:=to_char((now() at time zone 'Asia/Taipei')::date+30,'YYYY-MM-DD');
 test_id text:='test-only-v11-publication-rehearsal';
 e jsonb; r jsonb; c text;
begin
 select payload,version_id,published_at into strict b,v,pub_time from public.market_snapshot where singleton;
 select max(id) into ep from market_private.publication_history;
 select count(*) into before_count from market_private.snapshot_versions;
 select auto_paused into strict paused from market_private.remote_control where singleton;
 select content_sha256 into strict base_hash from market_private.snapshot_versions where id=v;
 if b->>'schemaVersion'<>'1.0.0' or current_user='service_role' then raise exception 'requires legacy DEV baseline and operator'; end if;
 if exists(select 1 from market_private.markets where id=test_id) then raise exception 'fixture already exists'; end if;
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

 r:=jsonb_build_object('policy','announcement-intake-dev-v1','publishable',false,'writes',false,'draft',jsonb_build_object('stageEligible',true,'held','[]'::jsonb,'blockers','[]'::jsonb,'applied',jsonb_build_array(test_id),'confirmation',jsonb_build_object('baseVersion',v::text,'baseEpoch',ep::text,'baseHash',base_hash,'candidateHash',h,'proposalHash',h)));
 begin
  -- DDL and data changes are contained by the same subtransaction.
  execute $migration$-- Candidate DEV release gate; NOT applied by the normal v1 schema bundle.
-- Requires explicit release approval after full integration; retain 010 until then.

alter table market_private.snapshot_versions
 drop constraint snapshot_versions_schema_version_check,
 add constraint snapshot_versions_schema_version_check check (schema_version in ('1.0.0','1.1.0'));
alter table public.market_snapshot
 drop constraint market_snapshot_payload_check1,
 add constraint market_snapshot_payload_check1 check ((payload->>'schemaVersion' in ('1.0.0','1.1.0')) is true);

-- An existing service-role RPC cannot approve a v1.1 draft or move a v1.1 public pointer.
-- Trusted table owner remains the only operator for the version migration and rollback.
create function market_private.guard_announcement_approval() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $guard$
begin
 if new.schema_version='1.1.0' and new.review_state='approved' and
 current_user<>pg_get_userbyid((select relowner from pg_class where oid='market_private.snapshot_versions'::regclass))
 then raise exception 'announcement approval requires trusted operator'; end if;
 return new;
end $guard$;
revoke all on function market_private.guard_announcement_approval() from public,anon,authenticated,service_role;
create trigger guard_announcement_approval before insert or update on market_private.snapshot_versions
 for each row execute function market_private.guard_announcement_approval();

create function market_private.guard_announcement_pointer() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $guard$
begin
 if (new.payload->>'schemaVersion'='1.1.0' or (tg_op='UPDATE' and old.payload->>'schemaVersion'='1.1.0')) and
 current_user<>pg_get_userbyid((select relowner from pg_class where oid='public.market_snapshot'::regclass))
 then raise exception 'announcement publication or rollback requires trusted operator'; end if;
 return new;
end $guard$;
revoke all on function market_private.guard_announcement_pointer() from public,anon,authenticated,service_role;
create trigger guard_announcement_pointer before insert or update on public.market_snapshot
 for each row execute function market_private.guard_announcement_pointer();

create function market_private.publish_announcement_operator(draft_id bigint,expected_version bigint,expected_epoch bigint,expected_base_hash text,expected_candidate_hash text,expected_proposal_hash text,reason_text text)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $publish$
declare d market_private.snapshot_versions%rowtype; b market_private.import_batches%rowtype; token jsonb; report jsonb;
begin
 if current_user<>pg_get_userbyid((select relowner from pg_class where oid='market_private.snapshot_versions'::regclass)) then raise exception 'trusted operator required'; end if;
 if nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'reason required'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 if (select version_id from public.market_snapshot where singleton) is distinct from expected_version or
 (select max(id) from market_private.publication_history) is distinct from expected_epoch then raise exception 'stale announcement base or epoch'; end if;
 select * into strict d from market_private.snapshot_versions where id=draft_id for update;
 select * into strict b from market_private.import_batches where id=d.batch_id;
 report:=b.review_report->'draft'; token:=report->'confirmation';
 if d.schema_version<>'1.1.0' or d.review_state<>'draft' or d.parent_version_id is distinct from expected_version or
 b.source_label<>'announcement_dev_preflight' or b.purged_at is not null or
 d.content_sha256 is distinct from expected_proposal_hash or b.content_sha256 is distinct from expected_candidate_hash or
 (select content_sha256 from market_private.snapshot_versions where id=expected_version) is distinct from expected_base_hash or
 token->>'baseVersion' is distinct from expected_version::text or token->>'baseEpoch' is distinct from expected_epoch::text or
 token->>'baseHash' is distinct from expected_base_hash or token->>'candidateHash' is distinct from expected_candidate_hash or
 token->>'proposalHash' is distinct from expected_proposal_hash or report->'stageEligible' is distinct from 'true'::jsonb or
 report->'blockers' is distinct from '[]'::jsonb or report->'held' is distinct from '[]'::jsonb or
 coalesce(jsonb_array_length(report->'applied'),0)=0 then raise exception 'unconfirmed announcement draft'; end if;
 -- Reuse the existing transaction, immutable approved version and full projection checks.
 update market_private.remote_control set auto_paused=true where singleton;
 return market_private.publish_reviewed_draft(draft_id,expected_version,expected_epoch,'announcement_operator',reason_text);
end $publish$;
revoke all on function market_private.publish_announcement_operator(bigint,bigint,bigint,text,text,text,text) from public,anon,authenticated,service_role;$migration$;
  d:=market_private.stage_validated_snapshot(proposal,proposal,h,h,v,ep,'announcement_dev_preflight',r);
  if has_function_privilege('service_role','market_private.publish_announcement_operator(bigint,bigint,bigint,text,text,text,text)','EXECUTE') or has_function_privilege('anon','market_private.publish_announcement_operator(bigint,bigint,bigint,text,text,text,text)','EXECUTE') then raise exception 'unexpected operator RPC access'; end if;
  begin
   execute 'set local role service_role';
   perform market_private.publish_reviewed_draft(d,v,ep,'automatic','TEST ONLY');
   raise exception 'unexpected service role publication';
  exception when raise_exception then
   if sqlerrm<>'announcement approval requires trusted operator' then raise; end if;
  end;
  begin
   perform market_private.publish_announcement_operator(d,v,ep,base_hash,h,repeat('0',64),'TEST ONLY');
   raise exception 'unexpected mismatched hash publication';
  exception when raise_exception then
   if sqlerrm<>'unconfirmed announcement draft' then raise; end if;
  end;
  perform market_private.publish_announcement_operator(d,v,ep,base_hash,h,h,'TEST ONLY');
  select max(id) into new_epoch from market_private.publication_history;
  if new_epoch<=ep or (select version_id from public.market_snapshot where singleton)<>d or (select payload from public.market_snapshot where singleton) is distinct from proposal or (select auto_paused from market_private.remote_control where singleton) is distinct from true then raise exception 'publication not atomic'; end if;
  if (public.market_read_bundle()->'current') is distinct from proposal then raise exception 'published bundle mismatch'; end if;
  begin
   update market_private.snapshot_versions set payload=b where id=d;
   raise exception 'unexpected approved version mutation';
  exception when raise_exception then
   if sqlerrm<>'approved snapshot is immutable' then raise; end if;
  end;
  begin
   perform market_private.rollback_published_version(v,d,ep,'test-only','TEST ONLY');
   raise exception 'unexpected stale rollback';
  exception when raise_exception then
   if sqlerrm<>'stale publication base or epoch' then raise; end if;
  end;
  begin
   execute 'set local role service_role';
   perform market_private.rollback_published_version(v,d,new_epoch,'test-only','TEST ONLY');
   raise exception 'unexpected service role rollback';
  exception when raise_exception then
   if sqlerrm<>'announcement publication or rollback requires trusted operator' then raise; end if;
  end;
  perform market_private.rollback_published_version(v,d,new_epoch,'test-only','TEST ONLY');
  if (select version_id from public.market_snapshot where singleton)<>v or (select payload from public.market_snapshot where singleton) is distinct from b or (select max(id) from market_private.publication_history)<=new_epoch or (select auto_paused from market_private.remote_control where singleton) is distinct from true then raise exception 'rollback mismatch'; end if;
  raise exception using errcode='ZX002',message='intentional rollback of release rehearsal';
 exception when sqlstate 'ZX002' then null;
 end;
 if (select count(*) from market_private.snapshot_versions)<>before_count or exists(select 1 from market_private.markets where id=test_id) or exists(select 1 from market_private.import_batches where content_sha256=h) then raise exception 'fixture rollback incomplete'; end if;
 if (select payload from public.market_snapshot where singleton) is distinct from b or (select published_at from public.market_snapshot where singleton) is distinct from pub_time or (select max(id) from market_private.publication_history) is distinct from ep or (select auto_paused from market_private.remote_control where singleton) is distinct from paused then raise exception 'baseline not restored'; end if;
 if to_regprocedure('market_private.publish_announcement_operator(bigint,bigint,bigint,text,text,text,text)') is not null then raise exception 'release DDL persisted'; end if;
 select pg_get_constraintdef(oid) into c from pg_constraint where conrelid='market_private.snapshot_versions'::regclass and conname='snapshot_versions_schema_version_check';
 if position('review_state' in c)=0 then raise exception 'draft-only lock not restored'; end if;
end $rehearsal$;
select 'PASS: operator release, hash rejection, service-role denial, immutable history, stale rollback rejection, rollback and full transaction restoration' as result;

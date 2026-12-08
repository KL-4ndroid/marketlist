-- Run against disposable PostgreSQL after 001_initial_schema.sql.
-- fixture variable supplied by CI as one compact JSON argument.
\set ON_ERROR_STOP on
begin;
set local timezone='Asia/Taipei';
create temporary table fixture(payload jsonb not null);
insert into fixture values (:'fixture'::jsonb);
insert into market_private.import_batches(source_label,candidate_as_of,payload,content_sha256,state)
select 'regression fixture',(payload->>'asOfDate')::date,payload,repeat('a',64),'reviewed' from fixture returning id as batch_id \gset
insert into market_private.snapshot_versions(batch_id,as_of_date,payload,content_sha256)
select :batch_id,(payload->>'asOfDate')::date,payload,repeat('b',64) from fixture returning id as version_id \gset
insert into market_private.markets(id) select e->>'id' from fixture cross join lateral jsonb_array_elements(payload->'events') e;
insert into market_private.sessions(id,market_id)
select s->>'id',e->>'id' from fixture cross join lateral jsonb_array_elements(payload->'events') e cross join lateral jsonb_array_elements(e->'sessions') s;
insert into market_private.market_revisions(version_id,market_id,name,organizer_name,region,city,venue,address,starts_on,ends_on,categories,source_status,application_url,deadline_type,deadline_date,deadline_at,checked_on,eligible_categories,fee_visibility,deposit_twd,deposit_refundable,payload)
select :version_id,e->>'id',e->>'name',e->>'organizer',e#>>'{location,region}',e#>>'{location,city}',e#>>'{location,venue}',e#>>'{location,address}',
(e->>'startsOn')::date,(e->>'endsOn')::date,array(select jsonb_array_elements_text(e->'categories')),
e#>>'{application,status}',e#>>'{application,url}',e#>>'{application,deadlineType}',(e#>>'{application,deadlineDate}')::date,(e#>>'{application,deadlineAt}')::timestamptz,(e#>>'{application,checkedOn}')::date,
array(select jsonb_array_elements_text(e#>'{application,eligibleCategories}')),e#>>'{fees,visibility}',(e#>>'{fees,depositTwd}')::numeric,(e#>>'{fees,depositRefundable}')::boolean,e
from fixture cross join lateral jsonb_array_elements(payload->'events') e;
insert into market_private.session_revisions(version_id,market_id,session_id,session_date,start_time,end_time,end_day_offset,application_deadline_at,availability,group_id,payload)
select :version_id,e->>'id',s->>'id',(s->>'date')::date,(s->>'startTime')::time,(s->>'endTime')::time,(s->>'endDayOffset')::smallint,(s->>'applicationDeadlineAt')::timestamptz,s->>'availability',s->>'groupId',s
from fixture cross join lateral jsonb_array_elements(payload->'events') e cross join lateral jsonb_array_elements(e->'sessions') s;
insert into market_private.fee_options(version_id,market_id,ordinal,label,amount_twd,unit)
select :version_id,e->>'id',(o.n-1)::int,o.v->>'label',(o.v->>'amountTwd')::numeric,o.v->>'unit'
from fixture cross join lateral jsonb_array_elements(payload->'events') e cross join lateral jsonb_array_elements(e#>'{fees,options}') with ordinality o(v,n);
insert into market_private.source_revisions(version_id,market_id,ordinal,kind,url)
select :version_id,e->>'id',(o.n-1)::int,o.v->>'kind',o.v->>'url'
from fixture cross join lateral jsonb_array_elements(payload->'events') e cross join lateral jsonb_array_elements(e->'sources') with ordinality o(v,n);
do $$
declare v bigint; p jsonb;
begin
 select id,payload into strict v,p from market_private.snapshot_versions;
 if (select count(*) from market_private.market_revisions)<>35 or (select count(*) from market_private.session_revisions)<>98 then raise exception 'fixture projection mismatch'; end if;
 if not exists(select 1 from market_private.session_revisions where end_day_offset=1 and end_time='01:00') then raise exception 'midnight lost'; end if;
 if not exists(select 1 from market_private.fee_options where amount_twd=0) then raise exception 'zero fee lost'; end if;
 if not exists(select 1 from market_private.market_revisions where fee_visibility='login_required' and deposit_twd is null) then raise exception 'unknown fee lost'; end if;
 if not exists(select 1 from market_private.market_revisions where deadline_type='date' and deadline_date is not null and deadline_at is null) then raise exception 'date-only deadline lost'; end if;
 if exists(select 1 from market_private.source_revisions where original_published_at is not null or captured_at is not null) then raise exception 'unknown evidence timestamps fabricated'; end if;
 begin
  insert into public.market_snapshot(version_id,published_at,payload) values(v,now(),p);
  raise exception 'draft was published';
 exception when raise_exception then
  if sqlerrm<>'public snapshot must match an approved version' then raise; end if;
 end;
 update market_private.snapshot_versions set review_state='approved',approved_at=now(),approved_by='fixture-reviewer' where id=v;
 begin
  insert into public.market_snapshot(version_id,published_at,payload) values(v,now(),jsonb_set(p,'{events}','[]'));
  raise exception 'mismatched payload was published';
 exception when raise_exception then
  if sqlerrm<>'public snapshot must match an approved version' then raise; end if;
 end;
 insert into public.market_snapshot(version_id,published_at,payload) values(v,now(),p);
 insert into market_private.publication_history(version_id,action,actor,reason) values(v,'publish','fixture-reviewer','smoke test');
 begin
  update market_private.snapshot_versions set payload=jsonb_set(p,'{events}','[]') where id=v;
  raise exception 'approved snapshot changed';
 exception when raise_exception then
  if sqlerrm<>'approved snapshot is immutable' then raise; end if;
 end;
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='market_private' and c.relkind='r' and not c.relrowsecurity) then raise exception 'private RLS missing'; end if;
 if has_schema_privilege('anon','market_private','USAGE') or has_schema_privilege('authenticated','market_private','USAGE') or has_schema_privilege('service_role','market_private','USAGE') then raise exception 'private schema exposed'; end if;
 if has_table_privilege('anon','public.market_snapshot','INSERT') or has_table_privilege('authenticated','public.market_snapshot','UPDATE') or has_table_privilege('service_role','public.market_snapshot','UPDATE') then raise exception 'unexpected publication write access'; end if;
end $$;
set local role anon;
do $$
begin
 if (select jsonb_array_length(payload->'events') from public.market_snapshot)<>35 then raise exception 'public read failed'; end if;
 begin
  delete from public.market_snapshot;
  raise exception 'anon deleted public snapshot';
 exception when insufficient_privilege then null; end;
 begin
  perform count(*) from market_private.import_batches;
  raise exception 'anon accessed candidate payload';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 if (select count(*) from public.market_snapshot)<>1 then raise exception 'authenticated read failed'; end if;
end $$;
reset role;
rollback;
select 'schema smoke passed: 35 markets, 98 sessions, publication guard, RLS and private grants' as result;

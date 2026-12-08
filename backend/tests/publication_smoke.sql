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
do $test$
declare v bigint; p jsonb; result bigint;
begin
 select id,payload into strict v,p from market_private.snapshot_versions;
 begin
  perform market_private.publish_reviewed_draft(v,999999,null,'tester','stale base');
  raise exception 'stale publish succeeded';
 exception when raise_exception then if sqlerrm<>'stale publication base' then raise; end if; end;
 begin
  delete from market_private.fee_options where version_id=v;
  perform market_private.publish_reviewed_draft(v,null,null,'tester','missing projections');
  raise exception 'incomplete publish succeeded';
 exception when raise_exception then if sqlerrm<>'incomplete publication projections' then raise; end if; end;
 result:=market_private.publish_reviewed_draft(v,null,null,'tester','verified fixture');
 if result<>v or (select version_id from public.market_snapshot)<>v or (select count(*) from market_private.publication_history)<>1 then raise exception 'publication transaction failed'; end if;
 begin
  update market_private.market_revisions set name='tampered' where version_id=v;
  raise exception 'approved projection mutated';
 exception when raise_exception then if sqlerrm<>'approved projection is immutable' then raise; end if; end;
 if has_function_privilege('anon','market_private.publish_reviewed_draft(bigint,bigint,bigint,text,text)','EXECUTE') or has_function_privilege('authenticated','market_private.publish_reviewed_draft(bigint,bigint,bigint,text,text)','EXECUTE') or has_function_privilege('service_role','market_private.publish_reviewed_draft(bigint,bigint,bigint,text,text)','EXECUTE') then raise exception 'publication RPC exposed'; end if;
end $test$;
rollback;
select 'transactional publication smoke passed' as result;

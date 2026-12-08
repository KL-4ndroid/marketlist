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
select market_private.publish_reviewed_draft(:version_id,null,null,'tester','first version');
\set first_version :version_id
select id as first_epoch from market_private.publication_history order by id desc limit 1 \gset
insert into market_private.snapshot_versions(batch_id,parent_version_id,as_of_date,payload,content_sha256)
select :batch_id,:first_version,(payload->>'asOfDate')::date,jsonb_set(payload,'{coverage,notes}','"history fixture"'),repeat('c',64) from fixture returning id as version_id \gset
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
select market_private.publish_reviewed_draft(:version_id,:first_version,:first_epoch,'tester','second version');
do $test$
declare first_id bigint; second_id bigint; second_epoch bigint; first_epoch bigint; restored_epoch bigint;
begin
 select min(id),max(id) into first_id,second_id from market_private.snapshot_versions;
 select min(id),max(id) into first_epoch,second_epoch from market_private.publication_history;
 begin
  perform market_private.rollback_published_version(first_id,second_id,first_epoch,'tester','stale');
  raise exception 'stale rollback succeeded';
 exception when raise_exception then if sqlerrm<>'stale publication base or epoch' then raise; end if; end;
 perform market_private.rollback_published_version(first_id,second_id,second_epoch,'tester','restore');
 select max(id) into restored_epoch from market_private.publication_history;
 if (select version_id from public.market_snapshot)<>first_id or (select count(*) from market_private.snapshot_versions)<>2 or (select count(*) from market_private.publication_history)<>3 then raise exception 'rollback lost history'; end if;
 if (select payload from public.market_snapshot) is distinct from (select payload from market_private.snapshot_versions where id=first_id) then raise exception 'rollback payload mismatch'; end if;
 begin
  perform market_private.publish_reviewed_draft(second_id,first_id,first_epoch,'tester','stale epoch');
  raise exception 'old epoch accepted';
 exception when raise_exception then if sqlerrm<>'stale publication epoch' then raise; end if; end;
 if restored_epoch=first_epoch then raise exception 'epoch reused'; end if;
 if has_function_privilege('anon','market_private.rollback_published_version(bigint,bigint,bigint,text,text)','EXECUTE') or has_function_privilege('authenticated','market_private.rollback_published_version(bigint,bigint,bigint,text,text)','EXECUTE') or has_function_privilege('service_role','market_private.rollback_published_version(bigint,bigint,bigint,text,text)','EXECUTE') then raise exception 'rollback exposed'; end if;
end $test$;
rollback;
select 'history rollback smoke passed' as result;

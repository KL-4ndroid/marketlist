-- Development draft only. Explicit trusted-operator cleanup; never scheduled by this script.
begin;
alter table market_private.snapshot_versions add column purged_at timestamptz;
alter table market_private.import_batches add column purged_at timestamptz;
grant select(purged_at) on market_private.snapshot_versions to service_role;
grant select(purged_at) on market_private.import_batches to service_role;
create table market_private.published_market_ids (
 market_id text primary key references market_private.markets(id),
 first_epoch bigint not null references market_private.publication_history(id)
);
alter table market_private.published_market_ids enable row level security;
revoke all on market_private.published_market_ids from public,anon,authenticated,service_role;
grant select,insert on market_private.published_market_ids to service_role;
insert into market_private.published_market_ids(market_id,first_epoch)
 select e->>'id',min(h.id) from market_private.publication_history h join market_private.snapshot_versions v on v.id=h.version_id
 cross join lateral jsonb_array_elements(v.payload->'events') e where h.action='publish' group by e->>'id';
create function market_private.record_published_ids() returns trigger language plpgsql security invoker set search_path=pg_catalog as $ids$
begin
 if new.action='publish' then
  insert into market_private.published_market_ids(market_id,first_epoch)
   select e->>'id',new.id from market_private.snapshot_versions v cross join lateral jsonb_array_elements(v.payload->'events') e where v.id=new.version_id on conflict do nothing;
 end if;
 return new;
end $ids$;
revoke all on function market_private.record_published_ids() from public,anon,authenticated,service_role;
create trigger record_published_ids after insert on market_private.publication_history for each row execute function market_private.record_published_ids();
create or replace function market_private.guard_public_snapshot() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $guard$
begin
 if not exists (
  select 1 from market_private.snapshot_versions v
  where v.id=new.version_id and v.review_state='approved' and v.purged_at is null and v.payload=new.payload
 ) then raise exception 'public snapshot must match an approved version'; end if;
 return new;
end $guard$;

create or replace function market_private.guard_approved_version() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $guard$
begin
 if old.purged_at is not null then raise exception 'purged version is immutable'; end if;
 if old.review_state='approved' then
  if tg_op='UPDATE' and current_user=pg_get_userbyid((select relowner from pg_class where oid='market_private.snapshot_versions'::regclass))
   and new.purged_at is not null and (to_jsonb(new)-'payload'-'purged_at')=(to_jsonb(old)-'payload'-'purged_at')
   and new.payload=jsonb_build_object('schemaVersion',old.schema_version,'asOfDate',to_char(old.as_of_date,'YYYY-MM-DD'),'events','[]'::jsonb,'purged',true)
   then return new; end if;
  raise exception 'approved snapshot is immutable';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $guard$;

create or replace function market_private.guard_frozen_projection() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $freeze$
declare v bigint; approved boolean; purged boolean;
begin
 if tg_op='UPDATE' and new.version_id<>old.version_id then raise exception 'revision version cannot change'; end if;
 if tg_op='DELETE' then v:=old.version_id; else v:=new.version_id; end if;
 select review_state='approved',purged_at is not null into approved,purged from market_private.snapshot_versions where id=v for update;
 if purged and tg_op='DELETE' and current_user=pg_get_userbyid((select relowner from pg_class where oid='market_private.snapshot_versions'::regclass)) then return old; end if;
 if purged or approved then raise exception 'approved projection is immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $freeze$;

create or replace function public.market_read_bundle() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $bundle$
 select jsonb_build_object(
  'current',p.payload,'versionId',p.version_id::text,'epoch',h.id::text,
  'publishedAt',p.published_at,'action',h.action,
  'previous',case when h.action='publish' then v.payload else null end,
  'seenIds',coalesce((
    select jsonb_agg(market_id order by market_id) from market_private.published_market_ids where first_epoch<h.id
  ),'[]'::jsonb))
 from public.market_snapshot p
 join lateral (select id,version_id,previous_version_id,action,published_at
   from market_private.publication_history order by id desc limit 1) h on h.version_id=p.version_id
 left join market_private.snapshot_versions v on v.id=h.previous_version_id and v.review_state='approved' and v.purged_at is null
 where p.singleton;
$bundle$;

create or replace function public.market_admin_status() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $admin$
 select jsonb_build_object(
 'autoPaused',(select auto_paused from market_private.remote_control where singleton),
 'controlRevision',coalesce((select max(id)::text from market_private.control_audit),'0'),
 'counts',(select jsonb_build_object('pending',count(*) filter(where state='pending_review' and base_epoch=h.id),'stale',count(*) filter(where state='pending_review' and base_epoch<>h.id),'published',count(*) filter(where state='published'),'rejected',count(*) filter(where state='rejected'),'expired',count(*) filter(where state='expired')) from market_private.remote_receipts),
 'history',coalesce((select jsonb_agg(jsonb_build_object('epoch',x.id::text,'version',x.version_id::text,'previousVersion',x.previous_version_id::text,'action',x.action,'at',x.published_at,'actor',x.actor,'reason',x.reason) order by x.id desc) from (select id,version_id,previous_version_id,action,published_at,actor,reason from market_private.publication_history order by id desc limit 30) x),'[]'::jsonb),
 'versions',coalesce((select jsonb_agg(jsonb_build_object('id',x.id::text,'asOfDate',x.payload->>'asOfDate','eventCount',jsonb_array_length(x.payload->'events'),'current',x.id=p.version_id) order by x.id desc) from (select id,payload from market_private.snapshot_versions v where review_state='approved' and purged_at is null and exists(select 1 from market_private.publication_history ph where ph.version_id=v.id and ph.action='publish') order by id desc limit 30) x),'[]'::jsonb),
 'controlHistory',coalesce((select jsonb_agg(jsonb_build_object('at',x.changed_at,'paused',x.paused,'reason',x.reason) order by x.id desc) from (select * from market_private.control_audit order by id desc limit 10) x),'[]'::jsonb),
 'version',p.version_id::text,'epoch',h.id::text,'snapshot',p.payload,'publishedAt',p.published_at)
 from public.market_snapshot p
 join lateral (select id from market_private.publication_history order by id desc limit 1) h on true where p.singleton;
$admin$;

create or replace function public.market_admin_version(version_id bigint) returns jsonb
language sql stable security invoker set search_path=pg_catalog as $version$
 select v.payload from market_private.snapshot_versions v where v.id=version_id and v.review_state='approved' and v.purged_at is null
 and exists(select 1 from market_private.publication_history h where h.version_id=v.id and h.action='publish');
$version$;

create or replace function market_private.stage_validated_snapshot(candidate jsonb,proposal jsonb,candidate_hash text,proposal_hash text,expected_version bigint,expected_epoch bigint,source_name text,report jsonb)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $stage$
declare current_id bigint; epoch bigint; batch bigint; draft bigint;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select version_id into current_id from public.market_snapshot where singleton;
 select id into epoch from market_private.publication_history order by id desc limit 1;
 if current_id is distinct from expected_version or epoch is distinct from expected_epoch then raise exception 'stale staging base'; end if;
 if jsonb_typeof(candidate->'events') is distinct from 'array' or jsonb_typeof(proposal->'events') is distinct from 'array' or (jsonb_array_length(proposal->'events')=0 and (source_name<>'retention_compaction' or current_user='service_role')) then raise exception 'invalid staging payload'; end if;
 if exists(select 1 from market_private.snapshot_versions where content_sha256=proposal_hash) then raise exception 'proposal already exists; review existing version'; end if;
 insert into market_private.import_batches(source_label,candidate_as_of,payload,content_sha256,state,review_report)
 values(source_name,(candidate->>'asOfDate')::date,candidate,candidate_hash,'validated',report)
 on conflict(content_sha256) do nothing;
 select id into strict batch from market_private.import_batches where content_sha256=candidate_hash and (payload=candidate or purged_at is not null);
 insert into market_private.snapshot_versions(batch_id,parent_version_id,as_of_date,payload,content_sha256)
 values(batch,current_id,(proposal->>'asOfDate')::date,proposal,proposal_hash) returning id into draft;
 insert into market_private.markets(id) select e->>'id' from jsonb_array_elements(proposal->'events') e on conflict do nothing;
 insert into market_private.sessions(id,market_id)
 select s->>'id',e->>'id' from jsonb_array_elements(proposal->'events') e cross join lateral jsonb_array_elements(e->'sessions') s on conflict do nothing;
 insert into market_private.market_revisions(version_id,market_id,name,organizer_name,region,city,venue,address,starts_on,ends_on,categories,source_status,application_url,deadline_type,deadline_date,deadline_at,checked_on,eligible_categories,fee_visibility,deposit_twd,deposit_refundable,payload)
 select draft,e->>'id',e->>'name',e->>'organizer',e#>>'{location,region}',e#>>'{location,city}',e#>>'{location,venue}',e#>>'{location,address}',
 (e->>'startsOn')::date,(e->>'endsOn')::date,array(select jsonb_array_elements_text(e->'categories')),
 e#>>'{application,status}',e#>>'{application,url}',e#>>'{application,deadlineType}',(e#>>'{application,deadlineDate}')::date,(e#>>'{application,deadlineAt}')::timestamptz,(e#>>'{application,checkedOn}')::date,
 array(select jsonb_array_elements_text(e#>'{application,eligibleCategories}')),e#>>'{fees,visibility}',(e#>>'{fees,depositTwd}')::numeric,(e#>>'{fees,depositRefundable}')::boolean,e
 from jsonb_array_elements(proposal->'events') e;
 insert into market_private.session_revisions(version_id,market_id,session_id,session_date,start_time,end_time,end_day_offset,application_deadline_at,availability,group_id,payload)
 select draft,e->>'id',s->>'id',(s->>'date')::date,(s->>'startTime')::time,(s->>'endTime')::time,(s->>'endDayOffset')::smallint,(s->>'applicationDeadlineAt')::timestamptz,s->>'availability',s->>'groupId',s
 from jsonb_array_elements(proposal->'events') e cross join lateral jsonb_array_elements(e->'sessions') s;
 insert into market_private.fee_options(version_id,market_id,ordinal,label,amount_twd,unit)
 select draft,e->>'id',(o.n-1)::int,o.v->>'label',(o.v->>'amountTwd')::numeric,o.v->>'unit'
 from jsonb_array_elements(proposal->'events') e cross join lateral jsonb_array_elements(e#>'{fees,options}') with ordinality o(v,n);
 insert into market_private.source_revisions(version_id,market_id,ordinal,kind,url)
 select draft,e->>'id',(o.n-1)::int,o.v->>'kind',o.v->>'url'
 from jsonb_array_elements(proposal->'events') e cross join lateral jsonb_array_elements(e->'sources') with ordinality o(v,n);
 return draft;
end $stage$;


-- Preserve current and the immediate previous version (public update comparison
-- and recovery), any version used in the past seven days, and any unpurged receipt base.
create function market_private.history_cleanup_plan() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $plan$
 with last_op as (select version_id,previous_version_id from market_private.publication_history order by id desc limit 1),
 eligible as (
 select v.id,v.batch_id from market_private.snapshot_versions v
 where v.review_state='approved' and v.purged_at is null
 and exists(select 1 from market_private.publication_history h where h.version_id=v.id and h.action='publish')
 and not exists(select 1 from public.market_snapshot p where p.version_id=v.id)
 and not exists(select 1 from last_op l where l.version_id=v.id or l.previous_version_id=v.id)
 and not exists(select 1 from market_private.publication_history h where (h.version_id=v.id or h.previous_version_id=v.id) and h.published_at>=statement_timestamp()-interval '168 hours')
 and not exists(select 1 from market_private.remote_receipts r where r.purged_at is null and (r.base_version=v.id or r.published_version=v.id))
 ), batches as (
 select b.id from market_private.import_batches b where b.purged_at is null and b.received_at<statement_timestamp()-interval '168 hours'
 and not exists(select 1 from market_private.snapshot_versions v where v.batch_id=b.id and v.purged_at is null and not exists(select 1 from eligible e where e.id=v.id))
 )
 select jsonb_build_object('versionIds',coalesce((select jsonb_agg(id::text order by id) from eligible),'[]'::jsonb),
 'batchIds',coalesce((select jsonb_agg(id::text order by id) from batches),'[]'::jsonb),
 'epoch',(select max(id)::text from market_private.publication_history),'retentionDays',7);
$plan$;
create function market_private.purge_history(expected_plan jsonb,reason_text text) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $purge$
declare plan jsonb; ids bigint[]; batches bigint[]; ts timestamptz:=clock_timestamp();
begin
 if nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'reason required'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 plan:=market_private.history_cleanup_plan();
 if plan is distinct from expected_plan then raise exception 'cleanup plan changed'; end if;
 select coalesce(array_agg(x::bigint),'{}') into ids from jsonb_array_elements_text(plan->'versionIds') x;
 select coalesce(array_agg(x::bigint),'{}') into batches from jsonb_array_elements_text(plan->'batchIds') x;
 update market_private.snapshot_versions v set purged_at=ts,payload=jsonb_build_object('schemaVersion',v.schema_version,'asOfDate',to_char(v.as_of_date,'YYYY-MM-DD'),'events','[]'::jsonb,'purged',true) where v.id=any(ids);
 delete from market_private.market_changes where version_id=any(ids);
 delete from market_private.source_revisions where version_id=any(ids);
 delete from market_private.fee_options where version_id=any(ids);
 delete from market_private.session_revisions where version_id=any(ids);
 delete from market_private.market_revisions where version_id=any(ids);
 update market_private.import_batches set payload='{}'::jsonb,review_report=null,purged_at=ts where id=any(batches);
 insert into market_private.retention_audit(plan,reason,performed_at) values(plan,reason_text,ts);
 return plan||jsonb_build_object('applied',true,'purgedAt',ts);
end $purge$;
create table market_private.retention_audit(id bigint generated always as identity primary key,plan jsonb not null,reason text not null,performed_at timestamptz not null);
alter table market_private.retention_audit enable row level security;
revoke all on market_private.retention_audit from public,anon,authenticated,service_role;
revoke all on function market_private.history_cleanup_plan(),market_private.purge_history(jsonb,text) from public,anon,authenticated,service_role;
commit;

-- Explicit DEV migration only; do not include in the v1 installation bundle.
-- Existing v1 public snapshot constraint, RPC grants, retention, and history stay unchanged.
begin;
alter table market_private.snapshot_versions
 drop constraint snapshot_versions_schema_version_check,
 add constraint snapshot_versions_schema_version_check
 check (schema_version='1.0.0' or (schema_version='1.1.0' and review_state in ('draft','rejected')));
create or replace function market_private.stage_validated_snapshot(candidate jsonb,proposal jsonb,candidate_hash text,proposal_hash text,expected_version bigint,expected_epoch bigint,source_name text,report jsonb)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $stage$
declare current_id bigint; epoch bigint; batch bigint; draft bigint;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select version_id into current_id from public.market_snapshot where singleton;
 select id into epoch from market_private.publication_history order by id desc limit 1;
 if current_id is distinct from expected_version or epoch is distinct from expected_epoch then raise exception 'stale staging base'; end if;
 -- v1.1 staging is deliberately operator-only until the end-to-end release is approved.
 if candidate->>'schemaVersion' is distinct from proposal->>'schemaVersion' or coalesce(proposal->>'schemaVersion','') not in ('1.0.0','1.1.0') then raise exception 'staging schema mismatch'; end if;
 if proposal->>'schemaVersion'='1.1.0' and (current_user='service_role' or source_name is distinct from 'announcement_dev_preflight' or report->>'policy' is distinct from 'announcement-intake-dev-v1' or report->'publishable' is distinct from 'false'::jsonb or report->'writes' is distinct from 'false'::jsonb) then raise exception 'announcement staging requires operator preflight'; end if;
 if jsonb_typeof(candidate->'events') is distinct from 'array' or jsonb_typeof(proposal->'events') is distinct from 'array' or (jsonb_array_length(proposal->'events')=0 and (source_name<>'retention_compaction' or current_user='service_role')) then raise exception 'invalid staging payload'; end if;
 if exists(select 1 from market_private.snapshot_versions where content_sha256=proposal_hash) then raise exception 'proposal already exists; review existing version'; end if;
 insert into market_private.import_batches(source_label,candidate_as_of,payload,content_sha256,state,review_report)
 values(source_name,(candidate->>'asOfDate')::date,candidate,candidate_hash,'validated',report)
 on conflict(content_sha256) do nothing;
 select id into strict batch from market_private.import_batches where content_sha256=candidate_hash and (payload=candidate or purged_at is not null);
 insert into market_private.snapshot_versions(batch_id,parent_version_id,as_of_date,schema_version,payload,content_sha256)
 values(batch,current_id,(proposal->>'asOfDate')::date,proposal->>'schemaVersion',proposal,proposal_hash) returning id into draft;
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
commit;

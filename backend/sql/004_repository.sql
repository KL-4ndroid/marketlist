-- Development schema draft; no hosted migration performed.
begin;
-- The raw publication is no longer exposed to anonymous PostgREST callers:
-- it can contain elapsed sessions. All public reads go through the JS rolling view.
drop policy read_published_market_snapshot on public.market_snapshot;
revoke all on public.market_snapshot from public,anon,authenticated,service_role;
grant usage on schema market_private to service_role;
grant select(singleton,version_id,published_at,payload) on public.market_snapshot to service_role;
grant select(id,content_sha256,payload,review_state) on market_private.snapshot_versions to service_role;
grant select(id,version_id,previous_version_id,action,published_at) on market_private.publication_history to service_role;
-- Security invoker; service_role bypasses RLS, but has only the grants above.
-- No candidate data, actor, reason, or arbitrary history payload is returned.
create function public.market_read_bundle() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $bundle$
 select jsonb_build_object(
  'current',p.payload,'versionId',p.version_id::text,'epoch',h.id::text,
  'publishedAt',p.published_at,'action',h.action,
  'previous',case when h.action='publish' then v.payload else null end,
  'seenIds',coalesce((
    select jsonb_agg(distinct e->>'id')
    from market_private.publication_history old
    join market_private.snapshot_versions s on s.id=old.version_id
    cross join lateral jsonb_array_elements(s.payload->'events') e
    where old.id<h.id and old.action='publish'
  ),'[]'::jsonb))
 from public.market_snapshot p
 join lateral (select id,version_id,previous_version_id,action,published_at
   from market_private.publication_history order by id desc limit 1) h on h.version_id=p.version_id
 left join market_private.snapshot_versions v on v.id=h.previous_version_id and v.review_state='approved'
 where p.singleton;
$bundle$;
revoke all on function public.market_read_bundle() from public,anon,authenticated,service_role;
grant execute on function public.market_read_bundle() to service_role;

-- Trusted database operator only. Create a complete draft and all relational
-- projections from a validated proposal; no publication takes place here.
create function market_private.stage_validated_snapshot(candidate jsonb,proposal jsonb,candidate_hash text,proposal_hash text,expected_version bigint,expected_epoch bigint,source_name text,report jsonb)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $stage$
declare current_id bigint; epoch bigint; batch bigint; draft bigint;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select version_id into current_id from public.market_snapshot where singleton;
 select id into epoch from market_private.publication_history order by id desc limit 1;
 if current_id is distinct from expected_version or epoch is distinct from expected_epoch then raise exception 'stale staging base'; end if;
 if jsonb_typeof(candidate->'events') is distinct from 'array' or jsonb_typeof(proposal->'events') is distinct from 'array' or jsonb_array_length(proposal->'events')=0 then raise exception 'invalid staging payload'; end if;
 if exists(select 1 from market_private.snapshot_versions where content_sha256=proposal_hash) then raise exception 'proposal already exists; review existing version'; end if;
 insert into market_private.import_batches(source_label,candidate_as_of,payload,content_sha256,state,review_report)
 values(source_name,(candidate->>'asOfDate')::date,candidate,candidate_hash,'validated',report)
 on conflict(content_sha256) do nothing;
 select id into strict batch from market_private.import_batches where content_sha256=candidate_hash and payload=candidate;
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
revoke all on function market_private.stage_validated_snapshot(jsonb,jsonb,text,text,bigint,bigint,text,jsonb) from public,anon,authenticated,service_role;
commit;

-- Development draft only. Trusted database operator compaction, not a scheduled deletion.
begin;
create function market_private.session_is_active(e jsonb,s jsonb,at_time timestamptz)
returns boolean language plpgsql stable security invoker set search_path=pg_catalog as $active$
declare a jsonb:=e->'application'; today date:=(at_time at time zone 'Asia/Taipei')::date; ending timestamptz; deadline_value text; closed boolean;
begin
 if a->>'status'='cancelled' or s->>'availability'='cancelled' then return false; end if;
 if s->>'endTime' is null then ending:=((s->>'date')::date+1)::timestamp at time zone 'Asia/Taipei';
 else ending:=((s->>'date')::date+coalesce((s->>'endDayOffset')::int,0)+(s->>'endTime')::time) at time zone 'Asia/Taipei'; end if;
 if ending<=at_time then return false; end if;
 deadline_value:=coalesce(nullif(s->>'applicationDeadlineAt',''),case when a->>'deadlineType'<>'per_session' then coalesce(nullif(a->>'deadlineAt',''),nullif(a->>'deadlineDate','')) end);
 if deadline_value is null then return true; end if;
 closed:=a->>'status' in ('closed','full') or s->>'availability' in ('closed','full');
 if not coalesce(closed,false) and a->>'waitlistFrom' is not null and (a->>'waitlistFrom')::date<=today then return true; end if;
 -- A passed deadline precedes source waitlist/upcoming, matching sessionState.
 if length(deadline_value)=10 then return today<=deadline_value::date+7;
 else return at_time<=deadline_value::timestamptz+interval '168 hours'; end if;
end $active$;
create function market_private.active_event_projection(doc jsonb,at_time timestamptz)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $project$
 select coalesce(jsonb_agg((e.value-'sessions'-'startsOn'-'endsOn')||jsonb_build_object('sessions',x.sessions,'startsOn',x.first_date,'endsOn',x.last_date) order by e.ordinality),'[]'::jsonb)
 from jsonb_array_elements(doc->'events') with ordinality e(value,ordinality)
 cross join lateral (select jsonb_agg(s.value order by s.ordinality) sessions,min(s.value->>'date') first_date,max(s.value->>'date') last_date from jsonb_array_elements(e.value->'sessions') with ordinality s(value,ordinality) where market_private.session_is_active(e.value,s.value,at_time)) x
 where x.sessions is not null;
$project$;
revoke all on function market_private.session_is_active(jsonb,jsonb,timestamptz),market_private.active_event_projection(jsonb,timestamptz) from public,anon,authenticated,service_role;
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

create or replace function market_private.publish_reviewed_draft_internal(draft_id bigint,expected_version bigint,reviewer text,reason_text text)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $publish$
declare current_id bigint; d market_private.snapshot_versions%rowtype; current_date_value date; ts timestamptz:=clock_timestamp();
begin
 if nullif(btrim(reviewer),'') is null or nullif(btrim(reason_text),'') is null then raise exception 'reviewer and reason required'; end if;
 -- Table lock serializes even initial publication with no existing singleton.
 lock table public.market_snapshot in share row exclusive mode;
 select version_id into current_id from public.market_snapshot where singleton;
 if current_id is distinct from expected_version then raise exception 'stale publication base'; end if;
 select * into strict d from market_private.snapshot_versions where id=draft_id for update;
 if d.review_state<>'draft' or d.parent_version_id is distinct from current_id then raise exception 'draft state or parent mismatch'; end if;
 select as_of_date into current_date_value from market_private.snapshot_versions where id=current_id;
 if d.as_of_date<current_date_value or d.as_of_date>(ts at time zone 'Asia/Taipei')::date then raise exception 'invalid publication date'; end if;
 if jsonb_array_length(d.payload->'events')=0 and reviewer<>'retention_maintenance' then raise exception 'empty publication'; end if;
 if reviewer='retention_maintenance' then
  if current_id is null or current_user='service_role' or d.payload->'events' is distinct from market_private.active_event_projection((select payload from public.market_snapshot where singleton),ts) then raise exception 'invalid retention projection'; end if;
 else
  if exists(select 1 from public.market_snapshot p cross join lateral jsonb_array_elements(p.payload->'events') e where not exists(select 1 from jsonb_array_elements(d.payload->'events') n where n->>'id'=e->>'id')) then raise exception 'published event missing'; end if;
 end if;
 if (select count(*) from market_private.market_revisions where version_id=draft_id)<>jsonb_array_length(d.payload->'events')
 or exists(select 1 from jsonb_array_elements(d.payload->'events') e where not exists(select 1 from market_private.market_revisions m where m.version_id=draft_id and m.market_id=e->>'id' and m.payload=e))
 or (select count(*) from market_private.session_revisions where version_id=draft_id)<>(select count(*) from jsonb_array_elements(d.payload->'events') e cross join lateral jsonb_array_elements(e->'sessions') s)
 or exists(select 1 from jsonb_array_elements(d.payload->'events') e cross join lateral jsonb_array_elements(e->'sessions') s where not exists(select 1 from market_private.session_revisions r where r.version_id=draft_id and r.market_id=e->>'id' and r.session_id=s->>'id' and r.payload=s))
 or (select count(*) from market_private.fee_options where version_id=draft_id)<>(select count(*) from jsonb_array_elements(d.payload->'events') e cross join lateral jsonb_array_elements(e#>'{fees,options}') f)
 or (select count(*) from market_private.source_revisions where version_id=draft_id)<>(select count(*) from jsonb_array_elements(d.payload->'events') e cross join lateral jsonb_array_elements(e->'sources') s)
 then raise exception 'incomplete publication projections'; end if;
 update market_private.snapshot_versions set review_state='approved',approved_at=ts,approved_by=reviewer where id=draft_id;
 insert into public.market_snapshot(singleton,version_id,published_at,payload) values(true,draft_id,ts,d.payload)
 on conflict(singleton) do update set version_id=excluded.version_id,published_at=excluded.published_at,payload=excluded.payload;
 insert into market_private.publication_history(version_id,previous_version_id,action,actor,published_at,reason) values(draft_id,current_id,'publish',reviewer,ts,reason_text);
 return draft_id;
end $publish$;

-- The compacted proposal must exactly match the current active events and preserve
-- metadata outside coverage. Old immutable versions and stable IDs remain intact.
create function market_private.compact_active_snapshot(proposal jsonb,proposal_hash text,expected_version bigint,expected_epoch bigint,reason_text text)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $compact$
declare original jsonb; v bigint; epoch bigint; draft bigint;
begin
 if nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'reason required'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 select version_id,payload into v,original from public.market_snapshot where singleton;
 select max(id) into epoch from market_private.publication_history;
 if v is null or v is distinct from expected_version or epoch is distinct from expected_epoch then raise exception 'stale compaction base'; end if;
 if (proposal-'events'-'coverage') is distinct from (original-'events'-'coverage') or proposal->'events' is distinct from market_private.active_event_projection(original,clock_timestamp()) then raise exception 'compaction changed active content'; end if;
 if proposal->'events'=original->'events' then raise exception 'nothing to compact'; end if;
 if (proposal#>>'{coverage,eventCount}')::int is distinct from jsonb_array_length(proposal->'events') or (proposal#>>'{coverage,sessionDateCount}')::int is distinct from (select count(*)::int from jsonb_array_elements(proposal->'events') e cross join lateral jsonb_array_elements(e->'sessions') s) then raise exception 'invalid compaction coverage'; end if;
 draft:=market_private.stage_validated_snapshot(proposal,proposal,proposal_hash,proposal_hash,v,epoch,'retention_compaction','{}'::jsonb);
 return market_private.publish_reviewed_draft(draft,v,epoch,'retention_maintenance',reason_text);
end $compact$;
revoke all on function market_private.compact_active_snapshot(jsonb,text,bigint,bigint,text) from public,anon,authenticated,service_role;
commit;

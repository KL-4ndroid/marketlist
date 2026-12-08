-- Draft for isolated PostgreSQL only. Not a deployed Supabase migration.
begin;
-- Serialize modifications of revision rows against approval.
create function market_private.guard_frozen_projection() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $freeze$
declare v bigint; approved boolean;
begin
 if tg_op='UPDATE' and new.version_id<>old.version_id then raise exception 'revision version cannot change'; end if;
 if tg_op='DELETE' then v:=old.version_id; else v:=new.version_id; end if;
 select review_state='approved' into approved from market_private.snapshot_versions where id=v for update;
 if approved then raise exception 'approved projection is immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $freeze$;
revoke all on function market_private.guard_frozen_projection() from public,anon,authenticated,service_role;
do $freeze$
declare t text;
begin
 foreach t in array array['market_revisions','session_revisions','fee_options','source_revisions','market_changes'] loop
  execute format('create trigger freeze_approved_projection before insert or update or delete on market_private.%I for each row execute function market_private.guard_frozen_projection()',t);
 end loop;
end $freeze$;

-- Only a trusted DB operator may invoke this. Caller must create and validate a
-- complete draft (including projections) with the intake engine first.
create function market_private.publish_reviewed_draft(draft_id bigint,expected_version bigint,reviewer text,reason_text text)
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
 if jsonb_array_length(d.payload->'events')=0 then raise exception 'empty publication'; end if;
 if exists(select 1 from public.market_snapshot p cross join lateral jsonb_array_elements(p.payload->'events') e where not exists(select 1 from jsonb_array_elements(d.payload->'events') n where n->>'id'=e->>'id')) then raise exception 'published event missing'; end if;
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
revoke all on function market_private.publish_reviewed_draft(bigint,bigint,text,text) from public,anon,authenticated,service_role;
commit;

-- Isolated PostgreSQL draft; no Supabase project migration.
begin;
-- Keep the original projection checks private; all new callers must use the
-- epoch-aware entry point, including when a rollback restores an older version.
alter function market_private.publish_reviewed_draft(bigint,bigint,text,text) rename to publish_reviewed_draft_internal;
create function market_private.publish_reviewed_draft(draft_id bigint,expected_version bigint,expected_epoch bigint,reviewer text,reason_text text)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $publish$
declare epoch bigint;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select id into epoch from market_private.publication_history order by id desc limit 1;
 if epoch is distinct from expected_epoch then raise exception 'stale publication epoch'; end if;
 return market_private.publish_reviewed_draft_internal(draft_id,expected_version,reviewer,reason_text);
end $publish$;
revoke all on function market_private.publish_reviewed_draft(bigint,bigint,bigint,text,text) from public,anon,authenticated,service_role;
create function market_private.rollback_published_version(target_version bigint,expected_version bigint,expected_epoch bigint,reviewer text,reason_text text)
returns bigint language plpgsql security invoker set search_path=pg_catalog as $rollback$
declare current_id bigint; epoch bigint; target_payload jsonb; ts timestamptz:=clock_timestamp();
begin
 if nullif(btrim(reviewer),'') is null or nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'reviewer and reason required'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 select version_id into current_id from public.market_snapshot where singleton;
 select id into epoch from market_private.publication_history order by id desc limit 1;
 if current_id is null or current_id is distinct from expected_version or epoch is distinct from expected_epoch then raise exception 'stale publication base or epoch'; end if;
 if current_id=target_version then raise exception 'already current version'; end if;
 select payload into target_payload from market_private.snapshot_versions v
 where v.id=target_version and v.review_state='approved'
 and exists(select 1 from market_private.publication_history h where h.version_id=v.id and h.action='publish');
 if target_payload is null then raise exception 'target not previously published'; end if;
 update public.market_snapshot set version_id=target_version,payload=target_payload,published_at=ts where singleton;
 insert into market_private.publication_history(version_id,previous_version_id,action,actor,published_at,reason)
 values(target_version,current_id,'rollback',reviewer,ts,reason_text);
 return target_version;
end $rollback$;
revoke all on function market_private.rollback_published_version(bigint,bigint,bigint,text,text) from public,anon,authenticated,service_role;
commit;

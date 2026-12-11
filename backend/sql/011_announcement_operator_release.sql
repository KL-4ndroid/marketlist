-- Candidate DEV release gate; NOT applied by the normal v1 schema bundle.
-- Requires explicit release approval after full integration; retain 010 until then.
begin;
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
revoke all on function market_private.publish_announcement_operator(bigint,bigint,bigint,text,text,text,text) from public,anon,authenticated,service_role;
commit;

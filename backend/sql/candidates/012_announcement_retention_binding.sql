-- DEV contract candidate. Apply only in an isolated rehearsal until explicitly approved.
-- Requires 010 and the separately approved operator release gate (011) to publish.
begin;

create table market_private.announcement_retention_bindings (
 version_id bigint not null,
 publication_epoch bigint not null,
 content_sha256 text not null check (content_sha256 ~ '^[a-f0-9]{64}$'),
 original_version_id bigint not null,
 original_epoch bigint not null,
 original_sha256 text not null check (original_sha256 ~ '^[a-f0-9]{64}$'),
 event_hashes jsonb not null check (jsonb_typeof(event_hashes)='object'),
 reason text not null check (length(btrim(reason)) between 1 and 500),
 primary key (version_id, publication_epoch)
);
alter table market_private.announcement_retention_bindings enable row level security;
revoke all on table market_private.announcement_retention_bindings from public,anon,authenticated,service_role;

-- The trusted operator has already compared the canonical digest and event hashes
-- with the immutable approved baseline. The database locks and rechecks that tuple.
create function market_private.bind_announcement_retention(
 base_version bigint, base_epoch bigint, base_hash text, hashes jsonb, reason_text text
) returns void language plpgsql security invoker set search_path=pg_catalog as $bind$
declare current_doc jsonb; expected_ids jsonb;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select p.payload into current_doc
 from public.market_snapshot p join market_private.snapshot_versions v on v.id=p.version_id
 join market_private.publication_history h on h.id=base_epoch and h.version_id=v.id
 where p.singleton and v.id=base_version and v.content_sha256=base_hash
  and v.review_state='approved' and h.action='publish'
  and h.id=(select max(id) from market_private.publication_history);
 if current_doc->>'schemaVersion' is distinct from '1.0.0' then raise exception 'initial retained baseline mismatch'; end if;
 if jsonb_typeof(hashes) is distinct from 'object' then raise exception 'invalid retained event hashes'; end if;
 select coalesce(jsonb_agg(e->>'id' order by e->>'id' collate "C"),'[]'::jsonb) into expected_ids
 from jsonb_array_elements(current_doc->'events') e where e#>>'{application,checkedOn}' is null;
 if expected_ids='[]'::jsonb or expected_ids is distinct from (
  select coalesce(jsonb_agg(key order by key collate "C"),'[]'::jsonb) from jsonb_each(hashes)
 ) or exists (
  select 1 from jsonb_each(hashes) h where jsonb_typeof(h.value)<>'string' or (h.value#>>'{}') !~ '^[a-f0-9]{64}$'
 ) then raise exception 'retained event set mismatch'; end if;
 insert into market_private.announcement_retention_bindings
 values(base_version,base_epoch,base_hash,base_version,base_epoch,base_hash,hashes,reason_text);
end $bind$;

-- An operator-approved stage still goes through 011 and all projection guards.
-- Copy policy provenance in the same transaction as advancing the public pointer.
create function market_private.publish_retained_announcement(
 draft_id bigint, base_version bigint, base_epoch bigint, base_hash text,
 candidate_hash text, proposal_hash text, reason_text text
) returns bigint language plpgsql security invoker set search_path=pg_catalog as $publish$
declare bound market_private.announcement_retention_bindings%rowtype; base_doc jsonb; proposed jsonb; candidate_doc jsonb; marked jsonb; result bigint;
begin
 lock table public.market_snapshot in share row exclusive mode;
 if (select version_id from public.market_snapshot where singleton) is distinct from base_version or
    (select max(id) from market_private.publication_history) is distinct from base_epoch then
  raise exception 'stale retention binding';
 end if;
 select * into strict bound from market_private.announcement_retention_bindings a
 where a.version_id=base_version and a.publication_epoch=base_epoch and a.content_sha256=base_hash;
 select payload into strict base_doc from public.market_snapshot where singleton;
 select d.payload,b.payload,b.review_report->'retention' into strict proposed,candidate_doc,marked
 from market_private.snapshot_versions d join market_private.import_batches b on b.id=d.batch_id where d.id=draft_id
 for update of d,b;
 if marked is distinct from jsonb_build_object(
  'versionId',bound.original_version_id::text,'epoch',bound.original_epoch::text,
  'baseHash',bound.original_sha256,'retained',bound.event_hashes
 ) then raise exception 'retention provenance mismatch'; end if;
 if exists (
  select 1 from jsonb_array_elements(candidate_doc->'events') e
  where bound.event_hashes ? (e->>'id') or (e#>>'{application,status}' is distinct from 'announced' and e#>>'{application,checkedOn}' is null)
 ) then raise exception 'candidate cannot use retention exception'; end if;
 if exists (
  select 1 from jsonb_object_keys(bound.event_hashes) id
  left join lateral (select e from jsonb_array_elements(base_doc->'events') e where e->>'id'=id) b on true
  left join lateral (select e from jsonb_array_elements(proposed->'events') e where e->>'id'=id) p on true
  where b.e is null or p.e is distinct from b.e
 ) or exists (
  select 1 from jsonb_array_elements(proposed->'events') e
  where e#>>'{application,status}' is distinct from 'announced'
    and e#>>'{application,checkedOn}' is null and not (bound.event_hashes ? (e->>'id'))
 ) then raise exception 'retained event changed or missing'; end if;
 result:=market_private.publish_announcement_operator(draft_id,base_version,base_epoch,base_hash,candidate_hash,proposal_hash,reason_text);
 insert into market_private.announcement_retention_bindings
 select result,max(id),proposal_hash,bound.original_version_id,bound.original_epoch,bound.original_sha256,bound.event_hashes,reason_text
 from market_private.publication_history;
 return result;
end $publish$;

revoke all on function market_private.bind_announcement_retention(bigint,bigint,text,jsonb,text),
 market_private.publish_retained_announcement(bigint,bigint,bigint,text,text,text,text) from public,anon,authenticated,service_role;
commit;

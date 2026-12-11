-- DEV candidate: first-publication provenance, independent of snapshot payload/hash.
-- Apply only after existing 008/009 migrations, or 010/011/012 on v1.1 DEV.
begin;
lock table public.market_snapshot in share row exclusive mode;
lock table market_private.publication_history in share row exclusive mode;
create table market_private.published_session_ids (
 session_id text primary key references market_private.sessions(id),
 first_epoch bigint references market_private.publication_history(id)
);
alter table market_private.published_session_ids enable row level security;
revoke all on market_private.published_session_ids from public,anon,authenticated,service_role;
grant select,insert on market_private.published_session_ids to service_role;
-- Complete publication history permits exact backfill, excluding unpublished drafts.
-- If historical payloads have been purged, earlier appearance is unknowable:
-- reserve all existing IDs with NULL instead of fabricating first publication times.
do $seed$
begin
 if exists(select 1 from market_private.publication_history h
    join market_private.snapshot_versions v on v.id=h.version_id
    where h.action='publish' and v.purged_at is not null) then
  insert into market_private.published_session_ids(session_id,first_epoch)
   select id,null from market_private.sessions;
 else
  insert into market_private.published_session_ids(session_id,first_epoch)
   select s->>'id',min(h.id)
   from market_private.publication_history h
   join market_private.snapshot_versions v on v.id=h.version_id
   cross join lateral jsonb_array_elements(v.payload->'events') e
   cross join lateral jsonb_array_elements(e->'sessions') s
   where h.action='publish' group by s->>'id';
 end if;
end $seed$;
create function market_private.record_published_session_ids() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $ids$
begin
 if new.action='publish' then
  insert into market_private.published_session_ids(session_id,first_epoch)
   select s->>'id',new.id from market_private.snapshot_versions v
   cross join lateral jsonb_array_elements(v.payload->'events') e
   cross join lateral jsonb_array_elements(e->'sessions') s
   where v.id=new.version_id on conflict do nothing;
 end if;
 return new;
end $ids$;
revoke all on function market_private.record_published_session_ids() from public,anon,authenticated,service_role;
create trigger record_published_session_ids after insert on market_private.publication_history
 for each row execute function market_private.record_published_session_ids();

create or replace function public.market_read_bundle() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $bundle$
 select jsonb_build_object(
  'current',p.payload,'versionId',p.version_id::text,'epoch',h.id::text,
  'publishedAt',p.published_at,'action',h.action,
  'previous',case when h.action='publish' then v.payload else null end,
  'firstCollected',jsonb_build_object(
   'events',coalesce((
     select jsonb_object_agg(i.market_id,f.published_at)
     from market_private.published_market_ids i
     join market_private.publication_history f on f.id=i.first_epoch and f.action='publish'
     where f.published_at>statement_timestamp()-interval '72 hours'
       and f.published_at<=statement_timestamp()
       and exists(select 1 from jsonb_array_elements(p.payload->'events') e where e->>'id'=i.market_id)
   ),'{}'::jsonb),
   'sessions',coalesce((
     select jsonb_object_agg(i.session_id,f.published_at)
     from market_private.published_session_ids i
     join market_private.publication_history f on f.id=i.first_epoch and f.action='publish'
     where f.published_at>statement_timestamp()-interval '72 hours'
       and f.published_at<=statement_timestamp()
       and exists(select 1 from jsonb_array_elements(p.payload->'events') e
          cross join lateral jsonb_array_elements(e->'sessions') s where s->>'id'=i.session_id)
   ),'{}'::jsonb)),
  'seenIds',coalesce((
    select jsonb_agg(market_id order by market_id) from market_private.published_market_ids where first_epoch<h.id
  ),'[]'::jsonb))
 from public.market_snapshot p
 join lateral (select id,version_id,previous_version_id,action,published_at
   from market_private.publication_history order by id desc limit 1) h on h.version_id=p.version_id
 left join market_private.snapshot_versions v on v.id=h.previous_version_id and v.review_state='approved' and v.purged_at is null
 where p.singleton;
$bundle$;
commit;

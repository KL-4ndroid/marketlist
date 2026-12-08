-- Backend v0.1 schema draft. Apply only to a fresh development database.
-- No hosted project or credentials required for repository development.
begin;
create schema market_private;
revoke all on schema market_private from public, anon, authenticated, service_role;

-- Raw collection, including malformed candidates; preserve received JSON, do not publish automatically.
create table market_private.import_batches (
 id bigint generated always as identity primary key,
 received_at timestamptz not null default now(),
 source_label text not null check (length(btrim(source_label)) > 0),
 candidate_as_of date,
 payload jsonb not null,
 content_sha256 text not null unique check (content_sha256 ~ '^[a-f0-9]{64}$'),
 state text not null default 'received' check (state in ('received','validated','rejected','reviewed')),
 review_report jsonb,
 reviewed_at timestamptz,
 reviewed_by text,
 check ((reviewed_at is null) = (reviewed_by is null))
);
-- Persistent identifiers; never recycle or regenerate IDs based on a renamed market.
create table market_private.organizers (
 id bigint generated always as identity primary key,
 display_name text not null check (length(btrim(display_name)) > 0),
 created_at timestamptz not null default now()
);
create table market_private.markets (
 id text primary key check (id ~ '^[A-Za-z0-9_-]+$'),
 first_recorded_at timestamptz not null default now()
);
create table market_private.sessions (
 id text primary key check (length(btrim(id)) > 0),
 market_id text not null references market_private.markets(id) on delete restrict,
 unique (market_id,id)
);
-- Full immutable-by-convention revision payload. Import engine will validate projections
-- and freeze reviewed versions in phase 0.2; no browser writes.
create table market_private.snapshot_versions (
 id bigint generated always as identity primary key,
 batch_id bigint not null references market_private.import_batches(id) on delete restrict,
 parent_version_id bigint references market_private.snapshot_versions(id) on delete restrict,
 as_of_date date not null,
 schema_version text not null default '1.0.0' check (schema_version = '1.0.0'),
 created_at timestamptz not null default now(),
 payload jsonb not null check (jsonb_typeof(payload) = 'object'),
 content_sha256 text not null unique check (content_sha256 ~ '^[a-f0-9]{64}$'),
 review_state text not null default 'draft' check (review_state in ('draft','approved','rejected')),
 approved_at timestamptz,
 approved_by text,
 check ((review_state = 'approved') = (approved_at is not null and approved_by is not null)),
 check ((approved_at is null) = (approved_by is null)),
 check ((payload->>'schemaVersion' = schema_version) is true),
 check ((payload->>'asOfDate' = to_char(as_of_date,'YYYY-MM-DD')) is true),
 check ((jsonb_typeof(payload->'events') = 'array') is true),
 check (parent_version_id is null or parent_version_id <> id)
);
-- Versioned relational projections of the exact frontend event shape. No automatic identity matching.
create table market_private.market_revisions (
 version_id bigint not null references market_private.snapshot_versions(id) on delete restrict,
 market_id text not null references market_private.markets(id) on delete restrict,
 organizer_id bigint references market_private.organizers(id) on delete restrict,
 name text not null check (length(btrim(name)) > 0),
 organizer_name text not null,
 region text not null,
 city text not null,
 venue text,
 address text,
 starts_on date not null,
 ends_on date not null check (ends_on >= starts_on),
 categories text[] not null default '{}',
 source_status text not null,
 application_url text,
 deadline_type text not null check (deadline_type in ('date_time','date','per_session','until_full','unpublished')),
 deadline_date date,
 deadline_at timestamptz,
 checked_on date,
 eligible_categories text[] not null default '{}',
 fee_visibility text not null check (fee_visibility in ('published','login_required','unpublished')),
 deposit_twd numeric(12,2) check (deposit_twd >= 0),
 deposit_refundable boolean,
 payload jsonb not null check (jsonb_typeof(payload) = 'object'),
 primary key(version_id,market_id),
 check ((payload->>'id' = market_id) is true),
 check (deadline_type <> 'date_time' or deadline_at is not null),
 check (deadline_type <> 'date' or (deadline_date is not null and deadline_at is null))
);
create table market_private.session_revisions (
 version_id bigint not null,
 market_id text not null,
 session_id text not null,
 session_date date not null,
 start_time time without time zone,
 end_time time without time zone,
 end_day_offset smallint not null default 0 check (end_day_offset in (0,1)),
 application_deadline_at timestamptz,
 availability text not null,
 group_id text,
 payload jsonb not null check (jsonb_typeof(payload) = 'object'),
 primary key(version_id,session_id),
 foreign key(version_id,market_id) references market_private.market_revisions(version_id,market_id) on delete restrict,
 foreign key(market_id,session_id) references market_private.sessions(market_id,id) on delete restrict,
 check ((payload->>'id' = session_id) is true),
 check (end_day_offset = 0 or end_time is not null),
 check (start_time is null or end_time is null or end_day_offset = 1 or end_time >= start_time)
);
create table market_private.fee_options (
 version_id bigint not null,
 market_id text not null,
 ordinal integer not null check (ordinal >= 0),
 label text not null,
 amount_twd numeric(12,2) check (amount_twd >= 0),
 unit text not null check (length(btrim(unit)) > 0),
 primary key(version_id,market_id,ordinal),
 foreign key(version_id,market_id) references market_private.market_revisions(version_id,market_id) on delete restrict
);
create table market_private.source_revisions (
 version_id bigint not null,
 market_id text not null,
 ordinal integer not null check (ordinal >= 0),
 kind text not null,
 url text not null check (url ~ '^https?://[^[:space:]]+$'),
 original_published_at timestamptz,
 captured_at timestamptz,
 primary key(version_id,market_id,ordinal),
 foreign key(version_id,market_id) references market_private.market_revisions(version_id,market_id) on delete restrict
);
create table market_private.market_changes (
 id bigint generated always as identity primary key,
 version_id bigint not null references market_private.snapshot_versions(id) on delete restrict,
 market_id text not null references market_private.markets(id) on delete restrict,
 kind text not null check (kind in ('added','changed','rechecked','missing_candidate','cancelled','reopened','corrected')),
 field_paths text[] not null default '{}',
 before_payload jsonb,
 after_payload jsonb,
 recorded_at timestamptz not null default now(),
 evidence_note text,
 unique(version_id,market_id,kind)
);
-- Publication audit log and single atomic public snapshot. Empty until reviewed import.
-- Phase 0.2 must write both within one transaction, with a matching approved version;
-- this schema alone does not implement the publication engine.
create table market_private.publication_history (
 id bigint generated always as identity primary key,
 version_id bigint not null references market_private.snapshot_versions(id) on delete restrict,
 previous_version_id bigint references market_private.snapshot_versions(id) on delete restrict,
 action text not null check (action in ('publish','rollback')),
 actor text not null check (length(btrim(actor)) > 0),
 published_at timestamptz not null default now(),
 reason text not null
);
create table public.market_snapshot (
 singleton boolean primary key default true check (singleton),
 version_id bigint not null references market_private.snapshot_versions(id) on delete restrict,
 published_at timestamptz not null,
 payload jsonb not null check (jsonb_typeof(payload) = 'object'),
 check ((payload->>'schemaVersion' = '1.0.0') is true),
 check ((jsonb_typeof(payload->'events') = 'array') is true)
);
-- The public row cannot point at a draft or contain a different payload.
-- Publication orchestration, locking, audit and full projection validation remain next phase.
create function market_private.guard_public_snapshot() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $guard$
begin
 if not exists (
  select 1 from market_private.snapshot_versions v
  where v.id=new.version_id and v.review_state='approved' and v.payload=new.payload
 ) then raise exception 'public snapshot must match an approved version'; end if;
 return new;
end $guard$;
revoke all on function market_private.guard_public_snapshot() from public, anon, authenticated, service_role;
create trigger public_snapshot_guard before insert or update on public.market_snapshot
 for each row execute function market_private.guard_public_snapshot();

create function market_private.guard_approved_version() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $guard$
begin
 if old.review_state='approved' then raise exception 'approved snapshot is immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $guard$;
revoke all on function market_private.guard_approved_version() from public, anon, authenticated, service_role;
create trigger approved_version_guard before update or delete on market_private.snapshot_versions
 for each row execute function market_private.guard_approved_version();

create index market_revision_region_dates on market_private.market_revisions(version_id,region,starts_on);
create index market_revision_city on market_private.market_revisions(version_id,city);
create index market_revision_deadline on market_private.market_revisions(version_id,deadline_date,deadline_at);
create index market_revision_category on market_private.market_revisions using gin(categories);
create index market_revision_eligible on market_private.market_revisions using gin(eligible_categories);
create index session_revision_date on market_private.session_revisions(version_id,session_date);
create index session_revision_market on market_private.session_revisions(version_id,market_id);
create index fee_option_daily on market_private.fee_options(version_id,amount_twd) where unit='per_day';
create index market_change_history on market_private.market_changes(market_id,version_id);
-- Deny all private access, even if default project grants differ.
revoke all on all tables in schema market_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema market_private from public, anon, authenticated, service_role;
do $$
declare t record;
begin
 for t in select tablename from pg_tables where schemaname='market_private' loop
  execute format('alter table market_private.%I enable row level security', t.tablename);
 end loop;
end $$;
alter table public.market_snapshot enable row level security;
revoke all on public.market_snapshot from public, anon, authenticated, service_role;
grant select on public.market_snapshot to anon, authenticated;
create policy read_published_market_snapshot on public.market_snapshot for select to anon, authenticated using (true);
commit;

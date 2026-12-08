-- Development draft; apply only after 001–004 in a disposable database.
begin;
create table market_private.remote_receipts (
 id text primary key check(id ~ '^[a-f0-9]{64}$'),
 candidate_hash text not null check(candidate_hash ~ '^[a-f0-9]{64}$'),
 proposal_hash text not null check(proposal_hash ~ '^[a-f0-9]{64}$'),
 base_version bigint not null references market_private.snapshot_versions(id),
 base_epoch bigint not null references market_private.publication_history(id),
 mode text not null check(mode in ('manual','automatic')),
 received_at timestamptz not null default clock_timestamp(),
 candidate jsonb, proposal jsonb, report jsonb,
 summary jsonb not null,
 state text not null default 'pending_review' check(state in ('pending_review','published','rejected','expired')),
 decided_at timestamptz, reason text, actor text,
 published_version bigint references market_private.snapshot_versions(id),
 purged_at timestamptz,
 check((purged_at is null and candidate is not null and proposal is not null and report is not null) or (purged_at is not null and candidate is null and proposal is null and report is null))
);
create index remote_receipts_received on market_private.remote_receipts(received_at desc);
create table market_private.remote_control(singleton boolean primary key default true check(singleton),auto_paused boolean not null default false);
insert into market_private.remote_control(singleton) values(true);
alter table market_private.remote_receipts enable row level security;
alter table market_private.remote_control enable row level security;
revoke all on market_private.remote_receipts,market_private.remote_control from public,anon,authenticated,service_role;
-- Server secret is privileged. Private schema MUST NOT be exposed by PostgREST.
-- Invoker RPCs deliberately use explicit grants, no definer privilege escalation.
grant select,insert,update on market_private.remote_receipts to service_role;
grant select,update on market_private.remote_control to service_role;
grant select,insert on market_private.import_batches,market_private.markets,market_private.sessions,market_private.market_revisions,market_private.session_revisions,market_private.fee_options,market_private.source_revisions to service_role;
grant select,insert on market_private.snapshot_versions,market_private.publication_history to service_role;
grant update(review_state,approved_at,approved_by) on market_private.snapshot_versions to service_role;
grant insert,update on public.market_snapshot to service_role;
grant usage,select on sequence market_private.import_batches_id_seq,market_private.snapshot_versions_id_seq,market_private.publication_history_id_seq to service_role;
grant execute on function market_private.stage_validated_snapshot(jsonb,jsonb,text,text,bigint,bigint,text,jsonb),market_private.publish_reviewed_draft(bigint,bigint,bigint,text,text),market_private.publish_reviewed_draft_internal(bigint,bigint,text,text) to service_role;

create function market_private.pause_remote_on_rollback() returns trigger language plpgsql security invoker set search_path=pg_catalog as $pause$
begin
 if new.action='rollback' then update market_private.remote_control set auto_paused=true where singleton; end if;
 return new;
end $pause$;
revoke all on function market_private.pause_remote_on_rollback() from public,anon,authenticated,service_role;
create trigger pause_remote_after_rollback after insert on market_private.publication_history for each row execute function market_private.pause_remote_on_rollback();

create function public.market_receive(rid text,chash text,phash text,bver bigint,bepoch bigint,mode_name text,candidate_doc jsonb,proposal_doc jsonb,review_doc jsonb,summary_doc jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $receive$
declare v bigint; epoch bigint; r market_private.remote_receipts%rowtype; inserted boolean;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select version_id into v from public.market_snapshot where singleton;
 select id into epoch from market_private.publication_history order by id desc limit 1;
 if v is null or v is distinct from bver or epoch is distinct from bepoch then return jsonb_build_object('error','stale_base'); end if;
 insert into market_private.remote_receipts(id,candidate_hash,proposal_hash,base_version,base_epoch,mode,candidate,proposal,report,summary)
 values(rid,chash,phash,bver,bepoch,mode_name,candidate_doc,proposal_doc,review_doc,summary_doc)
 on conflict(id) do nothing;
 inserted:=found;
 select * into strict r from market_private.remote_receipts where id=rid;
 if r.candidate_hash<>chash or r.proposal_hash<>phash or r.base_epoch<>bepoch then raise exception 'receipt identity mismatch'; end if;
 return jsonb_build_object('id',r.id,'state',r.state,'mode',r.mode,'receivedAt',r.received_at,'summary',r.summary,'duplicate',not inserted);
end $receive$;

create function public.market_receipt(rid text,include_payload boolean default false)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $receipt$
 select jsonb_build_object('id',r.id,'state',case when r.state='pending_review' and (r.base_epoch is distinct from (select max(id) from market_private.publication_history)) then 'stale' else r.state end,
 'mode',r.mode,'receivedAt',r.received_at,'summary',r.summary,'baseVersion',r.base_version::text,'baseEpoch',r.base_epoch::text,
 'candidateHash',r.candidate_hash,'proposalHash',r.proposal_hash,'decidedAt',r.decided_at,'reason',r.reason,'actor',r.actor,'purgedAt',r.purged_at)
 || case when include_payload then jsonb_build_object('candidate',r.candidate,'proposal',r.proposal,'report',r.report) else '{}'::jsonb end
 from market_private.remote_receipts r where r.id=rid;
$receipt$;

create function public.market_receipt_list() returns jsonb language sql stable security invoker set search_path=pg_catalog as $list$
 select coalesce(jsonb_agg(public.market_receipt(r.id,false) order by r.received_at desc),'[]'::jsonb)
 from (select id,received_at from market_private.remote_receipts order by received_at desc limit 30) r;
$list$;

create function public.market_decide(rid text,decision text,actor_name text,reason_text text,verified_hash text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $decision$
declare r market_private.remote_receipts%rowtype; v bigint; epoch bigint; draft bigint;
begin
 if decision is null or actor_name is null or decision not in ('publish','reject') or actor_name not in ('administrator','automatic') or nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'invalid decision'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 select * into r from market_private.remote_receipts where id=rid for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if r.state=(case when decision='publish' then 'published' else 'rejected' end) then return public.market_receipt(rid,false); end if;
 if r.state<>'pending_review' or r.purged_at is not null then return jsonb_build_object('error','decision_conflict'); end if;
 if decision='publish' then
  select version_id into v from public.market_snapshot where singleton;
  select max(id) into epoch from market_private.publication_history;
  if r.base_version is distinct from v or r.base_epoch is distinct from epoch then return jsonb_build_object('error','stale_base'); end if;
  if r.proposal_hash is distinct from verified_hash or jsonb_array_length(r.report->'held') is distinct from 0 or coalesce(jsonb_array_length(r.report->'applied'),0)=0 then return jsonb_build_object('error','unresolved_candidate'); end if;
  if actor_name='automatic' and (r.mode<>'automatic' or (select auto_paused from market_private.remote_control where singleton)) then return jsonb_build_object('error','auto_paused'); end if;
  draft:=market_private.stage_validated_snapshot(r.candidate,r.proposal,r.candidate_hash,r.proposal_hash,v,epoch,r.mode,r.report);
  perform market_private.publish_reviewed_draft(draft,v,epoch,actor_name,reason_text);
 end if;
 update market_private.remote_receipts set state=case when decision='publish' then 'published' else 'rejected' end,decided_at=clock_timestamp(),actor=actor_name,reason=reason_text,published_version=draft where id=rid;
 return public.market_receipt(rid,false);
end $decision$;

-- Only remote receipt copies are removed, NOT approved historical versions.
-- No automatic schedule installed, and the default operation is a preview.
create function public.market_cleanup_receipts(apply_changes boolean default false)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $cleanup$
declare cutoff timestamptz:=clock_timestamp()-interval '7 days'; n bigint;
begin
 lock table public.market_snapshot in share row exclusive mode;
 select count(*) into n from market_private.remote_receipts where purged_at is null and coalesce(decided_at,received_at)<cutoff;
 if apply_changes then
  update market_private.remote_receipts set candidate=null,proposal=null,report=null,purged_at=clock_timestamp(),state=case when state='pending_review' then 'expired' else state end
  where purged_at is null and coalesce(decided_at,received_at)<cutoff;
  get diagnostics n=row_count;
 end if;
 return jsonb_build_object('eligible',n,'applied',apply_changes,'retentionDays',7,'publishedHistoryDeleted',false);
end $cleanup$;
revoke all on function public.market_receive(text,text,text,bigint,bigint,text,jsonb,jsonb,jsonb,jsonb),public.market_receipt(text,boolean),public.market_receipt_list(),public.market_decide(text,text,text,text,text),public.market_cleanup_receipts(boolean) from public,anon,authenticated,service_role;
grant execute on function public.market_receive(text,text,text,bigint,bigint,text,jsonb,jsonb,jsonb,jsonb),public.market_receipt(text,boolean),public.market_receipt_list(),public.market_decide(text,text,text,text,text),public.market_cleanup_receipts(boolean) to service_role;
commit;

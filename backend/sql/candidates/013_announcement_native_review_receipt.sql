-- DEV candidate ONLY. Not part of schema-bundle, not executed by API or GAS.
-- Requires isolated PostgreSQL validation and explicit migration approval.
-- Stores private review inputs (no mutation interface for application roles). No public pointer or staging writes.
begin;
create table market_private.announcement_native_review_receipts (
 plan_hash text primary key check (plan_hash ~ '^[a-f0-9]{64}$'),
 target text not null check (target='dev-preview'),
 review_date date not null,
 run_id text not null check (run_id ~ '^auto-v10-[A-Za-z0-9_-]{1,55}$'),
 base_version bigint not null references market_private.snapshot_versions(id),
 base_epoch bigint not null references market_private.publication_history(id),
 base_hash text not null check (base_hash ~ '^[a-f0-9]{64}$'),
 manifest jsonb not null,
 base_raw bytea not null, candidate_raw bytea not null, evidence_raw bytea not null,
 delta_raw bytea not null, proposal_raw bytea not null, manifest_raw bytea not null,
 received_at timestamptz not null default clock_timestamp(),
 unique(target,review_date,run_id),
 check (octet_length(base_raw) between 1 and 4194304 and octet_length(candidate_raw) between 1 and 4194304 and octet_length(evidence_raw) between 1 and 4194304 and octet_length(delta_raw) between 1 and 4194304 and octet_length(proposal_raw) between 1 and 4194304 and octet_length(manifest_raw) between 1 and 4194304),
 check (octet_length(base_raw)+octet_length(candidate_raw)+octet_length(evidence_raw)+octet_length(delta_raw)+octet_length(proposal_raw)+octet_length(manifest_raw)<=16777216),
 check (encode(sha256(manifest_raw),'hex')=plan_hash)
);
alter table market_private.announcement_native_review_receipts enable row level security;
revoke all on market_private.announcement_native_review_receipts from public,anon,authenticated,service_role;

-- Trusted operator must independently rerun the Node engine on the exact bytes.
-- SQL verifies original bytes and the locked baseline; does not implement JS canonicalization.
create function market_private.receive_announcement_native_review(p_plan text,p_base bytea,p_candidate bytea,p_evidence bytea,p_delta bytea,p_proposal bytea,p_manifest bytea)
returns text language plpgsql security invoker set search_path=pg_catalog as $receive$
declare m jsonb; b jsonb; c jsonb; e jsonb; d jsonb; p jsonb; current_doc jsonb; current_id bigint; current_epoch bigint; current_hash text; prior market_private.announcement_native_review_receipts%rowtype;
begin
 if current_user<>pg_get_userbyid((select relowner from pg_class where oid='market_private.snapshot_versions'::regclass)) then raise exception 'trusted operator required'; end if;
 if p_plan is null or p_plan !~ '^[a-f0-9]{64}$' or p_base is null or p_candidate is null or p_evidence is null or p_delta is null or p_proposal is null or p_manifest is null or
 greatest(octet_length(p_base),octet_length(p_candidate),octet_length(p_evidence),octet_length(p_delta),octet_length(p_proposal),octet_length(p_manifest))>4194304 or
 least(octet_length(p_base),octet_length(p_candidate),octet_length(p_evidence),octet_length(p_delta),octet_length(p_proposal),octet_length(p_manifest))<1 or
 octet_length(p_base)+octet_length(p_candidate)+octet_length(p_evidence)+octet_length(p_delta)+octet_length(p_proposal)+octet_length(p_manifest)>16777216 then raise exception 'review receipt size or hash invalid'; end if;
 m:=convert_from(p_manifest,'UTF8')::jsonb;
 if encode(sha256(p_manifest),'hex')<>p_plan or m->>'contract' is distinct from 'announcement-strict-delta-rehearsal-v1' or m->>'target' is distinct from 'dev-preview' or m->'hypothetical' is distinct from 'false'::jsonb or
 m->>'date' is distinct from ((clock_timestamp() at time zone 'Asia/Taipei')::date)::text or coalesce(m->>'runId','') !~ '^auto-v10-[A-Za-z0-9_-]{1,55}$' or
 m->>'baseRawSha256' is distinct from encode(sha256(p_base),'hex') or m->>'candidateRawSha256' is distinct from encode(sha256(p_candidate),'hex') or m->>'evidenceRawSha256' is distinct from encode(sha256(p_evidence),'hex') or m->>'deltaRawSha256' is distinct from encode(sha256(p_delta),'hex') or m->>'proposalRawSha256' is distinct from encode(sha256(p_proposal),'hex') then raise exception 'review receipt manifest mismatch'; end if;
 if exists(select 1 from unnest(array['baseHash','candidateHash','evidenceHash','deltaHash','proposalHash']) k where coalesce(m->>k,'') !~ '^[a-f0-9]{64}$') or coalesce(m->>'baseVersion','') !~ '^[1-9][0-9]{0,18}$' or coalesce(m->>'baseEpoch','') !~ '^[1-9][0-9]{0,18}$' then raise exception 'canonical commitment missing'; end if;
 b:=convert_from(p_base,'UTF8')::jsonb; c:=convert_from(p_candidate,'UTF8')::jsonb; e:=convert_from(p_evidence,'UTF8')::jsonb; d:=convert_from(p_delta,'UTF8')::jsonb; p:=convert_from(p_proposal,'UTF8')::jsonb;
 lock table public.market_snapshot in share row exclusive mode;
 select s.version_id,s.payload,v.content_sha256 into strict current_id,current_doc,current_hash from public.market_snapshot s join market_private.snapshot_versions v on v.id=s.version_id where s.singleton and v.review_state='approved';
 select h.id into current_epoch from market_private.publication_history h where h.id=(select max(id) from market_private.publication_history) and h.version_id=current_id and h.action='publish';
 if current_doc->>'schemaVersion' is distinct from '1.0.0' or current_id::text is distinct from m->>'baseVersion' or current_epoch::text is distinct from m->>'baseEpoch' or current_hash is distinct from m->>'baseHash' or b->>'contract' is distinct from 'risk-v1-bound-3' or b->>'target' is distinct from 'dev-preview' or b->>'baseVersion' is distinct from m->>'baseVersion' or b->>'baseEpoch' is distinct from m->>'baseEpoch' or b->>'baseHash' is distinct from current_hash or b->'snapshot' is distinct from current_doc then raise exception 'stale or mismatched full baseline'; end if;
 if e->>'schema' is distinct from 'announcement-integrated-review-dev-v1' or e->>'target' is distinct from 'dev-preview' or e->>'date' is distinct from m->>'date' or e->>'runId' is distinct from m->>'runId' or e->>'baseHash' is distinct from current_hash or e->>'baseVersion' is distinct from m->>'baseVersion' or e->>'baseEpoch' is distinct from m->>'baseEpoch' or e->>'candidateHash' is distinct from m->>'candidateHash' or e->'lifecycle' is distinct from '[]'::jsonb then raise exception 'review evidence binding mismatch'; end if;
 if c->>'schemaVersion' is distinct from '1.1.0' or d->>'schemaVersion' is distinct from '1.1.0' or p->>'schemaVersion' is distinct from '1.1.0' or c->>'asOfDate' is distinct from m->>'date' or d->>'asOfDate' is distinct from m->>'date' or p->>'asOfDate' is distinct from m->>'date' or jsonb_typeof(c->'events') is distinct from 'array' or jsonb_typeof(d->'events') is distinct from 'array' or jsonb_typeof(p->'events') is distinct from 'array' or jsonb_array_length(d->'events')=0 then raise exception 'strict delta missing'; end if;
 -- Retention membership is derived from the locked live baseline, not the submitted manifest.
 if jsonb_typeof(m->'retained') is distinct from 'object' or
 (select coalesce(jsonb_agg(x->>'id' order by x->>'id' collate "C"),'[]'::jsonb) from jsonb_array_elements(current_doc->'events') x where x#>>'{application,checkedOn}' is null) is distinct from
 (select coalesce(jsonb_agg(k order by k collate "C"),'[]'::jsonb) from jsonb_object_keys(m->'retained') k) then raise exception 'retention membership mismatch'; end if;
 if exists(select 1 from jsonb_each_text(m->'retained') kv where kv.value is null or kv.value !~ '^[a-f0-9]{64}$') then raise exception 'retention hash missing'; end if;
 -- No retained unknown row, indexed announcement or unverified new recruitment in strict delta.
 if exists(select 1 from jsonb_array_elements(d->'events') x where (x#>>'{application,status}'='announced' and x#>>'{announcement,verification}' is distinct from 'direct') or (x#>>'{application,status}' is distinct from 'announced' and x#>>'{application,checkedOn}' is null) or coalesce(m->'retained','{}'::jsonb) ? (x->>'id')) then raise exception 'strict delta policy mismatch'; end if;
 if exists(select 1 from jsonb_array_elements(d->'events') x join lateral (select y from jsonb_array_elements(current_doc->'events') y where y->>'id'=x->>'id') old on true where old.y=x) then raise exception 'unchanged row in delta'; end if;
 -- Confirm unique IDs and exact merge independently of object ordering.
 if exists(select 1 from jsonb_array_elements(c->'events') x group by x->>'id' having count(*)<>1 or x->>'id' is null) or exists(select 1 from jsonb_array_elements(d->'events') x group by x->>'id' having count(*)<>1 or x->>'id' is null) or exists(select 1 from jsonb_array_elements(p->'events') x group by x->>'id' having count(*)<>1 or x->>'id' is null) then raise exception 'duplicate review event'; end if;
 if (select jsonb_object_agg(x->>'id',x) from jsonb_array_elements(c->'events') x) is distinct from (select jsonb_object_agg(x->>'id',x) from jsonb_array_elements(p->'events') x) or
 (select jsonb_object_agg(x->>'id',x) from jsonb_array_elements(p->'events') x) is distinct from ((select coalesce(jsonb_object_agg(x->>'id',x),'{}'::jsonb) from jsonb_array_elements(current_doc->'events') x)||(select jsonb_object_agg(x->>'id',x) from jsonb_array_elements(d->'events') x)) then raise exception 'proposal not exact merge'; end if;
 -- Retry of exactly the same raw dossier is idempotent; altered same-run input is refused.
 select * into prior from market_private.announcement_native_review_receipts where target='dev-preview' and review_date=(m->>'date')::date and run_id=m->>'runId';
 if found then
  if prior.plan_hash=p_plan and prior.base_raw=p_base and prior.candidate_raw=p_candidate and prior.evidence_raw=p_evidence and prior.delta_raw=p_delta and prior.proposal_raw=p_proposal and prior.manifest_raw=p_manifest then return p_plan; end if;
  raise exception 'review run already bound';
 end if;
 insert into market_private.announcement_native_review_receipts(plan_hash,target,review_date,run_id,base_version,base_epoch,base_hash,manifest,base_raw,candidate_raw,evidence_raw,delta_raw,proposal_raw,manifest_raw)
 values(p_plan,'dev-preview',(m->>'date')::date,m->>'runId',current_id,current_epoch,current_hash,m,p_base,p_candidate,p_evidence,p_delta,p_proposal,p_manifest);
 return p_plan;
end $receive$;
revoke all on function market_private.receive_announcement_native_review(text,bytea,bytea,bytea,bytea,bytea,bytea) from public,anon,authenticated,service_role;
commit;

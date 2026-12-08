-- Development SQL draft, after 001–005. No hosted deployment.
begin;
create table market_private.control_audit (
 id bigint generated always as identity primary key,
 changed_at timestamptz not null default clock_timestamp(),
 publication_epoch bigint not null references market_private.publication_history(id),
 paused boolean not null,
 reason text not null check(length(btrim(reason)) between 1 and 500)
);
alter table market_private.control_audit enable row level security;
revoke all on market_private.control_audit from public,anon,authenticated,service_role;
grant select,insert on market_private.control_audit to service_role;
grant usage,select on sequence market_private.control_audit_id_seq to service_role;
grant select(actor,reason) on market_private.publication_history to service_role;
grant execute on function market_private.rollback_published_version(bigint,bigint,bigint,text,text) to service_role;

create function public.market_admin_status() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $admin$
 select jsonb_build_object(
 'autoPaused',(select auto_paused from market_private.remote_control where singleton),
 'controlRevision',coalesce((select max(id)::text from market_private.control_audit),'0'),
 'counts',(select jsonb_build_object('pending',count(*) filter(where state='pending_review' and base_epoch=h.id),'stale',count(*) filter(where state='pending_review' and base_epoch<>h.id),'published',count(*) filter(where state='published'),'rejected',count(*) filter(where state='rejected'),'expired',count(*) filter(where state='expired')) from market_private.remote_receipts),
 'history',coalesce((select jsonb_agg(jsonb_build_object('epoch',x.id::text,'version',x.version_id::text,'previousVersion',x.previous_version_id::text,'action',x.action,'at',x.published_at,'actor',x.actor,'reason',x.reason) order by x.id desc) from (select id,version_id,previous_version_id,action,published_at,actor,reason from market_private.publication_history order by id desc limit 30) x),'[]'::jsonb),
 'versions',coalesce((select jsonb_agg(jsonb_build_object('id',x.id::text,'asOfDate',x.payload->>'asOfDate','eventCount',jsonb_array_length(x.payload->'events'),'current',x.id=p.version_id) order by x.id desc) from (select id,payload from market_private.snapshot_versions v where review_state='approved' and exists(select 1 from market_private.publication_history ph where ph.version_id=v.id and ph.action='publish') order by id desc limit 30) x),'[]'::jsonb),
 'controlHistory',coalesce((select jsonb_agg(jsonb_build_object('at',x.changed_at,'paused',x.paused,'reason',x.reason) order by x.id desc) from (select * from market_private.control_audit order by id desc limit 10) x),'[]'::jsonb),
 'version',p.version_id::text,'epoch',h.id::text,'snapshot',p.payload,'publishedAt',p.published_at)
 from public.market_snapshot p
 join lateral (select id from market_private.publication_history order by id desc limit 1) h on true where p.singleton;
$admin$;

create function public.market_admin_version(version_id bigint) returns jsonb
language sql stable security invoker set search_path=pg_catalog as $version$
 select v.payload from market_private.snapshot_versions v where v.id=version_id and v.review_state='approved'
 and exists(select 1 from market_private.publication_history h where h.version_id=v.id and h.action='publish');
$version$;

create function public.market_admin_rollback(target_version bigint,expected_version bigint,expected_epoch bigint,reason_text text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $rollback$
begin
 if nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'reason required'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 if (select version_id from public.market_snapshot where singleton) is distinct from expected_version or (select max(id) from market_private.publication_history) is distinct from expected_epoch then return jsonb_build_object('error','stale_base'); end if;
 if target_version=expected_version then return jsonb_build_object('error','decision_conflict'); end if;
 if public.market_admin_version(target_version) is null then return jsonb_build_object('error','not_found'); end if;
 perform market_private.rollback_published_version(target_version,expected_version,expected_epoch,'administrator',reason_text);
 return jsonb_build_object('version',target_version::text,'epoch',(select max(id)::text from market_private.publication_history),'autoPaused',true);
end $rollback$;

create function public.market_admin_pause(paused_value boolean,expected_epoch bigint,expected_control bigint,reason_text text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $control$
declare actual boolean;
begin
 if paused_value is null or nullif(btrim(reason_text),'') is null or length(reason_text)>500 then raise exception 'reason required'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 if (select max(id) from market_private.publication_history) is distinct from expected_epoch or coalesce((select max(id) from market_private.control_audit),0) is distinct from expected_control then return jsonb_build_object('error','stale_base'); end if;
 select auto_paused into actual from market_private.remote_control where singleton;
 if actual is distinct from paused_value then
  update market_private.remote_control set auto_paused=paused_value where singleton;
  insert into market_private.control_audit(publication_epoch,paused,reason) values(expected_epoch,paused_value,reason_text);
 end if;
 return jsonb_build_object('autoPaused',paused_value,'controlRevision',coalesce((select max(id)::text from market_private.control_audit),'0'));
end $control$;
revoke all on function public.market_admin_status(),public.market_admin_version(bigint),public.market_admin_rollback(bigint,bigint,bigint,text),public.market_admin_pause(boolean,bigint,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.market_admin_status(),public.market_admin_version(bigint),public.market_admin_rollback(bigint,bigint,bigint,text),public.market_admin_pause(boolean,bigint,bigint,text) to service_role;
commit;

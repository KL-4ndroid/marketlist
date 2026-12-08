-- Development draft for explicit administrator-only first initialization.
-- The server verifies schema, current active sessions, confirmation and authorization.
begin;
create function public.market_bootstrap(candidate_doc jsonb,candidate_hash text,reason_text text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $boot$
declare v bigint; current_payload jsonb; draft bigint;
begin
 if candidate_hash is null or candidate_hash !~ '^[a-f0-9]{64}$' or nullif(btrim(reason_text),'') is null or length(reason_text)>500 or jsonb_typeof(candidate_doc->'events') is distinct from 'array' or jsonb_array_length(candidate_doc->'events')=0 then raise exception 'invalid bootstrap'; end if;
 lock table public.market_snapshot in share row exclusive mode;
 select version_id,payload into v,current_payload from public.market_snapshot where singleton;
 if v is not null then
  if current_payload=candidate_doc then return jsonb_build_object('alreadyInitialized',true,'version',v::text); end if;
  return jsonb_build_object('error','decision_conflict');
 end if;
 if exists(select 1 from market_private.publication_history) then return jsonb_build_object('error','decision_conflict'); end if;
 draft:=market_private.stage_validated_snapshot(candidate_doc,candidate_doc,candidate_hash,candidate_hash,null,null,'admin_bootstrap',jsonb_build_object('held','[]'::jsonb,'applied',(select jsonb_agg(e->>'id') from jsonb_array_elements(candidate_doc->'events') e)));
 perform market_private.publish_reviewed_draft(draft,null,null,'administrator',reason_text);
 return jsonb_build_object('alreadyInitialized',false,'version',draft::text,'applied',true);
end $boot$;
revoke all on function public.market_bootstrap(jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.market_bootstrap(jsonb,text,text) to service_role;
commit;

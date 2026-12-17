-- Recovery reference only; not part of 001–009 schema bundle.
-- Already installed in both hosted databases. Never replay on a live initialized project.
-- On a fresh authorized target after schema installation, use a reviewed transaction.
BEGIN;
CREATE FUNCTION market_private.canonical_market_json(doc jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE STRICT
 SET search_path TO 'pg_catalog'
AS $function$
declare t text:=jsonb_typeof(doc); result text; n numeric;
begin
 case t
 when 'object' then
  if exists(select 1 from jsonb_object_keys(doc) k where k !~ '^[ -~]+$' or k ~ '^[0-9]+$') then raise exception 'unsupported canonical object key; use Node operator'; end if;
  select '{'||coalesce(string_agg(to_jsonb(k)::text||':'||market_private.canonical_market_json(v),',' order by k collate "C"),'')||'}' into result from jsonb_each(doc) e(k,v);
 when 'array' then
  select '['||coalesce(string_agg(market_private.canonical_market_json(v),',' order by i),'')||']' into result from jsonb_array_elements(doc) with ordinality a(v,i);
 when 'number' then
  n:=doc::text::numeric;
  if abs(n)>9007199254740991 or (n<>0 and abs(n)<0.000001) or scale(trim_scale(n))>6 then raise exception 'unsupported canonical numeric value; use Node operator'; end if;
  result:=trim_scale(n)::text;
 else result:=doc::text;
 end case;
 return result;
end $function$;

CREATE FUNCTION market_private.native_compact_active(apply_changes boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare b jsonb; doc jsonb; ev jsonb; regions jsonb; proposal jsonb; h text; old_hash text; v bigint; ep bigint; next_v bigint; n int; s int; changed boolean; out_doc jsonb;
begin
 if apply_changes is null then raise exception 'explicit maintenance mode required'; end if;
 if not pg_try_advisory_xact_lock(1835102828) then raise exception 'MARKET DAYS maintenance already running'; end if;
 perform set_config('lock_timeout','5s',true);
 lock table public.market_snapshot in share row exclusive mode;
 b:=public.market_read_bundle(); doc:=b->'current'; v:=(b->>'versionId')::bigint; ep:=(b->>'epoch')::bigint;
 if doc is null or v is null or ep is null then raise exception 'missing published base'; end if;
 select content_sha256 into strict old_hash from market_private.snapshot_versions where id=v;
 if encode(extensions.digest(convert_to(market_private.canonical_market_json(doc),'UTF8'),'sha256'),'hex') is distinct from old_hash then raise exception 'current hash mismatch; use Node operator'; end if;
 ev:=market_private.active_event_projection(doc,statement_timestamp());
 n:=jsonb_array_length(ev);
 select count(*) into s from jsonb_array_elements(ev) e cross join lateral jsonb_array_elements(e->'sessions') sess;
 select coalesce(jsonb_object_agg(k,jsonb_build_object('events',coalesce(c.events,0),'sessionDates',coalesce(c.sessions,0))),'{}'::jsonb) into regions
 from (select jsonb_object_keys(doc#>'{labels,regions}') k union select e#>>'{location,region}' from jsonb_array_elements(ev) e) ks
 left join (select e#>>'{location,region}' k,count(*) events,sum(jsonb_array_length(e->'sessions')) sessions from jsonb_array_elements(ev) e group by 1) c using(k);
 proposal:=doc||jsonb_build_object('events',ev,'coverage',(doc->'coverage')||jsonb_build_object('type','rolling_public_snapshot','eventCount',n,'sessionDateCount',s,'regions',regions,'notes','顯示尚未結束、未取消的場次；報名過期或期限未確認仍可瀏覽。非全台完整清冊，場次拆列不代表允許單日報名；名額以主辦為準。'));
 h:=encode(extensions.digest(convert_to(market_private.canonical_market_json(proposal),'UTF8'),'sha256'),'hex');
 changed:=ev is distinct from doc->'events';
 out_doc:=jsonb_build_object('version',v::text,'epoch',ep::text,'asOfDate',doc->>'asOfDate','changed',changed,'activeEvents',n,'activeSessions',s,'proposalHash',h,'applied',false);
 if not apply_changes or not changed then return out_doc; end if;
 if exists(select 1 from market_private.remote_receipts where state='pending_review' and purged_at is null and base_version=v) then return out_doc||jsonb_build_object('deferred','pending_review'); end if;
 next_v:=market_private.compact_active_snapshot(proposal,h,v,ep,'PROD native daily workset compaction');
 if (public.market_read_bundle()->>'versionId') is distinct from next_v::text or public.market_read_bundle()->'current' is distinct from proposal or public.market_read_bundle()->'previous' is distinct from doc then raise exception 'compaction confirmation failed'; end if;
 return out_doc||jsonb_build_object('applied',true,'newVersion',next_v::text);
end $function$;
REVOKE ALL ON FUNCTION market_private.canonical_market_json(jsonb), market_private.native_compact_active(boolean) FROM public, anon, authenticated, service_role;
COMMIT;

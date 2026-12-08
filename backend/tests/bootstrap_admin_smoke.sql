\set ON_ERROR_STOP on
begin;
select set_config('market.fixture', :'fixture', true);
do $test$ begin
 if has_function_privilege('anon','public.market_bootstrap(jsonb,text,text)','EXECUTE') or has_function_privilege('authenticated','public.market_bootstrap(jsonb,text,text)','EXECUTE') or not has_function_privilege('service_role','public.market_bootstrap(jsonb,text,text)','EXECUTE') then raise exception 'bootstrap permission mismatch'; end if;
end $test$;
set local role service_role;
do $test$
declare d jsonb:=current_setting('market.fixture')::jsonb; r jsonb; v text;
begin
 r:=public.market_bootstrap(d,repeat('a',64),'test initial admin import');
 if r->>'applied'<>'true' then raise exception 'bootstrap failed %',r; end if;
 v:=r->>'version';
 if public.market_read_bundle()->>'versionId' is distinct from v then raise exception 'wrong pointer'; end if;
 r:=public.market_bootstrap(d,repeat('a',64),'test retry');
 if r->>'alreadyInitialized'<>'true' or r->>'version' is distinct from v then raise exception 'bootstrap retry failed'; end if;
 r:=public.market_bootstrap(jsonb_set(d,'{title}','"different"'::jsonb),repeat('b',64),'test refusal');
 if r->>'error'<>'decision_conflict' then raise exception 'overwrote initial version'; end if;
end $test$;
rollback;
select 'administrator bootstrap permissions and transaction passed' as result;

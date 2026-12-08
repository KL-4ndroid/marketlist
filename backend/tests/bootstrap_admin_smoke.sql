\set ON_ERROR_STOP on
begin;
select set_config('market.fixture', :'fixture', true);
do $test$ begin
 if has_function_privilege('anon','public.market_bootstrap(jsonb,text,text)','EXECUTE') or has_function_privilege('authenticated','public.market_bootstrap(jsonb,text,text)','EXECUTE') or not has_function_privilege('service_role','public.market_bootstrap(jsonb,text,text)','EXECUTE') then raise exception 'bootstrap permission mismatch'; end if;
end $test$;
set local role service_role;
do $test$
declare d jsonb:=current_setting('market.fixture')::jsonb; r jsonb; v text; ep text; candidate jsonb; proposal jsonb; report jsonb;
begin
 r:=public.market_bootstrap(d,repeat('a',64),'test initial admin import');
 if r->>'applied'<>'true' then raise exception 'bootstrap failed %',r; end if;
 v:=r->>'version';
 if public.market_read_bundle()->>'versionId' is distinct from v then raise exception 'wrong pointer'; end if;
 r:=public.market_bootstrap(d,repeat('a',64),'test retry');
 if r->>'alreadyInitialized'<>'true' or r->>'version' is distinct from v then raise exception 'bootstrap retry failed'; end if;
 r:=public.market_bootstrap(jsonb_set(d,'{title}','"different"'::jsonb),repeat('b',64),'test refusal');
 if r->>'error'<>'decision_conflict' then raise exception 'overwrote initial version'; end if;
 ep:=public.market_read_bundle()->>'epoch';
 -- Simulate a server-validated risk policy: one original candidate is held out of the proposal,
 -- while a safe change is published; original receipt remains intact for audit.
 candidate:=jsonb_set(jsonb_set(d,'{events,0,name}','"quarantined identity"'::jsonb),'{events,1,application,notes}','"safe change"'::jsonb);
 proposal:=jsonb_set(d,'{events,1,application,notes}','"safe change"'::jsonb);
 report:=jsonb_build_object('held','[]'::jsonb,'applied',jsonb_build_array(d#>>'{events,1,id}'),'riskPolicy','risk-v1','quarantined',jsonb_build_array(jsonb_build_object('id',d#>>'{events,0,id}','reasons',jsonb_build_array('identity_changed'))));
 r:=public.market_receive(repeat('e',64),repeat('c',64),repeat('d',64),v::bigint,ep::bigint,'automatic',candidate,proposal,report,jsonb_build_object('quarantined',report->'quarantined'));
 if r->>'state'<>'pending_review' then raise exception 'risk receipt failed'; end if;
 r:=public.market_decide(repeat('e',64),'publish','automatic','risk test',repeat('d',64));
 if r->>'state'<>'published' then raise exception 'risk publication failed %',r; end if;
 if public.market_read_bundle()->'current' is distinct from proposal then raise exception 'quarantined data leaked or safe data missing'; end if;
 r:=public.market_receipt(repeat('e',64),true);
 if r->'candidate' is distinct from candidate or r->'report'->'quarantined' is distinct from report->'quarantined' then raise exception 'original evidence lost'; end if;
end $test$;
rollback;
select 'administrator bootstrap permissions and transaction passed' as result;

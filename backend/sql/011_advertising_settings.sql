-- Advertising configuration only; independent of market data and publication history.
-- Apply separately after DEV review; never replay the fresh-install bundle on a live database.
begin;
set local lock_timeout='5s';
create table market_private.advertising_settings (
 singleton boolean primary key default true check(singleton),
 revision bigint not null default 0 check(revision>=0),
 settings jsonb not null default '{}'::jsonb check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=32768),
 updated_at timestamptz
);
insert into market_private.advertising_settings(singleton) values(true);
alter table market_private.advertising_settings enable row level security;
revoke all on market_private.advertising_settings from public,anon,authenticated,service_role;
grant select,update on market_private.advertising_settings to service_role;
create function public.market_ads_read() returns jsonb
language sql stable security invoker set search_path=pg_catalog as $read$
 select jsonb_build_object('revision',revision::text,'settings',settings,'updatedAt',updated_at)
 from market_private.advertising_settings where singleton;
$read$;
create function public.market_ads_save(expected_revision bigint,new_settings jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $save$
declare result jsonb;
begin
 if expected_revision is null or expected_revision<0 or new_settings is null or jsonb_typeof(new_settings)<>'object' or octet_length(new_settings::text)>32768 then
  raise exception 'invalid advertising settings';
 end if;
 update market_private.advertising_settings
 set settings=new_settings,revision=revision+1,updated_at=clock_timestamp()
 where singleton and revision=expected_revision
 returning jsonb_build_object('revision',revision::text,'settings',settings,'updatedAt',updated_at) into result;
 return coalesce(result,jsonb_build_object('error','stale_base'));
end $save$;
revoke all on function public.market_ads_read() from public,anon,authenticated,service_role;
revoke all on function public.market_ads_save(bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.market_ads_read() to service_role;
grant execute on function public.market_ads_save(bigint,jsonb) to service_role;
commit;

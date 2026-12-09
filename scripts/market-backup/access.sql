select not has_schema_privilege('anon', 'market_private', 'USAGE')
   and not has_schema_privilege('authenticated', 'market_private', 'USAGE')
   and not has_any_column_privilege('anon', 'public.market_snapshot', 'SELECT')
   and not has_function_privilege('anon', 'public.market_read_bundle()', 'EXECUTE')
   and not has_function_privilege('authenticated', 'public.market_read_bundle()', 'EXECUTE')
   and has_function_privilege('service_role', 'public.market_read_bundle()', 'EXECUTE')
   and not has_function_privilege('service_role', 'market_private.native_compact_active(boolean)', 'EXECUTE')
   and not has_function_privilege('service_role', 'market_private.purge_history(jsonb,text)', 'EXECUTE')
   and not exists (select from pg_class
       where relnamespace = 'market_private'::regnamespace and relkind = 'r' and not relrowsecurity)
   and (select count(*) from pg_auth_members
       where member = 'authenticator'::regrole
         and roleid in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
         and not admin_option and not inherit_option and set_option) = 3;

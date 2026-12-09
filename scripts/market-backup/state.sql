select jsonb_build_object(
    'version', bundle->>'versionId',
    'epoch', bundle->>'epoch',
    'asOfDate', bundle->'current'->>'asOfDate',
    'currentSha256', encode(extensions.digest(
        convert_to(market_private.canonical_market_json(bundle->'current'), 'UTF8'), 'sha256'), 'hex'),
    'events', jsonb_array_length(bundle->'current'->'events'),
    'sessions', (select coalesce(sum(jsonb_array_length(event->'sessions')), 0)
        from jsonb_array_elements(bundle->'current'->'events') as event),
    'counts', jsonb_build_object(
        'versions', (select count(*) from market_private.snapshot_versions),
        'batches', (select count(*) from market_private.import_batches),
        'receipts', (select count(*) from market_private.remote_receipts),
        'publicationHistory', (select count(*) from market_private.publication_history),
        'retentionAudit', (select count(*) from market_private.retention_audit)),
    'migrations', (select jsonb_agg(version order by version) from supabase_migrations.schema_migrations)
)
from (select public.market_read_bundle() as bundle) as snapshot;

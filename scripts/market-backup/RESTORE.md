# MARKET DAYS PostgreSQL application archive restore

Download the ZIP and its matching SHA-256 file from the private Drive folder. Check the ZIP with `sha256sum -c <archive>.zip.sha256`, extract it into a private directory, and check the byte counts and SHA-256 entries in `manifest.json`.

Use an isolated, empty PostgreSQL 17 cluster with a distinct bootstrap superuser such as `market_backup_restore`, ideally with no external network. Confirm the database name and target before running any restore command. Run `psql -X -v ON_ERROR_STOP=1 -d postgres -f roles-isolated-replay.sql`, then create an empty restore database. The original role export preserves hosted grantor metadata. The replay copy adjusts the Supabase bootstrap grantor for standalone PostgreSQL and retains the membership options.

Inspect the archive with `pg_restore --list market-days-prod-app.dump`. If the archive includes a `SCHEMA - public` entry, drop the empty template `public` schema on the isolated target before restoring. Run `pg_restore --exit-on-error --single-transaction --dbname=market_backup_check market-days-prod-app.dump`.

Run the repository's `scripts/market-backup/state.sql` and `scripts/market-backup/access.sql` on the isolated target. Match the captured version, epoch, date, digest, table counts, event/session counts and migration history in the manifest. Confirm the ACL check returns true and that `service_role` can read the matching application version.

`cron-reference.json` is for inspection. This application backup contains the application schemas, migration ledger, pgcrypto dependency and role metadata without passwords. Recreating a Supabase project, auth or storage, restoring service credentials, or starting maintenance schedules requires separate procedures. A production restore is a separate change.

#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() { printf 'Backup failed at: %s\n' "$phase" >&2; exit 1; }
phase='credential readiness'
: "${MARKET_PROD_DB_PASSWORD:?Add the production database password to the backup environment}"
: "${MARKET_BACKUP_RCLONE_CONFIG:?Add the Drive rclone configuration to the backup environment}"

scripts="$(cd -- "$(dirname -- "$0")" && pwd)"
scratch="$(mktemp -d)"
work="$scratch/archive"
mkdir "$work"
restore_id=''
cleanup() {
    if [[ -n "$restore_id" ]]; then docker rm -fv "$restore_id" >/dev/null 2>&1 || true; fi
    rm -rf -- "$scratch"
}
trap cleanup EXIT
trap fail ERR

export PGHOST=aws-1-ap-northeast-1.pooler.supabase.com PGPORT=5432 PGDATABASE=postgres
export PGUSER=postgres.fvdufmvoaiypgaxnuixz PGPASSWORD="$MARKET_PROD_DB_PASSWORD"
export PGSSLMODE=verify-full PGSSLROOTCERT=/backup/supabase-ca.crt
export PGCONNECT_TIMEOUT=15 PGCLIENTENCODING=UTF8 PGAPPNAME=market_days_offsite_backup
printf '%s\n' "$MARKET_BACKUP_RCLONE_CONFIG" > "$scratch/rclone.conf"
unset MARKET_BACKUP_RCLONE_CONFIG MARKET_PROD_DB_PASSWORD
python3 "$scripts/verify.py" config "$scratch/rclone.conf"

phase='PostgreSQL 17 and Supabase CA preparation'
image=postgres:17
docker pull "$image" > "$work/docker.log" 2>&1
image="$(docker image inspect --format '{{.Id}}' "$image")"
curl --silent --show-error --fail --retry 3 --max-time 90 \
    https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt \
    --output "$work/supabase-ca.crt" 2> "$work/curl.log"
printf '%s  %s\n' 700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7 \
    "$work/supabase-ca.crt" | sha256sum --check --status

live() {
    docker run --rm -i --network host --user "$(id -u):$(id -g)" \
        --mount "type=bind,source=$work,target=/backup" \
        -e PGHOST -e PGPORT -e PGDATABASE -e PGUSER -e PGPASSWORD -e PGSSLMODE \
        -e PGSSLROOTCERT -e PGCONNECT_TIMEOUT -e PGCLIENTENCODING -e PGAPPNAME \
        "$image" "$@" 2>> "$work/postgres.log"
}

client_version="$(docker run --rm --network none "$image" pg_dump --version 2>> "$work/docker.log")"
[[ "$client_version" == 'pg_dump (PostgreSQL) 17.'* ]] || fail
export RCLONE_CONFIG="$scratch/rclone.conf"
drive() {
    rclone --drive-root-folder-id 18oSUvYCURPlSTJ0EcKVrQC3Wipc4IpeL \
        --retries 3 --low-level-retries 5 --retries-sleep 10s "$@" 2>> "$work/drive.log"
}

phase='private Drive access'
drive lsjson --files-only market-backup: > "$work/drive-before.json"

phase='read-only production state and application archive'
live psql -XqAtw -v ON_ERROR_STOP=1 -c 'begin read only; set local role postgres;' \
    -f - -c 'rollback;' < "$scripts/state.sql" > "$work/before.json"
live pg_dump --no-password --format=custom --role=postgres \
    --schema=public --schema=market_private --schema=extensions --schema=supabase_migrations \
    --extension=pgcrypto --file=/backup/market-days-prod-app.dump
live pg_dumpall --no-password --role=postgres --roles-only --no-role-passwords \
    --file=/backup/roles-no-passwords.sql
live psql -XqAtw -v ON_ERROR_STOP=1 -c 'begin read only; set local role postgres;' \
    -f - -c 'rollback;' < "$scripts/state.sql" > "$work/after.json"
live psql -XqAtw -v ON_ERROR_STOP=1 -c 'begin read only; set local role postgres;' -c "
    select coalesce(jsonb_agg(jsonb_build_object(
        'job',jobname,'schedule',schedule,'command',command,'active',active,'username',username
    ) order by jobname), '[]'::jsonb) from cron.job where jobname like 'market-days-%';" \
    -c 'rollback;' > "$work/cron-reference.json"
unset PGPASSWORD

phase='isolated restore preparation'
docker run --rm --network none --user "$(id -u):$(id -g)" \
    --mount "type=bind,source=$work,target=/backup" "$image" \
    pg_restore --file=/backup/rendered.sql /backup/market-days-prod-app.dump 2>> "$work/postgres.log"
python3 "$scripts/verify.py" roles "$work"
restore_id="$(docker run --rm --detach --network none \
    --env POSTGRES_USER=market_backup_restore --env POSTGRES_HOST_AUTH_METHOD=trust \
    --mount "type=bind,source=$work,target=/backup,readonly" "$image" 2>> "$work/docker.log")"

restored() { docker exec -i "$restore_id" "$@" 2>> "$work/restore.log"; }
ready=false
for attempt in {1..30}; do
    # The init process uses a temporary server. Poll the final daemon via TCP inside the container.
    if restored pg_isready -q -h 127.0.0.1 -U market_backup_restore -d postgres; then
        ready=true
        break
    fi
    sleep 1
done
[[ "$ready" == true ]] || fail

phase='isolated archive replay and access verification'
restored psql -Xqw -v ON_ERROR_STOP=1 -U market_backup_restore -d postgres \
    -f /backup/roles-isolated-replay.sql > "$work/role-replay.log"
restored createdb -w -U market_backup_restore market_backup_check
restored pg_restore --list /backup/market-days-prod-app.dump > "$work/inventory.txt"
if grep -q ' SCHEMA - public ' "$work/inventory.txt"; then
    restored psql -Xqw -v ON_ERROR_STOP=1 -U market_backup_restore -d market_backup_check \
        -c 'drop schema public;'
fi
restored pg_restore --no-password --exit-on-error --single-transaction -U market_backup_restore \
    -d market_backup_check /backup/market-days-prod-app.dump
restored psql -XqAtw -v ON_ERROR_STOP=1 -U market_backup_restore -d market_backup_check \
    < "$scripts/state.sql" > "$work/restored.json"
access="$(restored psql -XqAtw -v ON_ERROR_STOP=1 -U market_backup_restore -d market_backup_check < "$scripts/access.sql")"
[[ "$access" == t ]] || fail
restored psql -XqAtw -v ON_ERROR_STOP=1 -U market_backup_restore -d market_backup_check \
    -c "begin read only; set local role service_role; select public.market_read_bundle()->>'versionId'; rollback;" \
    > "$work/role-version.txt"
cp "$scripts/RESTORE.md" "$work/RESTORE.md"
python3 "$scripts/verify.py" restore "$work" "$client_version"

phase='packaging the application archive'
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
archive="market-days-prod-app-$stamp-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT.zip"
(
    cd "$work"
    zip -q "$archive" manifest.json market-days-prod-app.dump roles-no-passwords.sql \
        roles-isolated-replay.sql cron-reference.json RESTORE.md
    sha256sum "$archive" > "$archive.sha256"
)

phase='private Drive upload, size, and full readback'
remote="market-backup:$archive"
drive copyto --immutable "$work/$archive" "$remote"
drive lsjson --stat "$remote" > "$work/drive-stat.json"
python3 "$scripts/verify.py" size "$work/drive-stat.json" "$work/$archive"
mkdir "$work/drive-readback"
drive cat "$remote" > "$work/drive-readback/$archive"
(cd "$work/drive-readback" && sha256sum --check --status "../$archive.sha256")
drive copyto --immutable "$work/$archive.sha256" "$remote.sha256"
drive cat "$remote.sha256" > "$work/drive-readback/$archive.sha256"
cmp --silent "$work/$archive.sha256" "$work/drive-readback/$archive.sha256"

phase='retention assessment'
drive lsjson --files-only market-backup: > "$work/drive-after.json"
python3 "$scripts/verify.py" retention "$work/drive-after.json" | tee -a "$GITHUB_STEP_SUMMARY"
printf 'Isolated restore, Drive size and full SHA-256 readback passed (%s).\n' \
    "$(wc -c < "$work/$archive" | tr -d ' ')" | tee -a "$GITHUB_STEP_SUMMARY"

#!/usr/bin/env bash
# Uses a disposable native PostgreSQL cluster, not Docker or your hosted DB.
set -euo pipefail

project_dir="$(cd "$(dirname "$0")/.." && pwd)"
for executable in initdb pg_ctl psql; do
  if ! command -v "$executable" >/dev/null 2>&1; then
    printf 'Missing %s; install PostgreSQL or use the hosted verification instructions.\n' "$executable" >&2
    exit 1
  fi
done

scratch_dir="$(mktemp -d "${TMPDIR:-/tmp}/city-bingo-db.XXXXXX")"
data_dir="$scratch_dir/data"
test_port=55439
cleanup() {
  if [[ -f "$data_dir/postmaster.pid" ]]; then
    pg_ctl -D "$data_dir" -m immediate -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$scratch_dir"
}
trap cleanup EXIT

initdb -D "$data_dir" --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >"$scratch_dir/init.log"
if ! pg_ctl -D "$data_dir" -l "$scratch_dir/server.log" \
    -o "-c listen_addresses='' -c unix_socket_directories='$scratch_dir' -p $test_port" -w start; then
  cat "$scratch_dir/server.log" >&2
  exit 1
fi

db_psql=(psql -X -h "$scratch_dir" -p "$test_port" --dbname postgres --set=ON_ERROR_STOP=1)
"${db_psql[@]}" <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
-- Simulate permissive Supabase defaults to ensure the migration revokes them.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
SQL

for migration in "$project_dir"/supabase/migrations/*.sql; do
  "${db_psql[@]}" --single-transaction --file="$migration"
done
"${db_psql[@]}" --file="$project_dir/supabase/checks/verify.sql"
"${db_psql[@]}" --file="$project_dir/supabase/checks/verify-team-setup.sql"
"${db_psql[@]}" --file="$project_dir/supabase/checks/verify-game-reset.sql"
"${db_psql[@]}" --command="select
  (select count(*) from public.tasks) as tasks,
  (select count(*) from public.teams) as teams,
  (select count(*) from public.progress) as progress_rows,
  (select count(*) from public.progress where completed) as completed;"

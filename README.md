# City bingo — database chunk

Database for a Toronto city bingo game. The Next.js website, team links,
QR codes, and Vercel deployment come after this chunk is reviewed.

## Schema

| Table | Columns | Initial rows |
| --- | --- | --- |
| `tasks` | `id` (integer identity), `description`, `sort_order` (unique) | 31 |
| `teams` | `id` (UUID), `name` (unique), `access_token` (unique UUID) | 2 |
| `progress` | `team_id`, `task_id`, `completed` (boolean, default `false`) | 62 |

`progress` has a composite primary key `(team_id, task_id)`. Both foreign keys
cascade on deletion. All columns are non-null. The list preserves the supplied
30 tasks and the final **Bonus: Find a celebrity (minimum 100K followers)** item.
The bonus is a labeled checkbox; no separate scoring rules are implemented.

Two versioned migrations create the schema and Team A/Team B, then insert the
tasks and initialize every team's progress to `false`. There is no separate
`seed.sql`: hosted `db push` includes all the initial data automatically.
Migrations run once; subsequent changes should be new migrations.

## Access model

All three tables have row-level security enabled and no public policies.
`anon` and `authenticated` have no table or identity-sequence privileges.
The server's `service_role` can read tasks and teams, and read/insert/update
progress. It cannot edit the task list or team credentials through these grants.

In the next chunk, a Next.js backend will look up the private team token and
scope every progress read/write to that team. It will set the desired boolean
for one `(team_id, task_id)` pair, rather than replacing a whole checklist or
blindly toggling. The server must check the token: `service_role` bypasses RLS.

Team tokens are generated per database and never hardcoded in migrations.
Keep tokens, database passwords, and Supabase server credentials out of Git and
chat. Do not expose the server credential with `NEXT_PUBLIC_`. Team links will
be retrieved privately when the app is ready.

## Hosted setup — new Free project only

The provided project URL is `https://fyhzekatltltblryeibi.supabase.co`;
project reference: `fyhzekatltltblryeibi`. This is the only deployment target.

1. In the [Supabase dashboard](https://supabase.com/dashboard), create a new
   project named `city-bingo` in an organization on the **Free** plan. Choose
   the available region closest to Toronto and save the database password in
   your password manager. Wait for provisioning to finish.
2. From this project folder, authenticate the CLI. Do not paste credentials into
   chat:

   ```sh
   npx --yes supabase@2.121.0 login
   ```

3. Link the new project using its reference from the dashboard URL. Enter the
   password through the CLI prompt, not in the command:

   ```sh
   npx --yes supabase@2.121.0 link --project-ref fyhzekatltltblryeibi
   npx --yes supabase@2.121.0 db push --dry-run
   ```

4. Confirm the target is the new `city-bingo` project and the preview lists only
   the two migrations in this repository, then apply:

   ```sh
   npx --yes supabase@2.121.0 db push
   ```

5. Run the shared database checks:

   ```sh
   npx --yes supabase@2.121.0 db query --linked --file supabase/checks/verify.sql
   ```

   It must complete with `PASS: verification rolled back; game data unchanged`.
   Alternatively, run the entire SQL file in the project's SQL Editor as the
   database owner (`postgres`), including `ROLLBACK`. If using `psql`, use
   `psql -X --set=ON_ERROR_STOP=1 --file=supabase/checks/verify.sql` with your
   connection configured privately; it disconnects and rolls back on failure.
   If a SQL Editor error leaves an open transaction, run `ROLLBACK`.

6. Review counts without printing private tokens:

   ```sql
   select
     (select count(*) from public.tasks) as tasks,
     (select count(*) from public.teams) as teams,
     (select count(*) from public.progress) as progress_rows,
     (select count(*) from public.progress where completed) as completed;
   ```

   Expected on a fresh database: **31, 2, 62, 0**.

If CLI authentication is unavailable, run the same two migration files once,
in filename order, in the new project's SQL Editor. Wrap each in `BEGIN;` and
`COMMIT;`. This does not record CLI migration history: before switching to CLI
deployment later, mark each successfully applied version with
`supabase migration repair --status applied VERSION` (using the pinned CLI),
rather than rerunning the creation SQL. Prefer the CLI path above.

## Local verification

With Node.js and npm installed:

```sh
npm ci
npm run db:test
```

The runner uses a pinned PGlite development dependency (embedded PostgreSQL) to
create an isolated in-memory database with Supabase-like API roles. It applies
both migrations, checks the initial state, and runs the shared SQL checks twice,
including once after marking a real task complete. It verifies that checks leave
existing rows, private tokens, identity sequences, and grants unchanged. It never
reads credentials or connects to an existing database. PGlite is only a test
tool; the hosted app will use Supabase.

For native PostgreSQL instead, install `initdb`, `pg_ctl`, and `psql`, then run
`npm run db:test:native`. This creates an isolated temporary cluster with
Unix-socket-only access and stops/removes it afterward. PostgreSQL 14+ supports
the schema; the Supabase local-stack config targets PostgreSQL 17. These tests
verify SQL and role behavior, not Supabase's HTTP API or hosting.

Checks cover the complete task/team matrix, false defaults, check/uncheck and
repeated writes, team/task isolation, duplicate and foreign-key rejection, null
rejection, public-role access denial, RLS denial even with temporary table grants,
and cascading task deletion. Verification uses negative IDs so rolling back
also leaves the identity sequence unchanged. Existing checkbox values are never
reset. The SQL checks are safe to run again after the game has started.

Docker-based Supabase local development is optional for later. Neither
verification method resets or drops a hosted database. To undo a deployed
change, add a new reviewed migration rather than using a remote database reset.

## Review status

The database is deployed to project `fyhzekatltltblryeibi`. The user ran the two
migrations and hosted verification from their signed-in terminal because the
agent sandbox could not access the saved CLI login. The hosted verification
returned `PASS: verification rolled back; game data unchanged` on November 27,
2026. This database chunk is ready for review; website work has not started.
See `VALIDATION.md` for local and hosted verification results.

Reference: [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api)
and [database migrations](https://supabase.com/docs/guides/deployment/database-migrations).

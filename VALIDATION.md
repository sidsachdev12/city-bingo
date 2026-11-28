# Database validation

Verified on November 27, 2026 with `npm run db:test`.

## Passed locally

- Both migrations apply cleanly on embedded PostgreSQL **17.5** using
  `@electric-sql/pglite@0.3.14` as a development-only test dependency.
- Initial state: **31 tasks, 2 teams, 62 progress rows, 0 completed**.
- Includes all 30 regular tasks in supplied order and the celebrity bonus last.
- `service_role` can read the checklist and update individual progress rows.
- New progress defaults to `false`; checking, repeating a check, and unchecking
  work without affecting another team or another task.
- Duplicate team/task pairs, missing foreign keys, and null booleans are rejected.
- `anon` and `authenticated` cannot read team tokens or read/write game tables.
- RLS also prevents reads and progress writes when the test temporarily grants
  table access. Those grants are rolled back, never committed.
- Deleting a temporary task cascades to its progress rows.
- The SQL verification runs twice, including with existing completed game
  progress, and preserves rows, private tokens, identity sequences, and grants.

## Passed on hosted Supabase

The user applied the two migrations to project `fyhzekatltltblryeibi` from their
signed-in terminal and ran:

```sh
npx --yes supabase@2.121.0 db query --linked --file supabase/checks/verify.sql
```

The user supplied the successful result on November 27, 2026:

```text
PASS: verification rolled back; game data unchanged
```

This runs the same SQL checks listed above against the hosted schema, including
initial row coverage, checkbox updates, constraints, table grants, RLS, and
transaction rollback. CLI output shows only the final result; any earlier
assertion failure would have stopped the transaction before that result.
The agent's own CLI calls could not access the saved login, so hosted evidence
comes from the user's terminal output rather than an independent agent query.

## Limitations

- Supabase Data API requests, Next.js routes, QR codes, and cross-phone updates
  belong to the next chunk and have not been implemented.
- Native PostgreSQL verification was attempted but this sandbox denied
  PostgreSQL's shared-memory initialization (`shmget: Operation not permitted`).
  The embedded PostgreSQL checks above succeeded without Docker or sockets.

## Reproduce

```sh
npm ci
npm run db:test
```

The test runner uses an in-memory database and needs no Supabase credentials.
For hosted setup and running the same SQL verification against the new project,
see `README.md`.

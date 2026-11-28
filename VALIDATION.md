# Validation

Verified on November 27, 2026 with `npm run db:test`.

## Starter page chunk

- All three migrations apply on embedded PostgreSQL 17.5. Existing database
  checks pass after names are changed; they no longer depend on placeholder names.
- `verify-team-setup.sql` passes: both names save atomically, names can be
  swapped, invalid/duplicate/overlong names are rejected without partial writes,
  tokens and progress remain unchanged, public roles cannot execute setup, and
  the server cannot insert progress or change team tokens.
- Four Node tests pass for input validation, UUID filtering, server data
  loading, one-RPC renaming, token-scoped team lookup, and safe upstream errors.
  Supabase HTTP is mocked in these tests; no live game data is changed.
- `npm run build` passes on Next.js 16.4.6 with TypeScript checking.
- The local dev server renders the starter page's heading and metadata over
  HTTP. Browser automation is unavailable, so visual layout, clipboard behavior,
  and scanning have not been verified in a browser.
- A separate read-only review of the server and migration found no material
  correctness issues within the agreed shared-public setup scope.
- The user reported completing the third migration and hosted setup verification
  commands from their authenticated terminal. The agent has not independently
  queried the hosted database or exercised the live Supabase HTTP path.

The starter has name inputs, two QR cards, and real team welcome destinations.
The playable checklist is the next chunk. `.env.local` is ignored and server
credentials are imported only by a module marked `server-only`.

## Default-name update

Migration `20261127000400` replaces only the original seeded Team A/Team B pair
with The Raccoon Cartel and Unsupervised Behaviour in stable card order. The
form and QR cards both display the saved database names. Hosted application of
this migration is pending the user's authenticated CLI. The database runner
checks the fresh default names and verifies that custom names, invite tokens,
and existing progress survive running this data migration.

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

- Live Supabase Data API requests, browser layout/QR scanning, and cross-phone
  updates have not been independently verified. The playable checklist is not
  implemented in this chunk.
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

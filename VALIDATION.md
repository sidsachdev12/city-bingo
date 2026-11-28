# Validation

Verified on November 27, 2026 with `npm run db:test`.

## Hosted reset API fix

- The user confirmed migrations 001–006 were applied, then supplied the actual
  server error `21000 FILTER_REQUIRED`. The reset's unfiltered progress UPDATE
  was rejected by the hosted API session's safe-update guard.
- Migration `20261127000700` replaces `reset_game()` with a filtered
  `WHERE completed = true` update. Both teams still reset atomically with their
  default names; IDs, tokens, and tasks remain unchanged. No protection is disabled.
- Reset errors now retain only the database error code and a known filter marker
  for diagnostics. Known setup/update errors get a clear client message rather
  than the generic 502; raw database text and credentials are not logged or sent.
- SQL checks pass with all seven migrations. Node tests cover unavailable RPCs,
  safe diagnostic classification, and the actual filter-error response. An
  independent review found no material issues. Local PostgreSQL does not model
  the hosted API session's safe-update extension; applying 007 and retrying in
  the browser is the final live verification.
- The user reported completing application of 007 and the requested browser
  retry. All 21 app tests and the production build/TypeScript checks pass.

## Browser fetch binding fix

- The sync client previously stored native `fetch` and invoked it as an instance
  method. Browser receiver checks can reject that invocation before a request is
  sent, causing the refresh warning on each retry (and preventing checkbox saves).
- The client now binds the fetch function to `globalThis` before storing it.
- A regression test with browser-style receiver checks reproduced the exact
  refresh-warning state before the fix, then passed for polling and checkbox
  saves after the fix. The original arrow-function mocks did not model this.
- All 18 app tests and the production build/TypeScript checks pass. Direct
  browser confirmation remains unavailable to the agent; the user was asked to
  reload the page and confirm refreshes/checkmarks work.

## Platform reset

- Adds a small reset control and native confirmation dialog to the shared setup
  page. It resets both teams' names and checkmarks, preserving tasks and invites.
- Migration `20261127000500` adds an invoker RPC with service-role-only execute
  permission. Function creation does not itself reset any data. Names and
  progress are updated in the same transaction, with no table recreation.
- All five migrations and SQL verification checks pass on embedded PostgreSQL
  17.5. The reset check exercises both teams, restores default names, checks
  idempotency and token/task preservation, and denies direct public execution.
  Its fixture changes roll back, preserving existing game data.
- All 17 Node app tests and the Next.js production build/TypeScript checks pass.
  Reset API tests cover explicit confirmation, malformed input, cross-origin
  requests, safe errors, and a one-RPC reset followed by refreshed setup data.
- Independent read-only review of the reset implementation and checks found no
  material issues; the reviewer reran all 17 app tests and database checks.
- The new migration still needs application through the user's authenticated
  terminal. No live game reset was performed during implementation. Browser
  confirmation/cancel interaction has not been automated because browser access
  remains unavailable.

## Playable bingo chunk

- The team welcome page is now a playable, responsive 31-task card with native
  checkboxes, a completed/total counter, progress bar, and All/To do/Done filters.
  The bonus explicitly reads **Find a celebrity with 100k+ followers.**
- No new database migration or dependency is needed for this chunk.
- All four database migrations and the existing SQL checks pass on embedded
  PostgreSQL 17.5, including team isolation, default state, constraints, and grants.
- Fifteen Node tests pass. New tests exercise token-scoped database reads/writes,
  malformed input, safe errors, retry-safe boolean writes, stale polls, concurrent
  saves to separate tasks, failed-save recovery, teammate updates, invalid invites,
  hidden/disposed clients, and aborting a stalled JSON body after headers arrive.
- The card refreshes every five seconds while visible, plus focus/online events.
  Optimistic changes remain overlaid until confirmed; failed changes are reverted
  and reconciled with the server. Requests time out, including JSON body download.
- Independent backend and client review found one stalled-response issue; it was
  fixed and covered by a regression test, then re-reviewed with no further
  material findings. Server secrets remain behind `server-only`.
- Next.js production compilation and TypeScript checking pass. Browser access
  was attempted but the browser host is unavailable; live cross-tab/device play,
  reload persistence, layout, and QR scanning have not been independently tested
  in a browser. Supabase HTTP is mocked in Node tests; no live game data is changed.

To verify the live flow manually, follow the two-tab/team-isolation/reload steps
in `README.md`. Vercel publication remains a separate chunk.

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

The starter has name inputs and two QR cards; those links now open the playable
bingo view described above. `.env.local` is ignored and server
credentials are imported only by a module marked `server-only`.

## Default-name update

Migration `20261127000400` replaces only the original seeded Team A/Team B pair
with The Raccoon Cartel and Unsupervised Behaviour in stable card order. The
form and QR cards both display the saved database names. A hosted success result
for this migration has not been recorded in this session. The database runner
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
  updates have not been independently verified. Playable checklist logic is
  covered by the mocked API and synchronization tests above.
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

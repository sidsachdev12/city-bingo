# City bingo

A small Next.js app for a Toronto city bingo game. Name two teams and share a
QR code or invite link with each crew. Scanning an invite opens a team bingo
page with all 31 playable challenges and shared progress. Vercel deployment is
the next chunk.

## Run locally

```sh
npm ci
cp .env.example .env.local
```

Fill `SUPABASE_SECRET_KEY` in the root `.env.local` with the project's secret
key (starting `sb_secret_`), under **Settings > API Keys** in the Supabase
dashboard. A legacy `service_role` key also works. The example already contains
the project URL. `.env.local` is ignored by Git. Never prefix this key's variable
with `NEXT_PUBLIC_` or paste the key into chat.

From an authenticated terminal, apply pending migrations and start Next.js:

```sh
npx --yes supabase@2.121.0 db push
npm run dev
```

Open http://127.0.0.1:3000. Save two distinct names of up to 40 characters. Both
names update atomically, even when swapped. Team IDs, tokens, and progress stay
unchanged. Reloads read the saved names. QR codes use the current browser origin:
codes generated on localhost are for local testing; generate the final codes
on the hosted site before sharing them with phones.

The main page is intentionally a **shared setup screen with no organizer login**.
Anyone who opens it can see both invites, rename teams, and reset the game after
confirmation. Team tokens
identify teams, not people. The Supabase server key stays on the server. This
is the agreed access model for the small friends-only game.

## Routes and behavior

- `/`: name inputs and two QR cards with copy/open invite controls.
- `GET /api/teams`: current team names, invite tokens, and task count; not cached.
- `POST /api/teams`: saves `{ "names": ["First crew", "Second crew"] }` and returns the refreshed setup.
- `POST /api/game/reset`: requires `{ "confirm": true }`, resets both teams'
  checkmarks and names, and returns the refreshed setup.
- `/team/[token]`: matching team's playable bingo card, loaded from saved progress;
  malformed or unknown tokens get a 404.
- `GET /api/team/[token]`: ordered tasks and that team's saved completion flags.
- `PATCH /api/team/[token]/progress`: saves `{ "taskId": 1, "completed": true }`
  for the team identified by the route token; returns the saved task state.

The page handles loading, save feedback, retryable errors, and clipboard failure.
It uses local QR generation, with no third-party QR service or external fonts.
The bingo view has check/uncheck controls, a completed/total counter, filters,
and a labeled bonus challenge: **Find a celebrity with 100k+ followers.** All
31 items count toward completion; there are no row/column win rules or extra
bonus points. A completed challenge can be unchecked.

Checkboxes update immediately while saving. Each write changes only that team's
one task, using the intended boolean rather than a toggle. Other tasks can save
independently. The page refreshes team progress every five seconds while visible
and when returning to the page or reconnecting. Pending edits are preserved
against stale refreshes. A save error is shown and reconciled with server state;
there is no offline write queue. Reloads always load the database's current state.
If two teammates change the same task, the last database write wins.

## Fresh game reset

The small **Reset game** button is at the bottom of the shared setup page. Its
confirmation explains that both teams' progress and names will reset; canceling
does nothing. Confirming restores **The Raccoon Cartel** and **Unsupervised
Behaviour** and sets all 62 completion flags to `false` in one database
transaction. The task list, team IDs, and invite tokens are retained, so existing
QR codes and links keep working. This does not drop or reinitialize tables.
Open team cards pick up the fresh names and progress on their next refresh.

Apply migration `20261127000500_reset_game.sql` before using this control. The
migration only adds the reset function; it does not reset a live game itself.
If a reset cannot be confirmed, the dialog shows an error and asks you to refresh
before retrying. The app never reports success just because the button was clicked.

The bingo view uses the existing database schema and needs no new migration.
The server resolves the invite to a team ID and scopes every progress query and
update to that ID; client-supplied team IDs are never used. Missing progress is
an error rather than a silently unsaved checkbox.

## Database

| Table | Columns | Initial rows |
| --- | --- | --- |
| `tasks` | `id`, `description`, `sort_order` | 31 |
| `teams` | `id`, `name`, `access_token` | 2 |
| `progress` | `team_id`, `task_id`, `completed` | 62 |

The list preserves the supplied 30 tasks plus the celebrity bonus last. The
bonus is a labeled checkbox; no separate scoring rules are implemented.
`progress` has a composite primary key `(team_id, task_id)`, foreign keys that
cascade on deletion, and a non-null boolean defaulting to `false`.

All three tables have RLS enabled and no public policies. Browser API roles
`anon` and `authenticated` have no table or sequence access. The server's
`service_role` can read tasks/teams, update team names only, and read/update
progress. It cannot insert progress, edit tasks, or change invite tokens through
these grants. RLS does not constrain `service_role`; server code must authorize
team-specific gameplay requests. Schema `USAGE` allows using objects in the
schema, while table/column grants control the operations on those objects.

Migrations are applied once, in order:

1. `20261127000100`: schema, access restrictions, two teams with generated tokens.
2. `20261127000200`: all tasks and 62 initial progress rows.
3. `20261127000300`: atomic `set_team_names(first_name, second_name)` RPC,
   40-character name limit, permission to update only `teams.name`, and removal
   of progress `INSERT` from `service_role`.
4. `20261127000400`: replaces the original seeded pair with **The Raccoon
   Cartel** and **Unsupervised Behaviour**, in the same order as the setup cards.
   Existing custom names, IDs, tokens, and progress remain unchanged.
5. `20261127000500`: server-only `reset_game()` RPC for an explicit full-game
   reset of both names and all checkmarks, retaining tasks and invite tokens.
6. `20261127000600`: replaces “Find someone” with “Find a stranger” and changes
   challenge 28 to finding a stranger wearing a single layer of clothes outdoors.
   Task IDs and saved completion state stay intact.
7. `20261127000700`: filters the reset's progress update with `completed = true`
   so it works in database API sessions that require a `WHERE` clause.

The first two migrations are retained as deployment history. The setup page
renames those two existing rows; it never creates additional teams. All initial
data is in migrations, so there is no separate seed step to forget.

## Hosted project

Only deployment target: `https://fyhzekatltltblryeibi.supabase.co`.
Project reference: `fyhzekatltltblryeibi`.

```sh
npx --yes supabase@2.121.0 login
npx --yes supabase@2.121.0 link --project-ref fyhzekatltltblryeibi
npx --yes supabase@2.121.0 db push --dry-run
npx --yes supabase@2.121.0 db push
npx --yes supabase@2.121.0 db query --linked --file supabase/checks/verify.sql
npx --yes supabase@2.121.0 db query --linked --file supabase/checks/verify-team-setup.sql
npx --yes supabase@2.121.0 db query --linked --file supabase/checks/verify-game-reset.sql
```

Confirm the project and pending migrations before applying. Do not use a remote
reset. The SQL checks roll back all fixtures and test changes, preserving
existing progress, names, invite tokens, sequences, and grants. Run each complete
file as owner; if using SQL Editor, include `ROLLBACK`. If an error leaves an
open transaction, run `ROLLBACK`. For psql, set `ON_ERROR_STOP=1`.

The user's authenticated terminal handles hosted commands because the agent
sandbox cannot access the saved CLI login. When deploying to Vercel later,
set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in its server environment settings.

## Verification

```sh
npm test
npm run typecheck
npm run build
```

`npm test` uses embedded PostgreSQL 17.5 to apply all migrations and verify SQL
behavior and permissions, plus Node tests for validation and server data flow
with mocked upstream HTTP. It needs no hosted credentials and never connects to
your actual database. Native PostgreSQL is optional: `npm run db:test:native`
creates and removes its own isolated temporary cluster without Docker.

See `VALIDATION.md` for results and limits. To check shared play in a browser:

1. Open the same team's invite in two tabs. Check and uncheck different tasks;
   the other tab should catch up within about five seconds while visible.
2. Reload either tab and confirm the saved state remains.
3. Open the other team's invite and confirm its progress is independent.
4. Disconnect temporarily: a failed save must show an error. Reconnect and
   confirm the card refreshes to the saved state.
5. Check a narrow mobile viewport and the bonus card's 100k+ follower wording.
6. On the setup page, open **Reset game** and cancel; nothing should change.
   After testing, confirm a reset and check both cards return to zero/default
   names while their invite URLs stay the same.

Browser layout/QR scanning and live Supabase HTTP behavior still require checking
the local or hosted app in a browser. Do not share localhost QR codes with phones.

References: [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api),
[API keys](https://supabase.com/docs/guides/getting-started/api-keys), and
[database migrations](https://supabase.com/docs/guides/deployment/database-migrations).

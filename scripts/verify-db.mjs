// In-memory PostgreSQL for migration/privilege checks only. The hosted app will
// use Supabase; this runner never reads credentials or connects to a server.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../', import.meta.url);
const db = new PGlite();
const queryOptions = {
  onNotice: ({ message }) => {
    if (message.startsWith('PASS:')) console.log(message);
  },
};

try {
  const { rows: version } = await db.query('show server_version');
  console.log(`Testing migrations on embedded PostgreSQL ${version[0].server_version}`);
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);

  const migrationsDir = new URL('supabase/migrations/', root);
  for (const filename of (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(`begin;\n${await readFile(new URL(filename, migrationsDir), 'utf8')}\ncommit;`);
    console.log(`Applied ${filename}`);
  }

  const counts = () => db.query(`select
    (select count(*)::int from public.tasks) as tasks,
    (select count(*)::int from public.teams) as teams,
    (select count(*)::int from public.progress) as progress_rows,
    (select count(*)::int from public.progress where completed) as completed`);
  assert.deepEqual((await counts()).rows, [{ tasks: 31, teams: 2, progress_rows: 62, completed: 0 }]);
  assert.deepEqual((await db.query('select name from public.teams order by id')).rows,
    [{ name: 'The Raccoon Cartel' }, { name: 'Unsupervised Behaviour' }]);

  const verification = await readFile(new URL('supabase/checks/verify.sql', root), 'utf8');
  await db.exec(verification, queryOptions);
  const setupVerification = await readFile(new URL('supabase/checks/verify-team-setup.sql', root), 'utf8');
  await db.exec(setupVerification, queryOptions);
  const resetVerification = await readFile(new URL('supabase/checks/verify-game-reset.sql', root), 'utf8');
  await db.exec(resetVerification, queryOptions);
  assert.deepEqual((await counts()).rows, [{ tasks: 31, teams: 2, progress_rows: 62, completed: 0 }]);

  // Verify the shared SQL check does not reset existing game state and can run
  // more than once. Snapshot credentials in memory without printing them.
  await db.exec(`update public.progress set completed = true
    where team_id = (select id from public.teams order by id limit 1)
      and task_id = (select id from public.tasks where sort_order = 1)`);
  await db.exec("select public.set_team_names('Custom Crew One', 'Custom Crew Two')");
  const snapshot = async () => ({
    tasks: (await db.query('select * from public.tasks order by id')).rows,
    teams: (await db.query('select * from public.teams order by id')).rows,
    progress: (await db.query('select * from public.progress order by team_id, task_id')).rows,
    sequence: (await db.query('select last_value, is_called from public.tasks_id_seq')).rows,
    grants: (await db.query(`select grantee, table_name, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public' order by grantee, table_name, privilege_type`)).rows,
  });
  const before = await snapshot();
  const defaultNamesMigration = await readFile(new URL(
    'supabase/migrations/20261127000400_playful_team_defaults.sql', root), 'utf8');
  await db.exec(defaultNamesMigration);
  assert.equal(JSON.stringify(await snapshot()) === JSON.stringify(before), true,
    'Default-name migration overwrote custom names, invites, or progress');
  console.log('PASS: default names match card order; custom names, invites, and progress survive migration');
  await db.exec(verification, queryOptions);
  await db.exec(setupVerification, queryOptions);
  await db.exec(resetVerification, queryOptions);
  // Avoid assert.deepEqual here because its failure output could print tokens.
  assert.equal(JSON.stringify(await snapshot()) === JSON.stringify(before), true,
    'Verification changed existing rows, credentials, sequence, or grants');
  console.log('PASS: repeated verification preserves existing progress, credentials, sequence, and grants');
  console.log('PASS: fresh database had 31 tasks, 2 teams, 62 progress rows, 0 completed');
} catch (error) {
  // SQL messages are controlled by our migrations/checks; do not dump database
  // result objects or an error object's query/parameter payloads.
  console.error(`Database verification failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.close();
}

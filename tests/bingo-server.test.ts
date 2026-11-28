import assert from 'node:assert/strict';
import test from 'node:test';
import { getBingoGame, setBingoProgress } from '../lib/teams.ts';

test('bingo database requests authorize the invite and isolate every read/write to its team', async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SECRET_KEY;
  const firstToken = '7463b192-3e39-4bee-8f14-c9bcda4d2632';
  const secondToken = '9358b292-3e39-4bee-8f14-c9bcda4d2632';
  const teamIds: Record<string, string> = { [firstToken]: 'first-team', [secondToken]: 'second-team' };
  const progress = new Map([
    ['first-team:10', false], ['first-team:20', false],
    ['second-team:10', false], ['second-team:20', false],
  ]);
  let queries = 0;
  let fail = false;
  let omitProgress = false;
  process.env.SUPABASE_URL = 'https://bingo-test.invalid';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_only';
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    assert.equal(url.hostname, 'bingo-test.invalid');
    assert.equal(init?.cache, 'no-store');
    queries++;
    if (fail) return Response.json({ message: 'Private upstream details' }, { status: 500 });
    if (url.pathname.endsWith('/teams')) {
      const filter = url.searchParams.get('access_token');
      const teamId = teamIds[filter?.slice(3) ?? ''];
      return Response.json(teamId ? [{ id: teamId, name: teamId === 'first-team' ? 'First crew' : 'Second crew' }] : []);
    }
    if (url.pathname.endsWith('/tasks')) {
      assert.equal(url.searchParams.get('order'), 'sort_order.asc');
      return Response.json([
        { id: 20, description: 'Find a mural', sort_order: 1 },
        { id: 10, description: 'Bonus: Find a celebrity (minimum 100K followers)', sort_order: 31 },
      ]);
    }
    assert.equal(url.pathname, '/rest/v1/progress');
    const teamId = url.searchParams.get('team_id')?.slice(3);
    assert.ok(teamId === 'first-team' || teamId === 'second-team');
    if (init?.method === 'PATCH') {
      const id = Number(url.searchParams.get('task_id')?.slice(3));
      const body = JSON.parse(String(init.body));
      assert.deepEqual(Object.keys(body), ['completed']);
      assert.equal(typeof body.completed, 'boolean');
      if (!progress.has(`${teamId}:${id}`)) return Response.json([]);
      progress.set(`${teamId}:${id}`, body.completed);
      return Response.json([{ task_id: id, completed: body.completed }]);
    }
    assert.equal(init?.method, 'GET');
    return Response.json(omitProgress ? [] : [10, 20].map((id) => ({
      task_id: id, completed: progress.get(`${teamId}:${id}`),
    })));
  };

  try {
    assert.equal(await getBingoGame('not-a-token'), null);
    assert.equal(await setBingoProgress('not-a-token', 10, true), null);
    assert.equal(queries, 0);
    const initial = await getBingoGame(firstToken);
    assert.equal(initial?.teamName, 'First crew');
    assert.deepEqual(initial?.tasks.map((task) => task.id), [20, 10]);
    assert.ok(initial?.tasks.every((task) => !task.completed));
    await setBingoProgress(firstToken, 10, true);
    await setBingoProgress(firstToken, 10, true);
    await setBingoProgress(secondToken, 20, true);
    assert.deepEqual([...progress.values()], [true, false, false, true]);
    await setBingoProgress(firstToken, 10, false);
    assert.deepEqual([...progress.values()], [false, false, false, true]);
    assert.equal((await getBingoGame(secondToken))?.tasks.find((task) => task.id === 20)?.completed, true);
    assert.equal(await setBingoProgress(firstToken, 999, true), null);
    assert.equal(await getBingoGame('00000000-0000-0000-0000-000000000000'), null);
    assert.equal(await setBingoProgress('00000000-0000-0000-0000-000000000000', 10, true), null);
    omitProgress = true;
    await assert.rejects(() => getBingoGame(firstToken), { message: 'Missing saved progress' });
    omitProgress = false;
    fail = true;
    await assert.rejects(() => setBingoProgress(firstToken, 10, true), { message: 'Could not load team' });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = originalKey;
  }
});

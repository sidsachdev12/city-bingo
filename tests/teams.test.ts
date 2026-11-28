import assert from 'node:assert/strict';
import test from 'node:test';
import { ConfigurationError, getSetup, renameTeams, resetGame } from '../lib/teams.ts';

test('server data flow loads setup, renames atomically, and scopes invite lookups', async () => {
  const previousFetch = globalThis.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  const teams = [
    { id: 'team-one', name: 'One', access_token: '7463b192-3e39-4bee-8f14-c9bcda4d2632' },
    { id: 'team-two', name: 'Two', access_token: '9358b292-3e39-4bee-8f14-c9bcda4d2632' },
  ];
  let rpcCalls = 0;
  let resetCalls = 0;
  let fail = false;
  process.env.SUPABASE_URL = 'https://bingo-test.invalid';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_only';
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    assert.equal(url.hostname, 'bingo-test.invalid');
    assert.equal(new Headers(init?.headers).get('apikey'), 'sb_secret_test_only');
    assert.equal(init?.cache, 'no-store');
    if (fail) return Response.json({ message: 'Private upstream failure' }, { status: 500 });
    if (url.pathname.endsWith('/rpc/reset_game')) {
      resetCalls++;
      assert.equal(init?.method, 'POST');
      teams[0].name = 'The Raccoon Cartel';
      teams[1].name = 'Unsupervised Behaviour';
      return Response.json(null);
    }
    if (url.pathname.endsWith('/rpc/set_team_names')) {
      rpcCalls++;
      const names = JSON.parse(String(init?.body));
      teams[0].name = names.first_name;
      teams[1].name = names.second_name;
      return Response.json(teams);
    }
    if (url.pathname.endsWith('/tasks')) {
      assert.equal(init?.method, 'HEAD');
      return new Response(null, { headers: { 'Content-Range': '0-30/31' } });
    }
    assert.equal(url.pathname, '/rest/v1/teams');
    const token = url.searchParams.get('access_token');
    if (token) {
      assert.equal(url.searchParams.get('select'), 'id,name');
      return Response.json(teams.filter((team) => `eq.${team.access_token}` === token)
        .map(({ id, name }) => ({ id, name })));
    }
    assert.equal(url.searchParams.get('order'), 'id.asc');
    return Response.json(teams);
  };

  try {
    const initial = await getSetup();
    assert.equal(initial.taskCount, 31);
    assert.deepEqual(initial.teams.map((team) => team.name), ['One', 'Two']);
    const renamed = await renameTeams(['Streetcar Squad', 'Raccoon Patrol']);
    assert.equal(rpcCalls, 1);
    assert.deepEqual(renamed.teams.map((team) => team.name), ['Streetcar Squad', 'Raccoon Patrol']);
    assert.deepEqual(renamed.teams.map((team) => team.accessToken), initial.teams.map((team) => team.accessToken));
    const fresh = await resetGame();
    assert.equal(resetCalls, 1);
    assert.deepEqual(fresh.teams.map((team) => team.name), ['The Raccoon Cartel', 'Unsupervised Behaviour']);
    assert.deepEqual(fresh.teams.map((team) => team.accessToken), initial.teams.map((team) => team.accessToken));
    assert.equal(fresh.taskCount, 31);

    fail = true;
    await assert.rejects(getSetup, { message: 'Could not load game setup' });
    await assert.rejects(() => renameTeams(['First', 'Second']), { message: 'Could not save team names' });
    await assert.rejects(resetGame, { message: 'Could not reset game' });
    delete process.env.SUPABASE_SECRET_KEY;
    await assert.rejects(getSetup, ConfigurationError);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = previousKey;
  }
});

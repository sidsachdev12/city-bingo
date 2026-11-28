import assert from 'node:assert/strict';
import test from 'node:test';
import { createResetHandler } from '../lib/reset-http.ts';
import { ConfigurationError, ResetDatabaseError } from '../lib/teams.ts';

const request = (value: unknown, origin = 'https://bingo.example') => new Request(
  'https://bingo.example/api/game/reset', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(value),
  });

test('platform reset requires an explicit confirmation and rejects cross-origin requests', async () => {
  let calls = 0;
  const setup = { teams: [{ name: 'The Raccoon Cartel' }, { name: 'Unsupervised Behaviour' }], taskCount: 31 };
  const reset = createResetHandler(async () => { calls++; return setup; });
  for (const value of [null, {}, { confirm: false }, { confirm: 1 }, { confirm: 'true' }]) {
    assert.equal((await reset(request(value))).status, 400);
  }
  assert.equal((await reset(request({ confirm: true }, 'https://other.example'))).status, 403);
  assert.equal((await reset(new Request('https://bingo.example/api/game/reset', {
    method: 'POST', body: '{broken',
  }))).status, 400);
  assert.equal(calls, 0);
  const response = await reset(request({ confirm: true }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), setup);
  assert.equal(calls, 1);
});

test('reset failures do not expose server details or falsely claim success', async () => {
  for (const [error, status] of [
    [new ConfigurationError('private configuration'), 503],
    [new Error('private database query'), 502],
  ] as const) {
    const reset = createResetHandler(async () => { throw error; });
    const response = await reset(request({ confirm: true }));
    assert.equal(response.status, status);
    assert.equal((await response.text()).includes('private'), false);
  }
});

test('unavailable reset RPC reports a database API setup error instead of an ambiguous 502', async () => {
  for (const code of ['PGRST202', '42883']) {
    const reset = createResetHandler(async () => { throw new ResetDatabaseError(code); });
    const response = await reset(request({ confirm: true }));
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'RESET_UNAVAILABLE');
    assert.match(body.error, /database API/);
  }
});

test('database diagnostics identify the filter requirement without retaining raw server text', () => {
  const error = new ResetDatabaseError('21000', 'UPDATE requires a WHERE clause');
  assert.equal(error.reason, 'FILTER_REQUIRED');
  assert.equal(error.message, 'Could not reset game');
});

test('the API-session filter failure gives an actionable update error', async () => {
  const reset = createResetHandler(async () => {
    throw new ResetDatabaseError('21000', 'UPDATE requires a WHERE clause');
  });
  const response = await reset(request({ confirm: true }));
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, 'RESET_UPDATE_REQUIRED');
  assert.match(body.error, /latest database update/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createResetHandler } from '../lib/reset-http.ts';
import { ConfigurationError } from '../lib/teams.ts';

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

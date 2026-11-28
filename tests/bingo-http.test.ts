import assert from 'node:assert/strict';
import test from 'node:test';
import { createBingoHandlers } from '../lib/bingo-http.ts';
import { ConfigurationError } from '../lib/teams.ts';

const token = '7463b192-3e39-4bee-8f14-c9bcda4d2632';
const game = { teamName: 'The Raccoon Cartel', tasks: [
  { id: 1, description: 'Find a mural', sortOrder: 1, completed: false },
] };
const request = (value: unknown, origin = 'https://bingo.example') => new Request(
  `https://bingo.example/api/team/${token}/progress`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(value),
  });

test('game handlers validate input, use the route token, and send uncached explicit values', async () => {
  const reads: string[] = [];
  const writes: unknown[] = [];
  const handlers = createBingoHandlers({
    getGame: async (value) => { reads.push(value); return game; },
    setProgress: async (...values) => {
      writes.push(values);
      return { taskId: values[1], completed: values[2] };
    },
  });
  const response = await handlers.read(token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), game);
  assert.deepEqual(reads, [token]);
  assert.equal((await handlers.read('not-a-token')).status, 404);
  assert.equal(reads.length, 1);

  for (const completed of [true, true, false]) {
    const result = await handlers.write(request({ taskId: 1, completed, teamId: 'attacker-selected-team' }), token);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await result.json(), { taskId: 1, completed });
  }
  assert.deepEqual(writes, [[token, 1, true], [token, 1, true], [token, 1, false]]);

  for (const value of [null, {}, { taskId: 1 }, { taskId: 1, completed: 'false' },
    { taskId: -1, completed: true }, { taskId: 1.5, completed: false },
    { taskId: 2147483648, completed: true }, { taskId: '1', completed: false }]) {
    assert.equal((await handlers.write(request(value), token)).status, 400);
  }
  assert.equal((await handlers.write(request({ taskId: 1, completed: true }, 'https://other.example'), token)).status, 403);
  assert.equal((await handlers.write(request({ taskId: 1, completed: true }), 'bad-token')).status, 404);
  const malformed = new Request(`https://bingo.example/api/team/${token}/progress`, {
    method: 'PATCH', body: '{broken',
  });
  assert.equal((await handlers.write(malformed, token)).status, 400);
  assert.equal(writes.length, 3);
});

test('unknown resources and upstream failures give safe errors', async () => {
  const missing = createBingoHandlers({ getGame: async () => null, setProgress: async () => null });
  assert.equal((await missing.read(token)).status, 404);
  assert.equal((await missing.write(request({ taskId: 999, completed: true }), token)).status, 404);

  for (const [error, expectedStatus] of [
    [new ConfigurationError('private configuration details'), 503],
    [new Error('private database query'), 502],
  ] as const) {
    const failing = createBingoHandlers({
      getGame: async () => { throw error; }, setProgress: async () => { throw error; },
    });
    for (const response of [await failing.read(token), await failing.write(request({ taskId: 1, completed: true }), token)]) {
      assert.equal(response.status, expectedStatus);
      assert.equal((await response.text()).includes('private'), false);
    }
  }
});

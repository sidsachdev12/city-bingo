import assert from 'node:assert/strict';
import test from 'node:test';
import { BingoClient } from '../lib/bingo-client.ts';
import type { BingoGame } from '../lib/bingo-types.ts';

const game = (first = false, second = false, teamName = 'The Raccoon Cartel'): BingoGame => ({
  teamName,
  tasks: [
    { id: 1, sortOrder: 1, description: 'First challenge', completed: first },
    { id: 2, sortOrder: 2, description: 'Second challenge', completed: second },
  ],
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('browser fetch keeps its global receiver for polling and checkbox saves', async () => {
  let completed = false;
  let calls = 0;
  const browserFetch: typeof fetch = async function (this: unknown, _input, init) {
    // Browser native fetch rejects an incompatible receiver. Arrow-function
    // mocks and Node's fetch do not reproduce that browser constraint.
    if (this !== globalThis) throw new TypeError('Illegal invocation');
    calls++;
    if (init?.method === 'PATCH') {
      completed = JSON.parse(String(init.body)).completed;
      return Response.json({ taskId: 1, completed });
    }
    return Response.json(game(completed));
  };
  const client = new BingoClient(game(), 'token', browserFetch);
  try {
    await client.refresh();
    assert.equal(client.getSnapshot().syncError, '');
    assert.equal(calls, 1);
    await client.setCompleted(1, true);
    assert.equal(client.getSnapshot().saveError, '');
    assert.equal(client.getSnapshot().game.tasks[0].completed, true);
    assert.equal(calls, 3);
  } finally { client.dispose(); }
});

test('a stale poll cannot undo an acknowledged write and queued refreshes do not overlap', async () => {
  const oldPoll = deferred<Response>();
  let reads = 0;
  let activeReads = 0;
  let maxReads = 0;
  const client = new BingoClient(game(), 'token', async (_input, init) => {
    assert.equal(init?.cache, 'no-store');
    if (init?.method === 'PATCH') return Response.json({ taskId: 1, completed: true });
    reads++;
    activeReads++;
    maxReads = Math.max(maxReads, activeReads);
    const response = reads === 1 ? await oldPoll.promise : Response.json(game(true));
    activeReads--;
    return response;
  });
  try {
    const polling = client.refresh();
    const writing = client.setCompleted(1, true);
    await tick();
    assert.equal(client.getSnapshot().game.tasks[0].completed, true);
    assert.equal(reads, 1);
    const afterAck: boolean[] = [];
    client.subscribe(() => afterAck.push(client.getSnapshot().game.tasks[0].completed));
    oldPoll.resolve(Response.json(game(false)));
    await Promise.all([polling, writing]);
    assert.equal(maxReads, 1);
    assert.equal(reads, 2);
    assert.ok(afterAck.every(Boolean));
  } finally { client.dispose(); }
});

test('polling during an outstanding save keeps its optimistic checkmark', async () => {
  const save = deferred<Response>();
  let acknowledged = false;
  const client = new BingoClient(game(), 'token', async (_input, init) => {
    if (init?.method === 'PATCH') return save.promise;
    return Response.json(game(acknowledged));
  });
  try {
    const writing = client.setCompleted(1, true);
    await client.refresh();
    assert.equal(client.getSnapshot().game.tasks[0].completed, true);
    assert.deepEqual(client.getSnapshot().pendingIds, [1]);
    acknowledged = true;
    save.resolve(Response.json({ taskId: 1, completed: true }));
    await writing;
    assert.equal(client.getSnapshot().game.tasks[0].completed, true);
    assert.deepEqual(client.getSnapshot().pendingIds, []);
  } finally { client.dispose(); }
});

test('different tasks save concurrently while repeated input on a pending task is ignored', async () => {
  const saves = [deferred<Response>(), deferred<Response>()];
  const saved = [false, false];
  const writes: unknown[] = [];
  const client = new BingoClient(game(), 'token', async (input, init) => {
    if (init?.method === 'PATCH') {
      assert.equal(input, '/api/team/token/progress');
      const body = JSON.parse(String(init.body));
      writes.push(body);
      return saves[body.taskId - 1].promise;
    }
    return Response.json(game(saved[0], saved[1]));
  });
  try {
    const first = client.setCompleted(1, true);
    const second = client.setCompleted(2, true);
    await client.setCompleted(1, false);
    assert.deepEqual(writes, [{ taskId: 1, completed: true }, { taskId: 2, completed: true }]);
    assert.deepEqual(client.getSnapshot().game.tasks.map((task) => task.completed), [true, true]);
    saved[1] = true;
    saves[1].resolve(Response.json({ taskId: 2, completed: true }));
    await tick();
    assert.deepEqual(client.getSnapshot().pendingIds, [1]);
    assert.equal(client.getSnapshot().game.tasks[0].completed, true);
    saved[0] = true;
    saves[0].resolve(Response.json({ taskId: 1, completed: true }));
    await Promise.all([first, second]);
    assert.deepEqual(client.getSnapshot().game.tasks.map((task) => task.completed), [true, true]);
    assert.deepEqual(client.getSnapshot().pendingIds, []);
  } finally { client.dispose(); }
});

test('a failed write reverts and reconciles server state without claiming it saved', async () => {
  const save = deferred<Response>();
  const client = new BingoClient(game(), 'token', async (_input, init) => {
    if (init?.method === 'PATCH') return save.promise;
    // A teammate completed the second task while this phone was saving.
    return Response.json(game(false, true));
  });
  try {
    const writing = client.setCompleted(1, true);
    assert.equal(client.getSnapshot().game.tasks[0].completed, true);
    save.reject(new Error('offline'));
    await writing;
    assert.deepEqual(client.getSnapshot().game.tasks.map((task) => task.completed), [false, true]);
    assert.match(client.getSnapshot().saveError, /Couldn’t save/);
    assert.deepEqual(client.getSnapshot().pendingIds, []);
    await client.retry();
    assert.equal(client.getSnapshot().saveError, '');
  } finally { client.dispose(); }
});

test('teammate refresh updates names/checkmarks and transient failures retain loaded tasks', async () => {
  let failed = true;
  const client = new BingoClient(game(), 'token', async () => failed
    ? Response.json({ error: 'unavailable' }, { status: 502 })
    : Response.json(game(true, true, 'New Crew Name')));
  try {
    await client.refresh();
    assert.equal(client.getSnapshot().game.teamName, 'The Raccoon Cartel');
    assert.equal(client.getSnapshot().game.tasks.length, 2);
    assert.match(client.getSnapshot().syncError, /Couldn’t refresh/);
    failed = false;
    await client.refresh();
    assert.equal(client.getSnapshot().game.teamName, 'New Crew Name');
    assert.deepEqual(client.getSnapshot().game.tasks.map((task) => task.completed), [true, true]);
    assert.equal(client.getSnapshot().syncError, '');
  } finally { client.dispose(); }
});

test('invalid invites stop subsequent polling and editing', async () => {
  let calls = 0;
  const client = new BingoClient(game(), 'token', async () => {
    calls++;
    return Response.json({ error: 'not found' }, { status: 404 });
  });
  try {
    await client.refresh();
    await client.refresh();
    await client.setCompleted(1, true);
    assert.equal(calls, 1);
    assert.equal(client.getSnapshot().invalidInvite, true);
  } finally { client.dispose(); }
});

test('hidden state stops reads and disposal aborts outstanding requests', async () => {
  const request = deferred<Response>();
  let signal: AbortSignal | null | undefined;
  let calls = 0;
  const client = new BingoClient(game(), 'token', async (_input, init) => {
    calls++;
    signal = init?.signal;
    return request.promise;
  });
  client.setActive(false);
  await client.refresh();
  assert.equal(calls, 0);
  client.setActive(true);
  const polling = client.refresh();
  client.dispose();
  assert.equal(signal?.aborted, true);
  request.resolve(Response.json(game(true)));
  await polling;
  assert.equal(client.getSnapshot().game.tasks[0].completed, false);
});

test('disposal can still abort a stalled JSON body after response headers arrive', async () => {
  for (const saving of [false, true]) {
    let signal: AbortSignal | null | undefined;
    let calls = 0;
    const client = new BingoClient(game(), 'token', async (_input, init) => {
      calls++;
      signal = init?.signal;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          // Headers arrive, but the response body never finishes.
          controller.enqueue(new TextEncoder().encode('{"partial":'));
          signal?.addEventListener('abort', () => {
            controller.error(new DOMException('Aborted', 'AbortError'));
          }, { once: true });
        },
      });
      return new Response(stream, { headers: { 'Content-Type': 'application/json' } });
    });
    const work = saving ? client.setCompleted(1, true) : client.refresh();
    await tick();
    assert.equal(signal?.aborted, false);
    client.dispose();
    assert.equal(signal?.aborted, true);
    await work;
    assert.equal(calls, 1);
  }
});

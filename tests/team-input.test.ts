import assert from 'node:assert/strict';
import test from 'node:test';
import { isTeamToken, parseTeamNames, TeamInputError } from '../lib/team-input.ts';

test('two team names are trimmed and retain their input order', () => {
  assert.deepEqual(parseTeamNames({ names: [' Raccoon Patrol ', 'Streetcar Squad'] }),
    ['Raccoon Patrol', 'Streetcar Squad']);
});

test('reject malformed input, empty names, duplicates, and excessive length', () => {
  for (const input of [null, [], {}, { names: [] }, { names: ['One'] },
    { names: ['One', 'Two', 'Three'] }, { names: ['One', 2] },
    { names: ['  ', 'Two'] }, { names: ['One', ''] },
    { names: ['Same', ' Same '] }, { names: ['x'.repeat(41), 'Two'] }]) {
    assert.throws(() => parseTeamNames(input), TeamInputError);
  }
  assert.equal(parseTeamNames({ names: ['x'.repeat(40), 'Two'] })[0].length, 40);
});

test('invite lookup accepts UUIDs and rejects malformed tokens before querying', () => {
  assert.equal(isTeamToken('7463b192-3e39-4bee-8f14-c9bcda4d2632'), true);
  for (const token of ['team-a', '', "' or true --", '7463b192-3e39-4bee-8f14-c9bcda4d2632extra']) {
    assert.equal(isTeamToken(token), false);
  }
});

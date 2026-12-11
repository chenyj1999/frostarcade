import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../src/logic/rng.js';

function sequence(seed) {
  const rng = createRng(seed);
  return Array.from({ length: 1000 }, () => rng.float());
}

test('RN1 same seed reproduces the sequence', () => {
  assert.deepEqual(sequence(42), sequence(42));
});

test('RN2 different seeds produce different sequences', () => {
  assert.notDeepEqual(sequence(42), sequence(43));
});

test('RN3 float is in [0, 1)', () => {
  assert.ok(sequence(0).every(value => value >= 0 && value < 1));
});

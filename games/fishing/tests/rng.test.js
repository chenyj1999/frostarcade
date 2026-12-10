import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../src/logic/rng.js';

const samples = seed => Array.from({ length: 100 }, createRng(seed));

test('same seeds reproduce the first 100 values and different seeds diverge', () => {
  assert.deepEqual(samples(174), samples(174));
  assert.notDeepEqual(samples(174), samples(175));
});

test('random values stay in the half-open unit interval', () => {
  const rng = createRng(0);
  for (let i = 0; i < 10_000; i += 1) {
    const value = rng();
    assert.ok(value >= 0 && value < 1);
  }
});


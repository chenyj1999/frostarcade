import assert from 'node:assert/strict';
import test from 'node:test';
import { comboMultiplier, fishScore } from '../src/logic/scoring.js';

test('combo starts at one and caps at a 50% bonus', () => {
  for (const [combo, expected] of [[0, 1], [3, 1.3], [99, 1.5]]) {
    assert.ok(Math.abs(comboMultiplier(combo) - expected) < 1e-9);
  }
});

test('fish scores apply depth and combo bonuses and round to integers', () => {
  assert.equal(fishScore(10, 0, 0), 10);
  assert.equal(fishScore(10, 100, 0), 15);
  assert.equal(fishScore(10, 0, 5), 15);
  assert.equal(fishScore(35, 50, 1), 48);
});


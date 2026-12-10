import assert from 'node:assert/strict';
import test from 'node:test';
import {
  capacityForLevel, createProfile, startDepthForLevel, tryUpgrade, upgradeCost,
} from '../src/logic/upgrades.js';

test('equipment effects at the minimum and maximum levels', () => {
  assert.equal(capacityForLevel(1), 2);
  assert.equal(capacityForLevel(10), 11);
  assert.equal(startDepthForLevel(1), 0);
  assert.equal(startDepthForLevel(10), 135);
});

test('upgrade cost uses the current level and rounds to a whole token', () => {
  assert.deepEqual([1, 2, 3].map(upgradeCost), [15, 75, 113]);
});

test('both equipment purchases debit tokens and leave the original untouched', () => {
  const original = Object.freeze({ ...createProfile(), tokens: 15 });
  for (const [kind, levelKey] of [['hook', 'hookLevel'], ['sinker', 'sinkerLevel']]) {
    const attempt = tryUpgrade(original, kind);
    assert.equal(attempt.ok, true);
    assert.notEqual(attempt.profile, original);
    assert.deepEqual(attempt.profile, { ...createProfile(), [levelKey]: 2 });
  }
  assert.deepEqual(original, { ...createProfile(), tokens: 15 });
});

test('an unaffordable upgrade returns noTokens and an unmodified copy', () => {
  const profile = { ...createProfile(), tokens: 14 };
  const attempt = tryUpgrade(profile, 'hook');
  assert.notEqual(attempt.profile, profile);
  assert.deepEqual(attempt, { profile, ok: false, reason: 'noTokens' });
});

test('maxLevel takes precedence regardless of tokens', () => {
  for (const tokens of [0, 10_000]) {
    const profile = { ...createProfile(), tokens, sinkerLevel: 10 };
    assert.deepEqual(tryUpgrade(profile, 'sinker'), { profile, ok: false, reason: 'maxLevel' });
  }
});


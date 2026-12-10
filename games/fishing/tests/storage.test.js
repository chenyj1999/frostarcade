import assert from 'node:assert/strict';
import test from 'node:test';
import { createProfile } from '../src/logic/upgrades.js';
import { loadProfile, sanitizeProfile, saveProfile, STORAGE_KEY } from '../src/storage.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}

test('empty storage loads the default profile', () => {
  assert.deepEqual(loadProfile(memoryStorage()), createProfile());
});

test('profile round-trips through the specified storage key', () => {
  const storage = memoryStorage();
  const profile = { tokens: 87, bestScore: 689, hookLevel: 4, sinkerLevel: 2, unlockedStage: 3 };
  saveProfile(storage, profile);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), profile);
  assert.deepEqual(loadProfile(storage), profile);
});

test('malformed JSON and non-record values load defaults safely', () => {
  for (const value of ['{broken', 'true', '42', 'null', '[]', '"record"']) {
    assert.deepEqual(loadProfile({ getItem: () => value }), createProfile());
  }
});

test('wrong types and nonfinite numbers use defaults and finite numbers are clamped', () => {
  const raw = { tokens: '99', bestScore: NaN, hookLevel: -4, sinkerLevel: 99 };
  assert.deepEqual(sanitizeProfile(raw), { ...createProfile(), sinkerLevel: 10 });
  assert.deepEqual(sanitizeProfile({ tokens: -10, bestScore: Infinity, hookLevel: 2.9 }), {
    ...createProfile(), hookLevel: 2,
  });
  const storage = { getItem: () => '{"tokens":-12,"bestScore":"5","hookLevel":13,"sinkerLevel":3.8}' };
  assert.deepEqual(loadProfile(storage), { ...createProfile(), hookLevel: 10, sinkerLevel: 3 });
});

test('existing saves retain their equipment, and campaign progress defaults and clamps', () => {
  const legacy = { tokens: 27, bestScore: 30, hookLevel: 3, sinkerLevel: 2 };
  assert.deepEqual(loadProfile({ getItem: () => JSON.stringify(legacy) }), { ...legacy, unlockedStage: 1 });
  assert.equal(sanitizeProfile({ unlockedStage: 100 }).unlockedStage, 100);
  assert.equal(sanitizeProfile({ unlockedStage: -1 }).unlockedStage, 1);
});

test('unavailable or throwing storage cannot break load or save', () => {
  const denied = () => { throw new Error('storage denied'); };
  const storage = { getItem: denied, setItem: denied };
  assert.deepEqual(loadProfile(storage), createProfile());
  assert.deepEqual(loadProfile(), createProfile());
  assert.doesNotThrow(() => saveProfile(storage, createProfile()));
  assert.doesNotThrow(() => saveProfile(undefined, createProfile()));
});


import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LEGACY_SAVE_KEY, LEGACY_SOUND_KEY, SAVE_KEY, SAVE_LIMITS } from '../src/logic/config.js';
import { LEGACY_STEP_ORDER } from '../src/logic/ladder.js';
import { freshSave, migrateLegacy, persistSave, readSave, validateSave } from '../src/logic/save.js';

function storage(entries = []) {
  const values = new Map(entries);
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
const readLegacy = value => readSave(storage([[LEGACY_SAVE_KEY, JSON.stringify(value)]]));

test('SV1 all three v1 fixtures retain stock and abilities', async () => {
  for (const name of ['opening', 'middle', 'endless']) {
    const raw = await readFile(new URL(`fixtures/save-v1-${name}.json`, import.meta.url), 'utf8');
    const v1 = JSON.parse(raw);
    const migrated = readLegacy(v1);
    assert.ok(migrated.stock >= v1.stock);
    assert.deepEqual(migrated.upgrades, v1.up);
  }
});
test('SV2 positional IDs stay linked to the original order', () => {
  assert.deepEqual(readLegacy({ stepN: 2 }).steps, ['cabin1', 'east_forest']);
});
test('SV3 partial payment completes the original step and returns all excess', () => {
  const save = readLegacy({ stepN: 2, paid: 89, stock: 3.25 });
  assert.deepEqual(save.steps, ['cabin1', 'east_forest', 'workbench']);
  assert.equal(save.stock, 67.25);
  assert.equal(save.partialPay.workbench, undefined);
  assert.equal(readLegacy({ stepN: 1, paid: 4 }).partialPay.east_forest, 4);
});
test('SV4 corrupt, invalid numbers and unknown versions fall back to fresh', () => {
  for (const raw of ['{', '{"ver":7}', '{"stock":"invalid"}', '{"stock":1e999}']) {
    assert.deepEqual(readSave(storage([[LEGACY_SAVE_KEY, raw]])), freshSave());
  }
  assert.deepEqual(readSave(storage([[SAVE_KEY, '{"ver":3}']])), freshSave());
});
test('SV5 out of range legacy indexes clamp and preserve wood', () => {
  const save = readLegacy({ stepN: 99999, stock: 25, paid: 14 });
  assert.equal(save.steps.length, LEGACY_STEP_ORDER.length + SAVE_LIMITS.endlessSteps);
  assert.equal(save.stock, 39);
});
test('SV6 migration writes v2 and preserves exact v1 text', () => {
  const raw = ' { "stepN": 1, "stock": 12 } ';
  const local = storage([[LEGACY_SAVE_KEY, raw]]);
  assert.equal(readSave(local).ver, 2);
  assert.equal(local.getItem(LEGACY_SAVE_KEY), raw);
  assert.equal(JSON.parse(local.getItem(SAVE_KEY)).stock, 12);
});
test('SV7 canonical v2 save round trips with equal inventory, progress, and preferences', () => {
  const local = storage();
  const expected = { ...freshSave(), stock: 92.5, carry: 4, steps: ['cabin1'], partialPay: { workbench: 9 } };
  persistSave(local, expected);
  assert.deepEqual(readSave(local), expected);
});
test('SV8 old sound key is the preference fallback', () => {
  assert.equal(readSave(storage([[LEGACY_SOUND_KEY, '0']])).prefs.sound, false);
});
test('SV9 stored levels and negative amounts clamp', () => {
  const save = migrateLegacy({ stock: -4, stepN: -4, paid: -4, up: { bag: 1e30, swing: -4 } });
  assert.equal(save.stock, 0);
  assert.deepEqual(save.steps, []);
  assert.equal(save.upgrades.bag, SAVE_LIMITS.maxLevel);
  assert.equal(save.upgrades.swing, 0);
});
test('SV10 storage errors cannot stop loading or saving', () => {
  const fail = () => { throw Error('Unavailable'); };
  assert.deepEqual(readSave({ getItem: fail }), freshSave());
  assert.doesNotThrow(() => persistSave({ setItem: fail }, freshSave()));
});
test('SV11 missing v2 logging tools default to the first tool and levels clamp to five stages',()=>{
  const base=freshSave();delete base.tools;
  assert.equal(validateSave(base).tools.logging,0);
  assert.equal(validateSave({...base,tools:{logging:99}}).tools.logging,4);
});

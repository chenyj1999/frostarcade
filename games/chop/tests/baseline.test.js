import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  BUILD, CELL, CHOP_INTERVAL_BASE, ENDLESS_REGIONS, FOREST, LOG, MAX_TENTS, PARTICLES, PLAYER,
  TIMING, TREE_TYPES, UPGRADE, VIEW, WORKER
} from '../src/logic/config.js';
import { LEGACY_STEP_ORDER } from '../src/logic/ladder.js';

// Machine-readable expectations taken from analysis/chop/constants.baseline.csv.
test('P0 audited world and rendering defaults', () => {
  assert.deepEqual([CELL, ENDLESS_REGIONS, MAX_TENTS], [480, 120, 8]);
  assert.deepEqual([VIEW.tile, VIEW.dpr, VIEW.follow], [120, 2, 8]);
  assert.deepEqual([VIEW.referenceHeight, VIEW.scaleMin, VIEW.scaleMax], [640, 0.7, 1.8]);
  assert.deepEqual([FOREST.attempts, FOREST.edge, FOREST.reservedGap], [500, 34, 58]);
  assert.deepEqual(FOREST.weights, [[.85,.15,0],[.5,.45,.05],[.25,.5,.25],[.1,.4,.5]]);
  assert.deepEqual(Object.values(TREE_TYPES).map(tree => [tree.hp, tree.resp, tree.r]),
    [[3,20,11],[6,24,14],[10,30,18]]);
  assert.deepEqual([LOG.cap, LOG.life], [140, 90]);
});

test('P0 audited economy and timing defaults', () => {
  assert.deepEqual([PLAYER.bag, PLAYER.bagPerLevel, PLAYER.speed, PLAYER.speedPerLevel, PLAYER.speedCap], [10,5,140,.08,3]);
  assert.deepEqual([CHOP_INTERVAL_BASE, PLAYER.swingMin, PLAYER.swingPerLevel, PLAYER.radius, PLAYER.chopExtra], [.6,.15,.9,9,16]);
  assert.deepEqual([WORKER.speed, WORKER.cap, WORKER.firstSwing, WORKER.swing, WORKER.collect], [95,6,.2,.9,.9]);
  assert.deepEqual([PLAYER.pickup, WORKER.pickup, PLAYER.unload, WORKER.unload], [72,52,62,66]);
  assert.deepEqual([LOG.pickupSpeed, LOG.pickupAcceleration, LOG.unloadFlight], [160,700,.28]);
  assert.deepEqual([BUILD.radius, BUILD.paymentInterval, BUILD.paymentDivisor, BUILD.paymentFlight], [46,.04,28,.22]);
  assert.deepEqual([UPGRADE.costMultiplier, UPGRADE.levelCap, UPGRADE.panelRadius], [1.6,5,56]);
  assert.deepEqual([TIMING.frameMax, TIMING.autosave, TIMING.toastMs], [.05,5,3600]);
  assert.equal(PARTICLES.maxTexts, 41);
});

test('P0 v1 fixture progress maps to the audited fixed order', async () => {
  assert.deepEqual(LEGACY_STEP_ORDER, [
    'cabin1', 'east_forest', 'workbench', 'cabin2', 'north_forest',
    'sawmill', 'cabin3', 'cabin4', 'campfire'
  ]);
  for (const [name, stepN] of [['opening', 0], ['middle', 3], ['endless', 16]]) {
    const fixture = JSON.parse(await readFile(new URL(`fixtures/save-v1-${name}.json`, import.meta.url)));
    assert.equal(fixture.stepN, stepN);
    assert.ok(fixture.stock > 0 && fixture.paid > 0);
    assert.deepEqual(Object.keys(fixture.up), ['bag', 'swing', 'move', 'wk']);
  }
});

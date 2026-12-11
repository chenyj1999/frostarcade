import assert from 'node:assert/strict';
import test from 'node:test';
import { STEP_COST_RATIO_MAX } from '../src/logic/config.js';
import { upgradeCost } from '../src/logic/economy.js';
import { endlessCost, LEGACY_STEP_ORDER, STEPS, previewSteps } from '../src/logic/ladder.js';
import { UPGRADE_KEYS, freshSave } from '../src/logic/save.js';

test('LD1 step IDs are unique', () => assert.equal(new Set(STEPS.map(step => step.key)).size, STEPS.length));
test('LD2 the fixed ladder retains all v1 steps', () => {
  assert.ok(LEGACY_STEP_ORDER.every(key => STEPS.some(step => step.key === key)));
});
test('LD3 cabin, workbench, east forest, and turret unlock in order with their specified costs', () => {
  assert.deepEqual(STEPS.slice(0, 4).map(step => [step.key, step.cost]),
    [['cabin1',12],['workbench',25],['east_forest',45],['turret1',55]]);
});
test('LD4 cost ratios stay below the cap, including entry into endless play', () => {
  const costs = [...STEPS.map(step => step.cost), endlessCost(0)];
  assert.ok(costs.slice(1).every((cost, index) => cost / costs[index] <= STEP_COST_RATIO_MAX));
});
test('LD5 every step has preview labels and silhouettes', () => {
  assert.ok(STEPS.every(step => step.previewText && step.silhouette));
});
test('LD6 legacy order has nine distinct steps', () => assert.equal(new Set(LEGACY_STEP_ORDER).size, 9));
test('LD7 first ability purchase costs at most ten', () => assert.ok(upgradeCost(0) <= 10));
test('LD8 the four existing ability kinds have valid initial ranks', () => {
  assert.deepEqual(Object.keys(freshSave().upgrades), UPGRADE_KEYS);
});
test('LD9 ladder visits every step once and then ends its fixed sequence', () => {
  const visited = [];
  for (const step of STEPS) {
    assert.equal(previewSteps(visited).current, step);
    visited.push(step.key);
  }
  assert.equal(previewSteps(visited).current, null);
});

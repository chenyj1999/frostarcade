import assert from 'node:assert/strict';
import test from 'node:test';
import { pickGuideTarget } from '../src/logic/guide.js';

const state = { player: { x: 0, y: 0, carry: 0, res: 0 }, balance: 0, remaining: 12, capacity: 10,
  warehouse: { x: 60, y: 60 }, build: { x: 20, y: 20 }, idle: 0,
  trees: [{ x: 8, y: 0, alive: true }] };
const target = changes => pickGuideTarget({ ...state, ...changes });
const carried = carry => ({ ...state.player, carry });

test('GD1 nearest live tree while the bag has space', () => {
  assert.deepEqual(target(), { kind: 'tree', x: 8, y: 0 });
});
test('GD2 warehouse when full and construction is unaffordable', () => {
  assert.equal(target({ player: carried(10) }).kind, 'warehouse');
});
test('GD3 affordable construction is first with no room left in the bag', () => {
  assert.equal(target({ player: carried(10), balance: 12 }).kind, 'build');
});
test('GD4 affordable construction with an empty bag', () => {
  assert.equal(target({ balance: 12 }).kind, 'build');
});
test('GD5 no pickup for at least eight seconds and no live tree nearby', () => {
  const trees = [{ x: 151, y: 0, alive: true }];
  assert.equal(target({ trees, idle: 8, player: carried(3) }).kind, 'warehouse');
  assert.equal(target({ trees, idle: 7, player: carried(3) }).kind, 'tree');
});
test('GD6 gold outranks trees and yields to building or unloading', () => {
  const trees = [...state.trees, { x: 130, y: 0, alive: true, golden: true }];
  assert.equal(target({ trees }).kind, 'golden');
  assert.equal(target({ trees, balance: 12 }).kind, 'build');
  assert.equal(target({ trees, player: carried(10) }).kind, 'warehouse');
});
test('GD7 no valid goal is null', () => {
  assert.equal(target({ trees: [] }), null);
});
test('GD8 invalid coordinates cannot produce a marker', () => {
  assert.equal(target({ trees: [{ x: NaN, y: 0, alive: true }] }), null);
  for (const guide of [target(), target({ balance: 12 }), target({ player: carried(10) })]) {
    assert.ok(Number.isFinite(guide.x) && Number.isFinite(guide.y));
  }
});

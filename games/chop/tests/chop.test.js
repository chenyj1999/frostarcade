import assert from 'node:assert/strict';
import test from 'node:test';
import { CHOP_INTERVAL_BASE } from '../src/logic/config.js';
import { attackFacing, damageTarget, nearestInReach, swingSpeed, tickSwing } from '../src/logic/chop.js';

const player = { x: 0, y: 0, face: 1, moving: true };
const tree = (x, alive = true) => ({ x, y: 0, r: 11, hp: 3, alive });

test('CH1 a moving player attacks the nearest live tree in reach', () => {
  const nearest = tree(8);
  const target = nearestInReach(player, [tree(2, false), tree(24), nearest]);
  assert.equal(target, nearest);
  assert.equal(tickSwing(0, 1 / 30, CHOP_INTERVAL_BASE, true, target).hit, true);
});
test('CH2 a dead tree or a tree outside reach cannot be attacked', () => {
  assert.equal(nearestInReach(player, [tree(1, false), tree(34)]), null);
  assert.deepEqual(tickSwing(0, 1 / 30, CHOP_INTERVAL_BASE, true, null), { hit: false, cooldown: 0 });
});
test('CH3 default moving and stationary rates produce identical swings over time', () => {
  function schedule(moving) {
    const hits = [];
    let cooldown = 0;
    for (let frame = 0; frame < 60; frame++) {
      const swing = tickSwing(cooldown, 1 / 30, CHOP_INTERVAL_BASE, moving(frame), tree(12));
      cooldown = swing.cooldown;
      if (swing.hit) hits.push(frame);
    }
    return hits;
  }
  assert.deepEqual(schedule(frame => frame % 2 === 0), [0, 18, 36, 54]);
  assert.deepEqual(schedule(() => true), schedule(() => false));
});
test('CH4 cooldown persists when moving to a different tree', () => {
  const first = tickSwing(0, .05, CHOP_INTERVAL_BASE, true, tree(10));
  const between = tickSwing(first.cooldown, .05, CHOP_INTERVAL_BASE, true, null);
  assert.equal(tickSwing(between.cooldown, .05, CHOP_INTERVAL_BASE, false, tree(-10)).hit, false);
});
test('CH5 moving body and axe can point in different directions', () => {
  assert.deepEqual(attackFacing(player, tree(-12)), { face: 1, axe: -1 });
  assert.deepEqual(attackFacing({ ...player, moving: false }, tree(-12)), { face: -1, axe: -1 });
});
test('CH6 movement speed stays unchanged by default and honors the swing setting', () => {
  assert.equal(swingSpeed(140, .18), 140);
  assert.equal(swingSpeed(140, .18, .75), 105);
  assert.equal(swingSpeed(140, 0, .75), 140);
});
test('CH7 moving cooldown rate can be tuned independently', () => {
  assert.equal(tickSwing(.1, .05, .6, true, tree(8), .5).hit, false);
  assert.equal(tickSwing(.05, .05, .6, false, tree(8), .5).hit, true);
  assert.equal(tickSwing(.05, .05, .6, true, tree(8), 1.25).hit, true);
});
test('CH8 damage sticks to its own tree after switching targets', () => {
  const first = tree(10), second = tree(-10);
  damageTarget(nearestInReach(player, [first, second]));
  damageTarget(nearestInReach({ ...player, x: -8 }, [first, second]));
  assert.deepEqual([first.hp, second.hp], [2, 2]);
  damageTarget(nearestInReach({ ...player, x: 8 }, [first, second]));
  assert.deepEqual([first.hp, second.hp], [1, 2]);
});
test('CH9 explicit damage is bounded at zero and the default remains one',()=>{
  const target=tree(3);assert.equal(damageTarget(target),false);assert.equal(target.hp,2);
  assert.equal(damageTarget(target,4),true);assert.equal(target.hp,0);
  assert.equal(damageTarget(target,4),true);assert.equal(target.hp,0);
});

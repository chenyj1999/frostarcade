import assert from 'node:assert/strict';
import test from 'node:test';
import { CHOP_INTERVAL_BASE, LOGGING_TOOLS, PLAYER, TREE_TYPES } from '../src/logic/config.js';
import { bagCapacity, movementSpeed, purchaseLoggingTool, swingInterval, treeStats, workerEfficiency, yieldOnFell } from '../src/logic/economy.js';
import { freshSave } from '../src/logic/save.js';

test('EC1 swing interval is monotone and bounded', () => {
  for (let i = 1; i < 120; i++) {
    assert.ok(swingInterval(i) <= swingInterval(i - 1) && swingInterval(i) >= PLAYER.swingMin);
  }
});
test('EC2 first interval multiplier and later per-level multiplier', () => {
  assert.equal(swingInterval(1), CHOP_INTERVAL_BASE * .75);
  assert.equal(swingInterval(2), swingInterval(1) * .9);
});
test('EC3 tree HP and yield use configured values', () => {
  for (const type of Object.keys(TREE_TYPES)) assert.deepEqual(treeStats(type), TREE_TYPES[type]);
});
test('EC4 yield multiplier scales all logs', () => {
  assert.equal(yieldOnFell(treeStats('mid'), 2), treeStats('mid').yield * 2);
});
test('EC5 bag gains five slots on first upgrade', () => {
  assert.equal(bagCapacity(1) - bagCapacity(0), 5);
});
test('EC6 invalid ranks clamp and first movement and worker effects are visible', () => {
  assert.equal(swingInterval(-4), swingInterval(0));
  assert.equal(movementSpeed(Infinity), movementSpeed(0));
  assert.ok(Math.abs(movementSpeed(1) / movementSpeed(0) - 1.15) < 1e-10);
  assert.equal(workerEfficiency(1), 1.30);
});
test('EC7 five logging tools match their damage table and preserve the swing cadence', () => {
  assert.deepEqual(LOGGING_TOOLS.map(tool=>tool.damage),[1,2,3,4,5]);
  assert.deepEqual(Object.keys(TREE_TYPES).map(kind=>LOGGING_TOOLS.map(tool=>Math.ceil(TREE_TYPES[kind].hp/tool.damage))),[[3,2,1,1,1],[6,3,2,2,2],[10,5,4,3,2]]);
  assert.equal(CHOP_INTERVAL_BASE,.6);
});
test('EC8 logging purchases are sequential, unlock-gated, atomic, and charge exact prices',()=>{
  let save={...freshSave(),stock:236,steps:['turret1','north_forest','sawmill','campfire']};
  const unlocked={turret:true,north:true,saw:true,campfire:true};
  const costs=[18,38,60,120];
  for(let index=0;index<costs.length;index++){
    const result=purchaseLoggingTool(save,unlocked);
    assert.equal(result.ok,true);assert.equal(result.level,index+1);assert.equal(result.cost,costs[index]);
    assert.equal(result.save.stock,save.stock-costs[index]);assert.equal(result.save.tools.logging,index+1);
    save=result.save;
  }
  assert.equal(purchaseLoggingTool(save,unlocked).reason,'maxed');
  const poor={...freshSave(),stock:17};
  assert.equal(purchaseLoggingTool(poor,{turret:true}).reason,'funds');
  assert.equal(purchaseLoggingTool(freshSave()).reason,'locked');
  assert.equal(poor.stock,17);
});

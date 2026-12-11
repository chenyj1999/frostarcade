import assert from 'node:assert/strict';
import test from 'node:test';
import { ENDLESS_REGIONS } from '../src/logic/config.js';
import { trimDrops } from '../src/logic/drops.js';
import { endlessCost, endlessId, endlessKind, STEPS } from '../src/logic/ladder.js';
import { freshSave, validateSave } from '../src/logic/save.js';

test('RG1 drop trimming releases reservations for the correct carriers',()=>{
  const player={res:2},worker={res:1};
  const protectedDrop={st:'f',to:player,spilled:true};
  const drops=[{st:'f',to:player},{st:'f',to:worker},protectedDrop,{st:'g'}];
  trimDrops(drops,2);
  assert.deepEqual([player.res,worker.res],[1,0]);
  assert.equal(drops[0],protectedDrop);
});
test('RG2 expansion at the sequence boundary falls back to a camp upgrade',()=>{
  const afterBoundary=ENDLESS_REGIONS*3;
  assert.equal(endlessKind(afterBoundary-3,ENDLESS_REGIONS-1,8),'expand');
  assert.equal(endlessKind(afterBoundary,ENDLESS_REGIONS,8),'camp');
  assert.equal(endlessKind(afterBoundary+3,ENDLESS_REGIONS,8),'camp');
  assert.ok(Number.isFinite(endlessCost(10000)));
});
test('RG3 v2 retains upgrades and paid wood beyond the original 120-region sequence',()=>{
  const count=ENDLESS_REGIONS*3+2;
  const progress={...freshSave(),stock:19.25,steps:[
    ...STEPS.map(step=>step.key),...Array.from({length:count},(_,i)=>endlessId(i))
  ],partialPay:{[endlessId(count)]:137}};
  assert.deepEqual(validateSave(progress),progress);
});
test('RG4 protected bear drops survive v2 validation',()=>{
  const progress={...freshSave(),spilledLogs:[{x:-17,y:82},{x:55,y:0}]};
  assert.deepEqual(validateSave(progress),progress);
});

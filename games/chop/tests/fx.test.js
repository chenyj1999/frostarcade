import assert from 'node:assert/strict';
import test from 'node:test';
import { FX, LOG } from '../src/logic/config.js';
import { arcHeight, easeOut, nextPitch, remainingTime, shakeAmplitude, stopDuration } from '../src/logic/fx.js';

test('FX1 stop timer expires and clamps at zero',()=>{
  assert.equal(stopDuration(false,false),.05);
  assert.equal(stopDuration(true,false),.08);
  assert.equal(remainingTime(remainingTime(.05,.02),.04),0);
});
test('FX2 reduced motion removes both stop and shake',()=>{
  assert.equal(stopDuration(true,true),0);
  assert.equal(shakeAmplitude(5,.14,true),0);
});
test('FX3 shake decays to zero',()=>{
  assert.equal(shakeAmplitude(3,.14,false),3);
  assert.ok(shakeAmplitude(3,.07,false)<.2);
  assert.equal(shakeAmplitude(3,0,false),0);
});
test('FX4 hit pitch climbs to +7 semitones',()=>{
  let state;
  for(let i=0;i<12;i++)state=nextPitch(state,i*.3,FX.hitCombo,FX.hitPitch);
  assert.equal(state.steps,7);
});
test('FX5 hit pitch resets after the combo window',()=>{
  assert.equal(nextPitch({time:0,steps:5},1.21,FX.hitCombo,FX.hitPitch).steps,0);
});
test('FX6 pickup pitch caps at 12 and resets after .4 seconds',()=>{
  let state;
  for(let i=0;i<16;i++)state=nextPitch(state,i*.1,FX.pickCombo,FX.pickPitch);
  assert.equal(state.steps,12);
  assert.equal(nextPitch(state,2,FX.pickCombo,FX.pickPitch).steps,0);
});
test('FX7 easing stays within unit interval and preserves endpoints',()=>{
  assert.deepEqual([-1,0,1,2].map(easeOut),[0,0,1,1]);
  assert.ok(easeOut(.5)>.5);
});
test('FX8 log trajectory peaks at 28–40 and lands on the ground',()=>{
  assert.equal(arcHeight(0,LOG.heightMin),0);
  assert.deepEqual([LOG.heightMin,LOG.heightMax].map(height=>arcHeight(.5,height)),[28,40]);
  assert.ok(arcHeight(1,LOG.heightMax)<1e-10);
});

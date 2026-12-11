import assert from 'node:assert/strict';
import test from 'node:test';
import { THREAT } from '../src/logic/config.js';
import { trimDrops } from '../src/logic/drops.js';
import {
  nearestTarget, newBear, newThreat, nextStun, scheduleWave, spillCount, stepBear, timedOut, turretShot, waveSize
} from '../src/logic/threat.js';

const rng=()=>.5, allowed=()=>true, victim={x:0,y:0};
test('TH1 first spawn starts twenty seconds after forest and warning starts three seconds before',()=>{
  const state=newThreat(100);
  assert.equal(scheduleWave(state,116,true,rng),null);
  assert.deepEqual(scheduleWave(state,117,true,rng),{warning:true});
  assert.equal(scheduleWave(state,119.99,true,rng),null);
  assert.deepEqual(scheduleWave(state,120,true,rng),{size:1});
});
test('TH2 wave sizes cap at three',()=>assert.deepEqual(Array.from({length:7},(_,i)=>waveSize(i)),[1,1,2,2,3,3,3]));
test('TH3 repeat waves are between 60 and 90 seconds apart',()=>{
  for(const fraction of [0,.5,.99]){
    const state=newThreat(0);
    scheduleWave(state,20,true,()=>fraction);
    assert.ok(state.next>=80&&state.next<=110);
  }
});
test('TH4 bears approach the nearest living target at the configured speed',()=>{
  const bear=newBear(100,0,0), worker={x:60,y:0};
  assert.equal(nearestTarget(bear,[victim,worker]),worker);
  assert.equal(stepBear(bear,worker,0,.2,allowed),false);
  assert.equal(bear.x,100-THREAT.speed*.2);
});
test('TH5 a new attack cannot occur until 1.5 seconds later',()=>{
  const bear=newBear(10,0,1);
  assert.equal(stepBear(bear,victim,1,.1,allowed),true);
  assert.equal(stepBear(bear,victim,2.49,.1,allowed),false);
  assert.equal(stepBear(bear,victim,2.5,.1,allowed),true);
});
test('TH6 spill is capped by the fraction and log limit',()=>{
  for(const count of [0,1,4,7,10,24])assert.equal(spillCount(count),Math.min(3,Math.ceil(count*.3)));
});
test('TH7 spilled wood survives drop trimming',()=>{
  const spilled={spilled:true}, regular={spilled:false};
  const drops=[spilled,regular,regular];
  trimDrops(drops,1);
  assert.deepEqual(drops,[spilled]);
});
test('TH8 an attack does not touch target warehouse state',()=>{
  const target={...victim,stock:92}, bear=newBear(10,0,0);
  assert.equal(stepBear(bear,target,0,.1,allowed),true);
  assert.equal(target.stock,92);
});
test('TH9 target stun lasts three seconds',()=>assert.equal(nextStun(3.5),6.5));
test('TH10 bears leave after twenty-five seconds',()=>{
  const bear=newBear(10,0,2);
  assert.equal(timedOut(bear,26.9),false);assert.equal(timedOut(bear,27),true);
});
test('TH11 turret picks nearest in range, specifies one HP per hit, and waits 0.8 seconds',()=>{
  const state=newThreat(0), near=newBear(80,0,0), far=newBear(112,0,0);
  assert.equal(turretShot(state,victim,[far],1),null);
  assert.equal(turretShot(state,victim,[far,near],1),near);
  assert.equal(turretShot(state,victim,[near],1.79),null);
  assert.equal(turretShot(state,victim,[near],1.8),near);
  assert.equal(THREAT.turretDamage,1);
});
test('TH12 disabled threats never spawn or warn',()=>{
  const state=newThreat(0);
  assert.equal(scheduleWave(state,500,false,rng),null);
  assert.equal(state.wave,0);
});
test('TH13 gait phase advances by actual movement and remains fixed while stopped',()=>{
  const bear=newBear(0,0,0),target={x:100,y:0};
  stepBear(bear,target,0,.2,allowed);
  assert.equal(bear.gaitDistance,THREAT.speed*.2);assert.equal(bear.moving,true);
  const walked=bear.gaitDistance;
  stepBear(bear,{x:bear.x,y:bear.y},.2,.2,allowed);
  assert.equal(bear.gaitDistance,walked);assert.equal(bear.moving,false);
});

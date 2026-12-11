import assert from 'node:assert/strict';
import test from 'node:test';
import { GOLDEN } from '../src/logic/config.js';
import { createRng } from '../src/logic/rng.js';
import { criticalRoll, firstGoldenTime, goldenAppearance, goldPosition, nextGoldenTime } from '../src/logic/spawn.js';

test('GL1 first golden spawn is 60–80 seconds after delivery and within 160px',()=>{
  const rng=createRng(11).float;
  for(let i=0;i<100;i++){
    assert.ok(firstGoldenTime(5,rng)>=65&&firstGoldenTime(5,rng)<=85);
    const p=goldPosition({x:7,y:3},()=>true,rng);
    assert.ok(Math.hypot(p.x-7,p.y-3)<=160);
  }
});
test('GL2 repeat spacing has a 45s minimum and about 75s mean',()=>{
  const rng=createRng(3).float;
  const samples=Array.from({length:30000},()=>nextGoldenTime(0,rng));
  assert.ok(Math.min(...samples)>=45);
  assert.ok(Math.abs(samples.reduce((sum,n)=>sum+n,0)/samples.length-75)<1);
});
test('GL3 refuses a second active golden tree',()=>{
  const state={next:10,active:null}, at=()=>({x:4,y:6}), rng=createRng(3).float;
  assert.equal(goldenAppearance(state,9,at,rng),null);
  assert.ok(goldenAppearance(state,10,at,rng));
  assert.equal(goldenAppearance(state,200,at,rng),null);
});
test('GL4 spawn schedules expiry at 30 seconds',()=>{
  const active=goldenAppearance({next:8,active:null},8,()=>({x:0,y:0}),createRng(3).float);
  assert.equal(active.expires,38);
});
test('GL5 golden tree has eight HP and drops twelve logs',()=>{
  assert.deepEqual([GOLDEN.hp,GOLDEN.wood],[8,12]);
});
test('GL6 critical odds are within two percentage points of eight percent',()=>{
  const rng=createRng(7).float;
  const luck=Array.from({length:30000},()=>criticalRoll(true,rng)).filter(Boolean).length/30000;
  assert.ok(Math.abs(luck-.08)<=.02);
});
test('GL7 no critical before first delivery',()=>assert.equal(criticalRoll(false,()=>0),false));
test('GL8 repeat schedules and positions reproduce by seed',()=>{
  function sample(){
    const rng=createRng(7).float;
    return [firstGoldenTime(0,rng),nextGoldenTime(100,rng),goldPosition({x:3,y:8},()=>true,rng)];
  }
  assert.deepEqual(sample(),sample());
});

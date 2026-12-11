import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILD, FOREST, PLAYER_START, POS } from '../src/logic/config.js';
import { STEPS } from '../src/logic/ladder.js';
import { createRng } from '../src/logic/rng.js';
import { openingGrove, regionGrove } from '../src/logic/spawn.js';

const grove=openingGrove();
const distance=(point,[x,y])=>Math.hypot(point.x-x,point.y-y);
test('SP1 opening has eight small, six medium and two large trees',()=>{
  assert.deepEqual(['small','mid','big'].map(kind=>grove.filter(tree=>tree.type===kind).length),[8,6,2]);
});
test('SP2 nearest opening tree is within 40 world px',()=>{
  assert.ok(Math.min(...grove.map(tree=>distance(tree,PLAYER_START)))<=40);
});
test('SP3 at least five trees are within 120 world px',()=>{
  assert.ok(grove.filter(tree=>distance(tree,PLAYER_START)<=120).length>=5);
});
test('SP4 warehouse is within 130 world px of opening grove centroid',()=>{
  const center=grove.reduce((point,tree)=>({x:point.x+tree.x/grove.length,y:point.y+tree.y/grove.length}),{x:0,y:0});
  assert.ok(distance(center,POS.WH)<=130, String(distance(center,POS.WH)));
});
test('SP5 regional cap is 18 and the total cap includes space for gold',()=>{
  const rng=createRng(2).float;
  assert.equal(regionGrove(1,0,[],[],rng).length,18);
  assert.equal(regionGrove(1,0,Array(FOREST.totalCap-1).fill({x:0,y:0}),[],rng).length,0);
  assert.equal(FOREST.totalCap,140);
});
test('SP6 opening sites do not overlap warehouse or construction',()=>{
  const sites=[POS.WH,...STEPS.map(step=>step.pos).filter(Boolean)];
  for(const tree of grove)for(const site of sites){
    assert.ok(distance(tree,site)>BUILD.targetClearance, JSON.stringify({tree,site}));
  }
});
test('SP7 region layout reproduces with the same seed',()=>{
  assert.deepEqual(regionGrove(1,0,grove,[],createRng(4).float),regionGrove(1,0,grove,[],createRng(4).float));
});

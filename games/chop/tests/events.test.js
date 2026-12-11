import assert from 'node:assert/strict';
import test from 'node:test';
import { emit } from '../src/events.js';

function withWindow(run){
  globalThis.window=new EventTarget();
  try{return run(window);}finally{delete globalThis.window;}
}
test('EV1 event name and fields stay stable',()=>withWindow(target=>{
  const observed=[];
  target.addEventListener('frostarcade:event',event=>observed.push(event.detail));
  emit('step_completed',{id:'cabin1',game:'foreign'});
  emit('upgrade_purchased',{id:'swing',level:1});
  assert.deepEqual(observed,[
    {game:'chop',type:'step_completed',id:'cabin1'},
    {game:'chop',type:'upgrade_purchased',id:'swing',level:1}
  ]);
}));
test('EV2 hubReport receives the payload and a failure does not interrupt play',()=>withWindow(target=>{
  let reported;
  target.hubReport=event=>{reported=event;throw Error('Optional reporter failed');};
  assert.doesNotThrow(()=>emit('first_delivery',{amount:3}));
  assert.deepEqual(reported,{game:'chop',type:'first_delivery',amount:3});
}));
test('EV3 optional consumers and missing window are harmless',()=>{
  assert.doesNotThrow(()=>emit('bear_defeated'));
  withWindow(()=>assert.doesNotThrow(()=>emit('golden_tree_felled')));
});
test('EV4 only the negotiated event types reach the lobby',()=>withWindow(target=>{
  const types=[];
  target.hubReport=event=>types.push(event.type);
  const expected=['first_delivery','step_completed','upgrade_purchased','golden_tree_felled','bear_defeated'];
  for(const type of [...expected,'delivery','hit','bear_wave'])emit(type);
  assert.deepEqual(types,expected);
}));

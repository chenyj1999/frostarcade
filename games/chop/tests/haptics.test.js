import assert from 'node:assert/strict';
import test from 'node:test';
import { HAPTICS } from '../src/logic/config.js';
import { vibrate } from '../src/haptics.js';

test('HP1 unsupported vibration is harmless',()=>assert.doesNotThrow(()=>vibrate({},true,'fell')));
test('HP2 disabled vibration never calls the device',()=>{
  let calls=0;vibrate({vibrate(){calls++;}},false,'build');assert.equal(calls,0);
});
test('HP3 all event patterns match the configuration',()=>{
  const calls=[],device={vibrate(pattern){calls.push(pattern);}};
  for(const event of Object.keys(HAPTICS))vibrate(device,true,event);
  assert.deepEqual(calls,[8,20,12,[20,30,40],15,25]);
});

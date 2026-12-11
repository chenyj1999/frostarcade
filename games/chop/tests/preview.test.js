import assert from 'node:assert/strict';
import test from 'node:test';
import { STEPS, previewSteps } from '../src/logic/ladder.js';

test('PV1 preview text is nonempty for the whole ladder',()=>assert.ok(STEPS.every(step=>step.previewText.trim())));
test('PV2 current and next preview match the first two unbuilt steps',()=>{
  assert.deepEqual(previewSteps([]),{current:STEPS[0],next:STEPS[1]});
});
test('PV3 opening cabin completion advances both previews',()=>{
  assert.deepEqual(previewSteps(['cabin1']),{current:STEPS[1],next:STEPS[2]});
});
test('PV4 fixed sequence ends cleanly without a next preview',()=>{
  assert.deepEqual(previewSteps(STEPS.map(step=>step.key)),{current:null,next:null});
});
test('PV5 both starting fog regions have benefit text',()=>{
  assert.ok(STEPS.filter(step=>step.cell).every(step=>step.previewText.includes('樹')||step.previewText.includes('林')));
});

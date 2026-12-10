import assert from 'node:assert/strict';
import test from 'node:test';
import { DEBRIS, DIVE, ENDLESS, HOOK, RULES, SPAWN, STAGE_MIN_DIVE_METERS, STAGES, TRAITS, WORLD } from '../src/config.js';
import { computeResult, createRun, descentSpeed, finishEndlessRun, lateralSpeed, pullLine, stepRun } from '../src/logic/sim.js';

import { stagePlan } from '../src/logic/stages.js';

const step = 1 / 60;
const center = { targetX: WORLD.width / 2 };

function run(mode, options = {}) {
  return createRun({ seed: 42, hookLevel: 1, sinkerLevel: 1, mode, ...options });
}

function addFish(state, kind = 'silverling', score = 10) {
  const { x, depth } = state.hook;
  state.fish.push({ kind, x, depth, baseDepth: depth, dir: 1, speed: 0, radius: 12, score, move: 'linear' });
}

function finishReeling(state) {
  for (let i = 0; i < 600 && state.phase === 'reeling'; i += 1) stepRun(state, step, center);
  assert.equal(state.phase, 'result');
  return computeResult(state);
}

test('first campaign stage starts at four fish and accepts equipment upgrades', () => {
  const first = run('campaign');
  assert.equal(first.capacity, 4);
  assert.equal(first.target, 3);
  const upgraded = run('campaign', { hookLevel: 2, sinkerLevel: 10 });
  assert.equal(upgraded.capacity, 5);
  assert.equal(upgraded.depthLimit - upgraded.startDepth, STAGE_MIN_DIVE_METERS);
  assert.ok(upgraded.fish.every(fish => fish.baseDepth < upgraded.depthLimit));
});

test('a full campaign hook reels and successful settlement grants the next stage', () => {
  const state = run('campaign');
  state.hook.depth = 10;
  state.fish = [];
  state.urchins = [];
  for (let i = 0; i < 4; i += 1) addFish(state);
  assert.deepEqual(stepRun(state, step, center).at(-1), { type: 'reel', reason: 'full' });
  assert.equal(state.phase, 'reeling');
  assert.equal(finishEndlessRun(state), false);
  assert.deepEqual(finishReeling(state).campaign, { stage: 1, target: 3, requiredKind: null, objectiveCaught: 0, cleared: true, nextStage: 2 });
  const second = run('campaign', { stage: 2 });
  assert.ok(second.startDepth > state.startDepth);
  assert.ok(second.depthLimit > state.depthLimit);
  assert.ok(second.target > state.target);
});

test('the campaign bottom ends the dive at its own limit and a short catch cannot advance', () => {
  const state = run('campaign');
  state.hook.depth = state.depthLimit - 0.01;
  state.fish = [];
  state.urchins = [];
  assert.deepEqual(stepRun(state, step, center), [{ type: 'reel', reason: 'bottom' }]);
  assert.equal(state.hook.depth, 100);
  assert.deepEqual(finishReeling(state).campaign, { stage: 1, target: 3, requiredKind: null, objectiveCaught: 0, cleared: false, nextStage: null });
});

test('the fourth stage unlocks the first generated stage when its fish objective is met', () => {
  const state = run('campaign', { stage: STAGES.length });
  state.hook.depth = state.depthLimit - 0.01;
  state.fish = [];
  state.urchins = [];
  for (let i = 1; i < state.target; i += 1) addFish(state);
  addFish(state, state.requiredKind);
  assert.ok(state.target < state.capacity);
  assert.deepEqual(stepRun(state, step, center).at(-1), { type: 'reel', reason: 'bottom' });
  assert.deepEqual(finishReeling(state).campaign, {
    stage: 4, target: state.target, requiredKind: 'lantern', objectiveCaught: 1, cleared: true, nextStage: 5,
  });
});

test('endless banks each full hook without changing phase or resetting the combo', () => {
  const state = run('endless');
  state.fish = [];
  state.urchins = [];
  for (let i = 1; i <= 2; i += 1) {
    addFish(state);
    addFish(state, 'bluetang', 20);
    const events = stepRun(state, step, center);
    assert.deepEqual(events.map(event => event.type), ['catch', 'catch', 'bank']);
    assert.equal(events.at(-1).total, i * 2);
    assert.equal(state.phase, 'diving');
    assert.equal(state.caught.length, 0);
  }
  assert.equal(state.combo, 4);
  assert.equal(state.hook.depth, 2 * step * ENDLESS.speeds[0]);

  addFish(state);
  stepRun(state, step, center);
  assert.equal(finishEndlessRun(state), true);
  const result = computeResult(state);
  assert.deepEqual(result.caught, [{ kind: 'silverling', count: 3 }, { kind: 'bluetang', count: 2 }]);
  assert.equal(result.caughtTotal, 5);
  assert.equal(result.tokens, Math.floor(result.score / 10));
  assert.equal(finishEndlessRun(state), false);
  const finished = structuredClone(state);
  assert.deepEqual(stepRun(state, step, center), []);
  assert.deepEqual(state, finished);
});

test('endless spawns reproducible chunks past 300 m and prunes offscreen objects', () => {
  function descend() {
    const state = run('endless', { sinkerLevel: 10 });
    state.invuln = Infinity;
    for (let i = 0; i < 4000 && state.hook.depth < 405; i += 1) stepRun(state, step, { targetX: 0 });
    assert.ok(state.hook.depth > WORLD.maxDepth);
    assert.equal(state.phase, 'diving');
    assert.ok(state.endless.generatedTo > state.hook.depth + ENDLESS.lookAhead - 1);
    assert.ok(state.fish.some(fish => fish.kind === 'lantern' && fish.baseDepth > state.hook.depth));
    assert.ok(state.fish.every(fish => fish.baseDepth > WORLD.maxDepth));
    assert.ok(state.urchins.every(urchin => urchin.depth > WORLD.maxDepth));
    const ids = [...state.fish, ...state.urchins, ...state.debris].map(object => object.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.length < 150);
    assert.ok(finishEndlessRun(state));
    assert.equal(computeResult(state).maxDepth, Math.floor(state.hook.depth));
    return state;
  }
  assert.deepEqual(descend(), descend());
});

test('the second stage requires redfin, guarantees two opportunities, and reduces fish density', () => {
  const state = run('campaign', { stage: 2, sinkerLevel: 10 });
  const redfins = state.fish.filter(fish => fish.kind === 'redfin');
  assert.equal(redfins.length, 2);
  assert.ok(redfins.every(fish => fish.objective));
  assert.notEqual(redfins[0].x, redfins[1].x);
  assert.ok(redfins[0].depth < redfins[1].depth);
  assert.ok(state.urchins.length > 0);
  assert.equal(SPAWN.fishPerBand, 2);
  assert.ok(state.fish.length <= 2 * Math.ceil((state.depthLimit - state.startDepth - SPAWN.urchinSafeMargin) / 10));

  state.hook.depth = state.depthLimit - 0.01;
  state.fish = [];
  state.urchins = [];
  for (let i = 0; i < state.target; i += 1) addFish(state);
  stepRun(state, step, center);
  assert.equal(finishReeling(state).campaign.nextStage, null);
});

test('both authored redfin routes are reachable and a centered hook cannot clear stage two', () => {
  function play(seed, preferFirst) {
    const state = run('campaign', { seed, stage: 2 });
    for (let i = 0; i < 900 && state.phase !== 'result'; i += 1) {
      const { depth } = state.hook;
      let targetX = center.targetX;
      if (preferFirst === true && depth >= 61 && depth < 86) targetX = 405;
      if (preferFirst === false && depth >= 112 && depth < 137) targetX = 125;
      stepRun(state, step, { targetX });
    }
    assert.equal(state.phase, 'result');
    return computeResult(state).campaign;
  }
  assert.equal(play(1, true).nextStage, 3);
  assert.equal(play(2, false).nextStage, 3);
  assert.equal(play(1).cleared, false);
  assert.equal(play(2).cleared, false);
});

test('authored stage pools expand and generated courses vary by stage beyond four', () => {
  assert.deepEqual([1, 2, 3, 4].map(stage => stagePlan(stage).speciesCount), [2, 3, 5, 6]);
  assert.deepEqual(stagePlan(5), stagePlan(5));
  assert.notDeepEqual(stagePlan(5), stagePlan(6));
  const state = run('campaign', { stage: 1000 });
  assert.equal(state.fish.filter(fish => fish.objective).length, 2);
  assert.ok(state.debris.length > 0);
  const ids = [...state.fish, ...state.urchins, ...state.debris].map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('campaign accelerates in segments, later courses cap the speed and a pull lasts half a second', () => {
  const state = run('campaign');
  assert.equal(descentSpeed(state), 12);
  state.hook.depth = 40;
  assert.equal(descentSpeed(state), 18);
  state.hook.depth = 75;
  assert.equal(descentSpeed(state), 24);
  assert.equal(pullLine(state), true);
  assert.equal(pullLine(state), false);
  assert.equal(descentSpeed(state), 24 * DIVE.brakeFactor);
  assert.equal(lateralSpeed(state), HOOK.lateralMaxSpeed);
  state.fish = [];
  state.urchins = [];
  for (let i = 0; i < 30; i += 1) stepRun(state, step, center);
  assert.ok(Math.abs(state.hook.depth - (75 + 24 * DIVE.brakeFactor * 0.5)) < 1e-9);
  assert.ok(state.brakeTime < 1e-12);
  assert.equal(pullLine(state), false);

  const generated = run('campaign', { stage: 1000 });
  generated.hook.depth = generated.depthLimit - 1;
  assert.equal(descentSpeed(generated), DIVE.generatedMaxSpeed);
});

test('a third effective urchin collision ends endless and preserves banked and hooked fish', () => {
  const state = run('endless');
  state.fish = [];
  state.urchins = [];
  addFish(state);
  addFish(state);
  stepRun(state, step, center);
  addFish(state, 'bluetang');
  stepRun(state, step, center);
  for (let hit = 1; hit <= ENDLESS.hitLimit; hit += 1) {
    state.urchins = [{ ...state.hook, radius: SPAWN.urchinRadius }];
    const events = stepRun(state, step, center);
    assert.equal(events[0].type, 'hit');
    assert.equal(state.endless.hits, hit);
    if (hit < ENDLESS.hitLimit) {
      assert.equal(state.phase, 'diving');
      assert.deepEqual(stepRun(state, step, center), []);
      assert.equal(state.endless.hits, hit);
      state.urchins = [];
      for (let i = 0; i < Math.ceil(RULES.invulnSeconds / step); i += 1) stepRun(state, step, center);
    } else {
      assert.equal(state.phase, 'result');
      assert.equal(events.at(-1).type, 'finish');
      assert.equal(computeResult(state).forced, true);
      assert.equal(computeResult(state).caughtTotal, 3);
    }
  }
  assert.equal(finishEndlessRun(state), false);
});

function addDebris(state, kind) {
  state.debris.push({ ...state.hook, kind, radius: DEBRIS[kind].radius });
}

test('net slows sideways motion and a bag temporarily blocks one slot without banking', () => {
  const state = run('endless');
  state.debris = [];
  state.fish = [];
  state.urchins = [];
  addDebris(state, 'net');
  addDebris(state, 'bag');
  assert.deepEqual(stepRun(state, step, center), [{ type: 'debris', kind: 'net' }]);
  const oldX = state.hook.x;
  stepRun(state, step, { targetX: WORLD.width });
  assert.ok(Math.abs(state.hook.x - oldX - 420 * DEBRIS.net.lateralFactor * step) < 1e-9);
  assert.ok(state.bagTime > 0);
  addFish(state);
  addFish(state);
  stepRun(state, step, { targetX: state.hook.x });
  assert.equal(state.caught.length, 1);
  assert.equal(state.endless.bankedTotal, 0);
  assert.equal(state.endless.hits, 0);
  for (let i = 0; i <= Math.ceil(DEBRIS.bag.seconds / step); i += 1) {
    stepRun(state, step, { targetX: state.hook.x });
  }
  assert.equal(state.bagTime, 0);
  assert.equal(state.netTime, 0);
  addFish(state);
  stepRun(state, step, { targetX: state.hook.x });
  assert.equal(state.endless.bankedTotal, 2);
});

test('the three equipment traits protect once, improve lateral speed or start deeper', () => {
  const guard = run('campaign', { trait: 'guard' });
  guard.fish = [];
  guard.urchins = [];
  addDebris(guard, 'bag');
  assert.deepEqual(stepRun(guard, step, center), [{ type: 'guard' }]);
  assert.equal(guard.bagTime, 0);
  addDebris(guard, 'bag');
  assert.deepEqual(stepRun(guard, step, center), [{ type: 'debris', kind: 'bag' }]);
  assert.ok(guard.bagTime > 0);

  const normal = run('campaign');
  assert.equal(lateralSpeed(run('campaign', { trait: 'light' })), lateralSpeed(normal) * TRAITS.light.lateralFactor);
  assert.equal(run('campaign', { trait: 'heavy' }).startDepth, normal.startDepth + TRAITS.heavy.startDepthBonus);
});


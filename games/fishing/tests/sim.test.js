import assert from 'node:assert/strict';
import test from 'node:test';
import { HOOK, RULES, SPAWN, WAVE, WORLD } from '../src/config.js';
import { fishScore } from '../src/logic/scoring.js';
import { computeResult, createRun, stepRun } from '../src/logic/sim.js';

const dt = 1 / 60;
const center = { targetX: 270 };
const roughly = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9);
const blankRun = () => ({
  ...createRun({ seed: 7, hookLevel: 1, sinkerLevel: 1 }),
  fish: [],
  urchins: [],
});

function addFish(state, overrides = {}) {
  const fish = {
    id: 0, kind: 'silverling', x: state.hook.x, depth: state.hook.depth,
    baseDepth: state.hook.depth, dir: 1, phase: 0, radius: 12, score: 10,
    speed: 0, move: 'linear', ...overrides,
  };
  state.fish.push(fish);
  return fish;
}

function addUrchin(state, depth = state.hook.depth) {
  state.urchins.push({ id: 1, x: state.hook.x, depth, radius: SPAWN.urchinRadius });
}

test('initial state uses the equipped hook capacity and sinker depth', () => {
  const state = createRun({ seed: 7, hookLevel: 5, sinkerLevel: 3 });
  assert.equal(state.phase, 'diving');
  assert.deepEqual(state.hook, { x: 270, depth: 30 });
  assert.equal(state.startDepth, 30);
  assert.equal(state.capacity, 6);
  assert.deepEqual(state.caught, []);
});

test('60 unobstructed steps descend one second of travel', () => {
  const state = blankRun();
  for (let i = 0; i < 60; i += 1) stepRun(state, dt, center);
  roughly(state.hook.depth, HOOK.descendSpeed);
  roughly(state.time, 1);
});

test('lateral movement respects speed and clamps at both edges', () => {
  const state = blankRun();
  stepRun(state, dt, { targetX: 1000 });
  roughly(state.hook.x - 270, HOOK.lateralMaxSpeed * dt);
  for (let i = 0; i < 100; i += 1) stepRun(state, dt, { targetX: 1000 });
  assert.equal(state.hook.x, WORLD.width - HOOK.radius);
  for (let i = 0; i < 100; i += 1) stepRun(state, dt, { targetX: -1000 });
  assert.equal(state.hook.x, HOOK.radius);
});

test('a hooked fish is removed and produces the expected score and event', () => {
  const state = blankRun();
  state.hook.depth = 100;
  addFish(state);
  assert.deepEqual(stepRun(state, dt, center), [{ type: 'catch', kind: 'silverling', gained: 15, combo: 1 }]);
  assert.deepEqual(state.fish, []);
  assert.deepEqual(state.caught, [{ kind: 'silverling', score: 15 }]);
  assert.equal(state.score, 15);
});

test('collision compares horizontal and vertical pixel distance strictly', () => {
  const state = blankRun();
  const fish = addFish(state, { x: state.hook.x + HOOK.radius + 12 });
  assert.deepEqual(stepRun(state, 0, center), []);
  fish.x -= 1;
  fish.depth += 1;
  assert.deepEqual(stepRun(state, 0, center), []);
  fish.depth -= 1;
  assert.equal(stepRun(state, 0, center)[0].type, 'catch');
});

test('consecutive catches use the preceding combo count', () => {
  const state = blankRun();
  addFish(state);
  const [first] = stepRun(state, dt, center);
  const secondFish = addFish(state);
  const [second] = stepRun(state, dt, center);
  assert.equal(first.gained, 10);
  assert.equal(second.combo, 2);
  assert.equal(second.gained, fishScore(secondFish.score, secondFish.depth, 1));
  assert.ok(second.gained > fishScore(secondFish.score, secondFish.depth, 0));
});

test('the second catch fills the starting hook and prevents further catches', () => {
  const state = blankRun();
  state.hook.depth = 15;
  addFish(state);
  stepRun(state, dt, center);
  addFish(state, { id: 2 });
  addFish(state, { id: 3 });
  const events = stepRun(state, dt, center);
  assert.deepEqual(events.map(event => event.type), ['catch', 'reel']);
  assert.equal(events[1].reason, 'full');
  assert.equal(state.phase, 'reeling');
  assert.equal(state.caught.length, 2);
  assert.equal(state.fish.length, 1);
  assert.deepEqual(stepRun(state, dt, center), []);
  assert.equal(state.fish.length, 1);
});

test('reaching the depth limit starts reeling and clamps depth', () => {
  const state = blankRun();
  state.hook.depth = WORLD.maxDepth - 0.1;
  assert.deepEqual(stepRun(state, dt, center), [{ type: 'reel', reason: 'bottom' }]);
  assert.equal(state.phase, 'reeling');
  assert.equal(state.hook.depth, WORLD.maxDepth);
});

test('a full hook takes precedence when it also reaches bottom', () => {
  const state = blankRun();
  state.hook.depth = WORLD.maxDepth - 0.1;
  addFish(state);
  addFish(state, { id: 2 });
  assert.deepEqual(stepRun(state, dt, center).at(-1), { type: 'reel', reason: 'full' });
  assert.equal(state.hook.depth, WORLD.maxDepth);
});

test('an urchin takes 40 points, resets combo and starts immunity', () => {
  const state = blankRun();
  state.score = 100;
  state.combo = 3;
  addUrchin(state);
  assert.deepEqual(stepRun(state, dt, center), [{ type: 'hit', amount: 40 }]);
  assert.equal(state.score, 60);
  assert.equal(state.penalties, 40);
  assert.equal(state.combo, 0);
  assert.equal(state.invuln, RULES.invulnSeconds);
});

test('immunity blocks the same and other urchins and expires after one second', () => {
  const state = blankRun();
  state.score = 100;
  addUrchin(state);
  addUrchin(state, HOOK.descendSpeed * RULES.invulnSeconds);
  stepRun(state, dt, center);
  assert.deepEqual(stepRun(state, dt, center), []);
  for (let i = 1; i < 59; i += 1) assert.deepEqual(stepRun(state, dt, center), []);
  assert.equal(state.score, 60);
  assert.deepEqual(stepRun(state, dt, center), [{ type: 'hit', amount: 40 }]);
  assert.equal(state.score, 20);
});

test('penalties count only points actually deducted and score stays nonnegative', () => {
  const state = blankRun();
  state.score = 15;
  addUrchin(state);
  assert.deepEqual(stepRun(state, dt, center), [{ type: 'hit', amount: 15 }]);
  assert.equal(state.score, 0);
  assert.equal(state.penalties, 15);
});

test('when fish and urchins overlap, catch and penalty occur before reeling', () => {
  const state = blankRun();
  state.capacity = 1;
  addFish(state);
  addUrchin(state);
  assert.deepEqual(stepRun(state, dt, center), [
    { type: 'catch', kind: 'silverling', gained: 10, combo: 1 },
    { type: 'hit', amount: 10 },
    { type: 'reel', reason: 'full' },
  ]);
  assert.equal(state.score, 0);
});

test('reeling allows horizontal movement and skips both collision types', () => {
  const state = blankRun();
  state.phase = 'reeling';
  state.hook.depth = 50;
  state.score = 100;
  addFish(state);
  addUrchin(state);
  assert.deepEqual(stepRun(state, dt, { targetX: 400 }), []);
  roughly(state.hook.x, 270 + HOOK.lateralMaxSpeed * dt);
  roughly(state.hook.depth, 50 - HOOK.reelSpeed * dt);
  assert.equal(state.score, 100);
  assert.equal(state.penalties, 0);
  assert.equal(state.caught.length, 0);
  assert.equal(state.fish.length, 1);
});

test('reeling finishes at the surface and later steps cannot modify the result', () => {
  const state = blankRun();
  state.phase = 'reeling';
  state.hook.depth = 1;
  assert.deepEqual(stepRun(state, dt, center), []);
  assert.deepEqual(stepRun(state, dt, center), [{ type: 'finish' }]);
  assert.equal(state.hook.depth, 0);
  assert.equal(state.phase, 'result');
  const finished = structuredClone(state);
  assert.deepEqual(stepRun(state, dt, { targetX: 500 }), []);
  assert.deepEqual(state, finished);
});

test('dt is capped at 0.05 seconds even for targets beyond a wall', () => {
  const long = blankRun();
  long.hook.x = WORLD.width - HOOK.radius - 5;
  const capped = structuredClone(long);
  const aim = { targetX: 10_000 };
  assert.deepEqual(stepRun(long, 10, aim), stepRun(capped, 0.05, aim));
  assert.deepEqual(long, capped);
  assert.equal(long.hook.x, WORLD.width - HOOK.radius);
});

test('linear fish bounce within their radius and wave fish remain within amplitude', () => {
  const state = blankRun();
  const linear = addFish(state, { x: WORLD.width - 13, depth: 40, speed: 120 });
  const wave = addFish(state, { id: 2, move: 'wave', depth: 90, baseDepth: 90 });
  stepRun(state, dt, center);
  assert.equal(linear.x, WORLD.width - linear.radius);
  assert.equal(linear.dir, -1);
  for (let i = 0; i < 180; i += 1) {
    stepRun(state, dt, center);
    assert.ok(Math.abs(wave.depth - wave.baseDepth) <= WAVE.amplitudeMeters);
  }
  assert.notEqual(wave.depth, wave.baseDepth);
});

test('a complete seeded run always ends within the step budget and is reproducible', () => {
  function run(seed) {
    const state = createRun({ seed, hookLevel: 4, sinkerLevel: 3 });
    for (let i = 0; i < 20_000 && state.phase !== 'result'; i += 1) {
      stepRun(state, dt, { targetX: 115 });
    }
    assert.equal(state.phase, 'result');
    return computeResult(state);
  }
  assert.deepEqual(run(12345), run(12345));
});

test('the result aggregates fish, applies token flooring and leaves best score comparison to the caller', () => {
  const state = blankRun();
  state.score = 59;
  state.penalties = 15;
  state.caught = [
    { kind: 'silverling', score: 11 }, { kind: 'bluetang', score: 50 }, { kind: 'silverling', score: 13 },
  ];
  assert.deepEqual(computeResult(state), {
    score: 59,
    penalties: 15,
    caught: [{ kind: 'silverling', count: 2 }, { kind: 'bluetang', count: 1 }],
    caughtTotal: 3,
    tokens: 5,
    isNewBest: false,
  });
});


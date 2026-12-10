import assert from 'node:assert/strict';
import test from 'node:test';
import { DEBRIS, ENDLESS, HOOK, SPAWN, WORLD } from '../src/config.js';
import { endlessSafeBands, endlessSectionAt, endlessSightDepthAt, endlessSpeedAt, generateEndlessChunk } from '../src/logic/endless.js';
import { createRun, descentSpeed, stepRun } from '../src/logic/sim.js';

test('endless accelerates through every tier independently of starting gear', () => {
  for (const sinkerLevel of [1, 10]) {
    const state = createRun({ seed: 7, hookLevel: 1, sinkerLevel, mode: 'endless' });
    let meters = 0;
    for (const speed of ENDLESS.speeds) {
      assert.equal(endlessSpeedAt(meters + 0.01), speed);
      state.hook.depth = state.startDepth + meters + 0.01;
      assert.equal(descentSpeed(state), speed);
      meters += speed * ENDLESS.tierSeconds;
    }
    assert.equal(endlessSpeedAt(100_000), ENDLESS.speeds.at(-1));
  }
  assert.equal(ENDLESS.speeds.at(-1), 100);
  const campaign = createRun({ seed: 7, hookLevel: 1, sinkerLevel: 1, mode: 'campaign' });
  assert.equal(descentSpeed(campaign), HOOK.descendSpeed);
});

test('wave layouts are deterministic, distinct, and keep safe bands clear of collisions', () => {
  const seed = 6;
  const startDepth = 25;
  const depthEnd = startDepth + 1200;
  const args = { seed, chunk: 0, startDepth, firstDepth: startDepth + SPAWN.urchinSafeMargin, lastDepth: depthEnd, firstId: 0 };
  const world = generateEndlessChunk(args);
  assert.deepEqual(world, generateEndlessChunk(args));

  const safeBands = endlessSafeBands(0, depthEnd - startDepth);
  assert.ok(safeBands.length >= 4);
  const kinds = new Set(world.urchins.map(item => endlessSectionAt(item.depth - startDepth, seed).kind));
  assert.deepEqual([...kinds].sort(), ['rare', 'scatter', 'slalom']);
  for (const item of [...world.urchins, ...world.debris]) {
    const depth = item.depth - startDepth;
    const collisionReach = (item.radius + HOOK.radius) / WORLD.pxPerMeter;
    assert.ok(safeBands.every(([first, last]) => depth + collisionReach <= first || depth - collisionReach >= last));
  }

  assert.ok(world.debris.some(item => item.kind === 'net'));
  assert.ok(world.debris.some(item => item.kind === 'bag'));
  assert.ok(world.debris.every(item => Object.hasOwn(DEBRIS, item.kind)));
  assert.ok(world.fish.some(fish => fish.bonus && endlessSectionAt(fish.baseDepth - startDepth, seed).kind === 'rare'));
  assert.ok(world.fish.some(fish => endlessSectionAt(fish.baseDepth - startDepth, seed).kind === 'safe'));
});

test('final-speed waves scatter single urchins across x and depth with time to move', () => {
  const seed = 12;
  const firstDepth = ENDLESS.speeds.slice(0, -1).reduce((distance, speed) =>
    distance + speed * ENDLESS.tierSeconds, 0);
  const finalWave = ENDLESS.speeds.at(-1) * (ENDLESS.waveSeconds + ENDLESS.restSeconds);
  const world = generateEndlessChunk({
    seed, chunk: 5, startDepth: 0, firstDepth, lastDepth: firstDepth + 3 * finalWave, firstId: 1,
  });
  const urchins = world.urchins.toSorted((a, b) => a.depth - b.depth);
  assert.ok(urchins.length >= 15);
  assert.ok(urchins.length <= 24);
  assert.ok(new Set(urchins.map(item => item.x)).size > 10);
  for (let i = 1; i < urchins.length; i += 1) {
    const gapSeconds = (urchins[i].depth - urchins[i - 1].depth) / ENDLESS.speeds.at(-1);
    assert.ok(gapSeconds >= ENDLESS.obstacleInterval - 0.14 - 1e-9);
  }
  for (const fish of world.fish.filter(fish => fish.bonus)) {
    const hazard = urchins.find(item => item.depth === fish.baseDepth);
    assert.ok(hazard);
    assert.ok(Math.min(Math.abs(hazard.x - fish.patrolLeft), Math.abs(hazard.x - fish.patrolRight))
      > hazard.radius + HOOK.radius);
  }
});

test('staying on the same urchin counts once, even after immunity expires', () => {
  const state = createRun({ seed: 1, hookLevel: 1, sinkerLevel: 1, mode: 'endless' });
  state.fish = [];
  state.debris = [];
  const urchin = { id: 50, x: state.hook.x, depth: state.hook.depth + 3.5, radius: SPAWN.urchinRadius };
  state.urchins = [urchin];
  const countHits = events => events.filter(event => event.type === 'hit').length;
  assert.equal(countHits(stepRun(state, 1 / 60, { targetX: state.hook.x })), 1);
  for (let i = 0; i < 75; i += 1) {
    urchin.depth = state.hook.depth + 3.5;
    assert.equal(countHits(stepRun(state, 1 / 60, { targetX: state.hook.x })), 0);
  }
  assert.equal(state.invuln, 0);
  assert.equal(state.endless.hits, 1);
  state.urchins = [];
  stepRun(state, 1 / 60, { targetX: state.hook.x });
  state.urchins = [urchin];
  assert.equal(countHits(stepRun(state, 1 / 60, { targetX: state.hook.x })), 1);
  assert.equal(state.endless.hits, 2);
});

test('fast dives preload the expanded view before and after reaching 100 m/s', () => {
  const defaultView = (WORLD.height - WORLD.hookScreenY) / WORLD.pxPerMeter;
  assert.equal(endlessSightDepthAt(0), defaultView);
  const tierStart = ENDLESS.speeds.slice(0, -1).reduce((distance, speed) =>
    distance + speed * ENDLESS.tierSeconds, 0);
  const oldView = ENDLESS.speeds.at(-2) * ENDLESS.previewSeconds;
  assert.ok(endlessSightDepthAt(tierStart - 20) > oldView);
  assert.ok(Math.abs(endlessSightDepthAt(tierStart) - 100 * ENDLESS.previewSeconds) < 1e-9);

  const state = createRun({ seed: 3, hookLevel: 1, sinkerLevel: 1, mode: 'endless' });
  state.invuln = Infinity;
  for (let i = 0; i < 2450; i += 1) stepRun(state, 1 / 60, { targetX: 270 });
  assert.equal(descentSpeed(state), 100);
  const viewEnd = state.hook.depth + 100 * ENDLESS.previewSeconds;
  assert.ok(state.endless.generatedTo >= viewEnd);
  assert.ok(state.fish.some(item => item.depth > state.hook.depth + 100));
  assert.ok(state.fish.length + state.urchins.length + state.debris.length < 150);
});

test('at 100 m/s, a grazing pass counts even when both step endpoints are clear', () => {
  const state = createRun({ seed: 3, hookLevel: 1, sinkerLevel: 1, mode: 'endless' });
  const stageDepth = ENDLESS.speeds.slice(0, -1).reduce((distance, speed) =>
    distance + speed * ENDLESS.tierSeconds, 0);
  state.hook.depth = stageDepth + 1;
  state.endless.generatedTo = state.hook.depth + 1000;
  const depth = state.hook.depth + 2.5;
  const x = state.hook.x;
  state.score = 100;
  state.urchins = [{ id: 1, x: x + 31, depth, radius: SPAWN.urchinRadius }];
  state.debris = [{ id: 2, x: x - 35, depth, radius: DEBRIS.net.radius, kind: 'net' }];
  state.fish = [{ id: 3, x: x + 25, depth, baseDepth: depth, kind: 'silverling', move: 'linear',
    dir: 1, speed: 0, score: 10, radius: 12 }];

  const events = stepRun(state, 0.05, { targetX: x });
  assert.deepEqual(events.filter(event => ['debris', 'catch', 'hit'].includes(event.type)).map(event => event.type),
    ['debris', 'catch', 'hit']);
  assert.equal(state.endless.hits, 1);
  assert.equal(state.caught[0].kind, 'silverling');
  assert.ok(state.netTime > 0);
});

test('a run reports transitions in and out of safe water without ending', () => {
  const state = createRun({ seed: 1, hookLevel: 1, sinkerLevel: 1, mode: 'endless' });
  state.invuln = Infinity;
  const sections = [];
  for (let frame = 0; frame < 1800; frame += 1) {
    sections.push(...stepRun(state, 1 / 60, { targetX: 270 }).filter(event => event.type === 'section'));
  }
  assert.equal(state.phase, 'diving');
  assert.ok(sections.some(event => event.kind === 'safe'));
  assert.ok(sections.some(event => event.kind === 'slalom'));
  assert.ok(sections.some(event => event.kind === 'rare'));
});

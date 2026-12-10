import assert from 'node:assert/strict';
import test from 'node:test';
import { FISH, SPAWN, WORLD } from '../src/config.js';
import { createRng } from '../src/logic/rng.js';
import { generateWorld } from '../src/logic/world.js';

const world = (seed, startDepth = 0) => generateWorld(createRng(seed), { startDepth });
const species = new Map(FISH.map(fish => [fish.id, fish]));

test('a seed and starting depth define a reproducible world', () => {
  assert.deepEqual(world(42), world(42));
  assert.notDeepEqual(world(42), world(43));
});

test('species spawn within their depth ranges and directions and phases are valid', () => {
  for (const fish of world(42).fish) {
    const { minDepth, maxDepth } = species.get(fish.kind);
    assert.ok(fish.baseDepth >= minDepth && fish.baseDepth <= maxDepth);
    assert.equal(fish.depth, fish.baseDepth);
    assert.ok(fish.dir === 1 || fish.dir === -1);
    assert.ok(fish.phase >= 0 && fish.phase < 2 * Math.PI);
  }
});

for (const startDepth of [0, 135]) {
  test('spawn bounds, populations, and increasing IDs from ' + startDepth + ' m', () => {
    const { fish, urchins } = world(42, startDepth);
    const safeDepth = startDepth + SPAWN.urchinSafeMargin;
    for (const object of [...fish, ...urchins]) {
      assert.ok(object.x >= SPAWN.edgeMargin && object.x <= WORLD.width - SPAWN.edgeMargin);
      assert.ok(object.depth >= safeDepth && object.depth <= WORLD.maxDepth);
    }
    const ids = [...fish, ...urchins].map(object => object.id).sort((a, b) => a - b);
    assert.deepEqual(ids, Array.from({ length: ids.length }, (_, i) => i));
    for (let top = safeDepth; top < WORLD.maxDepth; top += SPAWN.bandMeters) {
      const bottom = Math.min(top + SPAWN.bandMeters, WORLD.maxDepth);
      const inBand = object => object.depth >= top && object.depth < bottom;
      const hazards = urchins.filter(inBand).length;
      assert.ok(hazards >= SPAWN.urchinMin && hazards <= SPAWN.urchinMin + 1);
      assert.equal(fish.filter(inBand).length, SPAWN.fishPerBand);
    }
  });
}


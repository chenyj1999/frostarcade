import { DEBRIS, FISH, SPAWN, STAGES } from '../config.js';
import { createRng } from './rng.js';
import { generateWorld } from './world.js';

const lanes = [45, 120, 195, 270, 345, 420, 495];

export function stagePlan(stage) {
  if (stage <= STAGES.length) return STAGES[stage - 1];

  // Course geometry stays the same on retries of a numbered stage.
  const rng = createRng(stage);
  const startDepth = 125 + Math.floor(rng() * 31);
  const requiredKind = FISH[2 + Math.floor(rng() * 4)].id;
  const rows = [];
  let gap = 270;
  for (let slot = 0; slot < 7; slot += 1) {
    const options = lanes.filter(x => x !== gap && Math.abs(x - gap) <= 150);
    gap = options[Math.floor(rng() * options.length)];
    rows.push([0.12 + 0.12 * slot, gap, 150]);
  }
  const featured = [1, 4].map(slot => [rows[slot][0] + 0.045, rows[slot][1]]);
  const debris = rows.flatMap(([at, opening], i) => {
    if (i % 2 === 0) return [];
    const otherLane = opening < 270 ? 405 : 135;
    return [[at + 0.065, otherLane, rng() < 0.5 ? 'net' : 'bag']];
  });

  return {
    startDepth, depthLimit: startDepth + 155, baseCapacity: 7, target: 6, speciesCount: FISH.length,
    requiredKind, rows, featured, debris,
  };
}

export function generateStageWorld(seed, plan, startDepth) {
  const distance = plan.depthLimit - startDepth;
  const depthAt = fraction => startDepth + SPAWN.urchinSafeMargin
    + fraction * (distance - SPAWN.urchinSafeMargin);
  const featured = (plan.featured ?? []).map(([at, x]) => ({
    kind: plan.requiredKind, x, depth: depthAt(at),
  }));
  const species = FISH.slice(0, plan.speciesCount).filter(fish => fish.id !== plan.requiredKind);
  const world = generateWorld(createRng(seed), {
    startDepth, endDepth: plan.depthLimit, species, useSpeciesDepth: false,
    randomUrchins: false, featured,
  });
  let id = world.fish.length;

  for (const [at, gap, opening] of plan.rows) {
    for (const x of lanes) {
      if (Math.abs(x - gap) < opening / 2) continue;
      world.urchins.push({ id: id++, x, depth: depthAt(at), radius: SPAWN.urchinRadius });
    }
  }
  for (const [at, x, kind] of plan.debris ?? []) {
    world.debris.push({ id: id++, x, depth: depthAt(at), kind, radius: DEBRIS[kind].radius });
  }

  return world;
}

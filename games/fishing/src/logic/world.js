import { FISH, SPAWN, WORLD } from '../config.js';

function chooseSpecies(rng, species) {
  let draw = rng() * species.reduce((total, fish) => total + fish.weight, 0);
  for (const fish of species) {
    draw -= fish.weight;
    if (draw < 0) return fish;
  }
}

function buildFish(rng, species, id, x, depth, feature) {
  const { id: kind, radius, score, speed, move } = species;
  const fish = {
    id, kind, x, baseDepth: depth, depth,
    dir: rng() < 0.5 ? -1 : 1,
    phase: move === 'wave' ? rng() * 2 * Math.PI : 0,
    radius, score, speed, move,
  };
  if (feature) {
    fish[feature] = true;
    fish.patrolLeft = Math.max(radius, x - 24);
    fish.patrolRight = Math.min(WORLD.width - radius, x + 24);
  }
  return fish;
}

export function generateWorld(rng, {
  startDepth, spawnFrom = startDepth + SPAWN.urchinSafeMargin, endDepth = WORLD.maxDepth,
  firstId = 0, extendDeepSpecies = false, species = FISH, useSpeciesDepth = true,
  randomUrchins = true, featured = [],
}) {
  const fish = [];
  const urchins = [];
  const debris = [];
  let id = firstId;
  const randomX = () => SPAWN.edgeMargin + rng() * (WORLD.width - 2 * SPAWN.edgeMargin);

  for (let top = spawnFrom; top < endDepth; top += SPAWN.bandMeters) {
    const bottom = Math.min(top + SPAWN.bandMeters, endDepth);
    const bandDepth = () => top + rng() * (bottom - top);
    const objectives = featured.filter(item => item.depth >= top && item.depth < bottom);
    for (const { x, depth, kind, feature = 'objective' } of objectives) {
      fish.push(buildFish(rng, FISH.find(item => item.id === kind), id++, x, depth, feature));
    }
    for (let i = objectives.length; i < SPAWN.fishPerBand; i += 1) {
      const depth = bandDepth();
      const available = useSpeciesDepth ? species.filter(({ minDepth, maxDepth }) =>
        depth >= minDepth && (depth <= maxDepth || (extendDeepSpecies && maxDepth === WORLD.maxDepth))) : species;
      const type = chooseSpecies(rng, available);
      if (type) fish.push(buildFish(rng, type, id++, randomX(), depth, false));
    }

    if (randomUrchins) {
      const count = SPAWN.urchinMin + Number(rng() < SPAWN.urchinExtraChance);
      for (let i = 0; i < count; i += 1) {
        urchins.push({ id: id++, x: randomX(), depth: bandDepth(), radius: SPAWN.urchinRadius });
      }
    }
  }

  return { fish, urchins, debris };
}

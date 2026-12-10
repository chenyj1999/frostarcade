import { DEBRIS, ENDLESS, FISH, SPAWN, WORLD } from '../config.js';
import { createRng } from './rng.js';
import { generateWorld } from './world.js';

export const ENDLESS_SECTIONS = {
  safe: '安全區',
  scatter: '零星海膽',
  slalom: '交錯漁網',
  rare: '稀有魚航道',
};

const patterns = [
  { kind: 'scatter', spots: [88, 142, 105, 321, 178, 117, 256] },
  { kind: 'slalom', spots: [105, 184, 274, 365, 424, 330, 240] },
  { kind: 'rare', spots: [240, 305, 373, 344, 400, 268, 163] },
];
const cycleSeconds = ENDLESS.waveSeconds + ENDLESS.restSeconds;
const bands = [];
let distance = 0;
for (const [tier, speed] of ENDLESS.speeds.entries()) {
  bands.push({ distance, time: tier * ENDLESS.tierSeconds, speed });
  distance += speed * ENDLESS.tierSeconds;
}

export function endlessSpeedAt(traveled) {
  return bands.findLast(entry => entry.distance <= traveled)?.speed ?? bands[0].speed;
}

export function endlessSightDepthAt(traveled) {
  const index = Math.max(0, bands.findLastIndex(entry => entry.distance <= traveled));
  const current = bands[index];
  const next = bands[index + 1];
  const defaultDepth = (WORLD.height - WORLD.hookScreenY) / WORLD.pxPerMeter;
  const currentDepth = Math.max(defaultDepth, current.speed * ENDLESS.previewSeconds);
  if (!next) return currentDepth;

  // Start widening earlier so easing still covers the original preview throughout the shift.
  const leadDistance = current.speed * ENDLESS.previewLeadSeconds * 1.5;
  const progress = Math.max(0, 1 - (next.distance - traveled) / leadDistance);
  const eased = progress * progress * (3 - 2 * progress);
  const nextDepth = Math.max(defaultDepth, next.speed * ENDLESS.previewSeconds);
  return currentDepth + (nextDepth - currentDepth) * eased;
}

function timeAtDistance(traveled) {
  const entry = bands.findLast(item => item.distance <= traveled) ?? bands[0];
  return entry.time + (traveled - entry.distance) / entry.speed;
}

function distanceAtTime(time) {
  const entry = bands.findLast(item => item.time <= time) ?? bands[0];
  return entry.distance + (time - entry.time) * entry.speed;
}

function patternAt(index, seed) {
  return patterns[(index + (seed >>> 0) % patterns.length) % patterns.length];
}

export function endlessSectionAt(traveled, seed) {
  const waveTime = timeAtDistance(traveled) - ENDLESS.introSeconds;
  if (waveTime < 0) return { kind: 'safe', wave: 0 };

  const index = Math.floor(waveTime / cycleSeconds);
  const inWave = waveTime - index * cycleSeconds < ENDLESS.waveSeconds;
  return { kind: inWave ? patternAt(index, seed).kind : 'safe', wave: index + 1 };
}

export function endlessSafeBands(first, last) {
  const firstTime = timeAtDistance(Math.max(0, first));
  const lastTime = timeAtDistance(last);
  const result = [];
  if (firstTime < ENDLESS.introSeconds) result.push([0, distanceAtTime(ENDLESS.introSeconds)]);
  const index = Math.max(0, Math.floor((firstTime - ENDLESS.introSeconds) / cycleSeconds));
  for (let wave = index; ; wave += 1) {
    const start = ENDLESS.introSeconds + wave * cycleSeconds + ENDLESS.waveSeconds;
    if (start >= lastTime) break;
    const end = start + ENDLESS.restSeconds;
    if (end > firstTime) result.push([distanceAtTime(start), distanceAtTime(end)]);
  }
  return result;
}

function waveLayout(index, seed, startDepth) {
  const pattern = patternAt(index, seed);
  const rng = createRng(seed + Math.imul(index + 1, 0x85ebca6b));
  const mirror = rng() < 0.5;
  const xAt = x => mirror ? WORLD.width - x : x;
  const startTime = ENDLESS.introSeconds + index * cycleSeconds;
  const minDepth = startDepth + distanceAtTime(startTime);
  const maxDepth = startDepth + distanceAtTime(startTime + ENDLESS.waveSeconds);
  const first = timeAtDistance(Math.max(minDepth + ENDLESS.wavePadding - startDepth, SPAWN.urchinSafeMargin));
  const last = timeAtDistance(maxDepth - ENDLESS.wavePadding - startDepth);
  const count = Math.min(pattern.spots.length, 1 + Math.floor((last - first) / ENDLESS.obstacleInterval));
  if (count < 1) return { urchins: [], debris: [], featured: [] };

  const urchins = [];
  const debris = [];
  const featured = [];
  const riskX = 420;
  const bonusIndex = Math.floor(count / 2);
  for (let i = 0; i < count; i += 1) {
    const slot = count === 1 ? (first + last) / 2 : first + (last - first) * i / (count - 1);
    const jitter = (rng() - 0.5) * 0.14;
    const time = Math.min(last, Math.max(first, slot + jitter));
    const depth = startDepth + distanceAtTime(time);
    const bonus = pattern.kind === 'rare' && i === bonusIndex;
    let x = pattern.spots[i] + (rng() * 2 - 1) * ENDLESS.lateralScatter;
    if (bonus) x = Math.min(x, riskX - 70);
    urchins.push({ x: xAt(x), depth, radius: SPAWN.urchinRadius });

    if (pattern.kind === 'slalom' && (i === 1 || i === 4) && time + 0.23 <= last) {
      const kind = i === 1 ? 'net' : 'bag';
      const otherSide = x < WORLD.width / 2 ? x + 180 : x - 180;
      debris.push({ x: xAt(otherSide), depth: startDepth + distanceAtTime(time + 0.23), kind, radius: DEBRIS[kind].radius });
    }
    if (bonus) {
      const fish = FISH.findLast(type => depth >= type.minDepth && (depth <= type.maxDepth || type.maxDepth === WORLD.maxDepth));
      if (fish) featured.push({ x: xAt(riskX), depth, kind: fish.id, feature: 'bonus' });
    }
  }
  return { urchins, debris, featured };
}

export function generateEndlessChunk({ seed, chunk, startDepth, firstDepth, lastDepth, firstId }) {
  const rng = createRng(seed + Math.imul(chunk, 0x9e3779b9));
  const firstWave = Math.max(0, Math.floor((timeAtDistance(firstDepth - startDepth) - ENDLESS.introSeconds) / cycleSeconds));
  const lastWave = Math.floor((timeAtDistance(lastDepth - startDepth) - ENDLESS.introSeconds) / cycleSeconds);
  const contains = item => item.depth >= firstDepth && item.depth < lastDepth;
  const featured = [];
  const obstacles = [];
  const trash = [];
  for (let index = firstWave; index <= lastWave; index += 1) {
    const layout = waveLayout(index, seed, startDepth);
    featured.push(...layout.featured.filter(contains));
    obstacles.push(...layout.urchins.filter(contains));
    trash.push(...layout.debris.filter(contains));
  }

  const world = generateWorld(rng, {
    spawnFrom: firstDepth, endDepth: lastDepth, firstId,
    extendDeepSpecies: true, randomUrchins: false, featured,
  });
  let id = firstId + world.fish.length;
  for (const item of obstacles) world.urchins.push({ id: id++, ...item });
  for (const item of trash) world.debris.push({ id: id++, ...item });
  return world;
}

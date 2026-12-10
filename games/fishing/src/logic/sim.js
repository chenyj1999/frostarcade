import { DEBRIS, DIVE, ENDLESS, HOOK, RULES, SPAWN, STAGE_MIN_DIVE_METERS, STAGES, TRAITS, UPGRADES, WAVE, WORLD } from '../config.js';
import { endlessSectionAt, endlessSightDepthAt, endlessSpeedAt, generateEndlessChunk } from './endless.js';
import { createRng } from './rng.js';
import { fishScore } from './scoring.js';
import { generateStageWorld, stagePlan } from './stages.js';
import { capacityForLevel, startDepthForLevel } from './upgrades.js';
import { generateWorld } from './world.js';

const tau = 2 * Math.PI;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createRun({ seed, hookLevel, sinkerLevel, mode = 'classic', stage = 1, trait = null }) {
  const plan = mode === 'campaign' ? stagePlan(stage) : null;
  const equipmentDepth = startDepthForLevel(sinkerLevel) + (trait === 'heavy' ? TRAITS.heavy.startDepthBonus : 0);
  const startDepth = plan
    ? Math.min(plan.startDepth + equipmentDepth, plan.depthLimit - STAGE_MIN_DIVE_METERS)
    : equipmentDepth;
  const depthLimit = mode === 'endless' ? Infinity : (plan?.depthLimit ?? WORLD.maxDepth);
  const capacityBonus = plan ? plan.baseCapacity - UPGRADES.hook.baseCapacity : 0;
  const state = {
    mode,
    stage,
    target: plan?.target,
    requiredKind: plan?.requiredKind ?? null,
    objectiveCaught: 0,
    trait,
    guarded: trait === 'guard',
    brakeUsed: false,
    brakeTime: 0,
    netTime: 0,
    bagTime: 0,
    reelSpeed: HOOK.reelSpeed,
    depthLimit,
    phase: 'diving',
    time: 0,
    hook: { x: WORLD.width / 2, depth: startDepth },
    capacity: capacityForLevel(hookLevel) + capacityBonus,
    caught: [],
    fish: [],
    urchins: [],
    debris: [],
    score: 0,
    penalties: 0,
    combo: 0,
    invuln: 0,
    startDepth,
  };

  if (mode === 'endless') {
    state.endless = {
      seed,
      nextChunk: 0,
      nextId: 0,
      generatedTo: startDepth + SPAWN.urchinSafeMargin,
      banked: new Map(),
      bankedTotal: 0,
      hits: 0,
      contacts: new Set(),
      forced: false,
      section: endlessSectionAt(0, seed),
    };
    fillEndlessView(state);
  } else if (plan) {
    Object.assign(state, generateStageWorld(seed, plan, startDepth));
  } else {
    Object.assign(state, generateWorld(createRng(seed), { startDepth, endDepth: depthLimit }));
  }
  return state;
}

function fillEndlessView(state) {
  const sightDepth = endlessSightDepthAt(state.hook.depth - state.startDepth);
  const target = state.hook.depth + Math.max(ENDLESS.lookAhead, sightDepth + SPAWN.bandMeters);
  while (state.endless.generatedTo < target) extendEndlessWorld(state);
}

function extendEndlessWorld(state) {
  const stream = state.endless;
  const spawnFrom = stream.generatedTo;
  const endDepth = spawnFrom + ENDLESS.chunkDepth;
  const { fish, urchins, debris } = generateEndlessChunk({
    seed: stream.seed, chunk: stream.nextChunk, startDepth: state.startDepth,
    firstDepth: spawnFrom, lastDepth: endDepth, firstId: stream.nextId,
  });

  const horizon = state.hook.depth - ENDLESS.keepAbove;
  state.fish = state.fish.filter(item => item.baseDepth >= horizon);
  state.urchins = state.urchins.filter(item => item.depth >= horizon);
  state.debris = state.debris.filter(item => item.depth >= horizon);
  state.fish.push(...fish);
  state.urchins.push(...urchins);
  state.debris.push(...debris);
  stream.generatedTo = endDepth;
  stream.nextChunk += 1;
  stream.nextId += fish.length + urchins.length + debris.length;
}

function countCatches(totals, caught) {
  for (const { kind } of caught) {
    totals.set(kind, (totals.get(kind) ?? 0) + 1);
  }
}

function bankCatches(state, events) {
  const stream = state.endless;
  countCatches(stream.banked, state.caught);
  stream.bankedTotal += state.caught.length;
  state.caught = [];
  events.push({ type: 'bank', total: stream.bankedTotal });
}

export function finishEndlessRun(state) {
  if (state.mode !== 'endless' || state.phase !== 'diving') return false;

  state.phase = 'result';
  return true;
}

export function pullLine(state) {
  if (state.mode === 'classic' || state.phase !== 'diving' || state.brakeUsed) return false;

  state.brakeUsed = true;
  state.brakeTime = DIVE.brakeSeconds;
  return true;
}

export function lateralSpeed(state) {
  const equipped = state.trait === 'light' ? TRAITS.light.lateralFactor : 1;
  const slowed = state.netTime > 0 ? DEBRIS.net.lateralFactor : 1;
  return HOOK.lateralMaxSpeed * equipped * slowed;
}

function normalDescentSpeed(state) {
  if (state.mode === 'classic') return HOOK.descendSpeed;
  const traveled = state.hook.depth - state.startDepth;
  if (state.endless) return endlessSpeedAt(traveled);
  const progress = traveled / (state.depthLimit - state.startDepth);
  const [middle, fast] = DIVE.campaign;
  if (progress < middle) return DIVE.speeds[0];
  if (progress < fast) return DIVE.speeds[1];
  return state.mode === 'campaign' && state.stage > STAGES.length
    ? DIVE.generatedMaxSpeed : DIVE.speeds[2];
}

export function descentSpeed(state) {
  return normalDescentSpeed(state) * (state.brakeTime > 0 ? DIVE.brakeFactor : 1);
}

function moveFish(fish, time, dt, trackMotion) {
  if (trackMotion) {
    fish.previousX = fish.x;
    fish.previousDepth = fish.depth;
  }
  const left = fish.patrolLeft ?? fish.radius;
  const right = fish.patrolRight ?? WORLD.width - fish.radius;
  fish.x = clamp(fish.x + fish.dir * fish.speed * dt, left, right);
  if (fish.x === left) fish.dir = 1;
  if (fish.x === right) fish.dir = -1;
  if (fish.move === 'wave') {
    fish.depth = fish.baseDepth + Math.sin(time * tau * WAVE.frequencyHz + fish.phase) * WAVE.amplitudeMeters;
  }
}

function overlaps(hook, object) {
  const dx = hook.x - object.x;
  const dy = (hook.depth - object.depth) * WORLD.pxPerMeter;
  return dx ** 2 + dy ** 2 < (HOOK.radius + object.radius) ** 2;
}

// Measure the minimum separation over the fixed step. At high speed both ends
// can be clear even when the path crossed an object's collision circle.
function sweptOverlap(hook, object, previousHook) {
  if (!previousHook) return overlaps(hook, object);

  const fromX = previousHook.x - (object.previousX ?? object.x);
  const fromY = (previousHook.depth - (object.previousDepth ?? object.depth)) * WORLD.pxPerMeter;
  const deltaX = hook.x - object.x - fromX;
  const deltaY = (hook.depth - object.depth) * WORLD.pxPerMeter - fromY;
  const squaredLength = deltaX ** 2 + deltaY ** 2;
  const nearest = squaredLength === 0 ? 0 : clamp(-(fromX * deltaX + fromY * deltaY) / squaredLength, 0, 1);
  return (fromX + nearest * deltaX) ** 2 + (fromY + nearest * deltaY) ** 2 < (HOOK.radius + object.radius) ** 2;
}

function checkDebris(state, events, previousHook) {
  const index = state.debris.findIndex(item => sweptOverlap(state.hook, item, previousHook));
  if (index === -1) return;

  const [{ kind }] = state.debris.splice(index, 1);
  if (kind === 'net') {
    state.netTime = DEBRIS.net.seconds;
  } else if (state.guarded) {
    state.guarded = false;
    events.push({ type: 'guard' });
    return;
  } else {
    state.bagTime = DEBRIS.bag.seconds;
  }
  events.push({ type: 'debris', kind });
}

function checkCatches(state, events, previousHook) {
  const freeCapacity = state.capacity - Number(state.bagTime > 0);
  for (let i = 0; i < state.fish.length && state.caught.length < freeCapacity;) {
    const fish = state.fish[i];
    if (!sweptOverlap(state.hook, fish, previousHook)) {
      i += 1;
      continue;
    }
    const gained = fishScore(fish.score, fish.depth, state.combo);
    state.fish.splice(i, 1);
    state.caught.push({ kind: fish.kind, score: gained });
    if (fish.kind === state.requiredKind) state.objectiveCaught += 1;
    state.score += gained;
    state.combo += 1;
    events.push({ type: 'catch', kind: fish.kind, gained, combo: state.combo });
  }
}

function checkHazard(state, events, previousHook) {
  if (state.endless) {
    const contacts = new Set();
    let hit = false;
    for (const urchin of state.urchins) {
      const id = urchin.id ?? urchin;
      if (overlaps(state.hook, urchin)) contacts.add(id);
      if (!state.endless.contacts.has(id) && sweptOverlap(state.hook, urchin, previousHook)) hit = true;
    }
    state.endless.contacts = contacts;
    if (state.invuln > 0 || !hit) return;
  } else if (state.invuln > 0 || !state.urchins.some(urchin => overlaps(state.hook, urchin))) {
    return;
  }

  const amount = Math.min(state.score, RULES.hitPenalty);
  state.score -= amount;
  state.penalties += amount;
  state.combo = 0;
  state.invuln = RULES.invulnSeconds;
  events.push({ type: 'hit', amount });
  if (state.endless) state.endless.hits += 1;
}

export function stepRun(state, dt, { targetX } = {}) {
  const events = [];
  if (state.phase === 'result') return events;

  dt = clamp(dt, 0, 0.05);
  const { hook } = state;
  const previousHook = state.endless ? { ...hook } : null;
  const maxTravel = lateralSpeed(state) * dt;
  state.time += dt;
  state.invuln = Math.max(0, state.invuln - dt);
  // Remove rounding residue when the timer expires on a fixed step.
  if (state.invuln < 1e-12) state.invuln = 0;
  state.netTime = Math.max(0, state.netTime - dt);
  state.bagTime = Math.max(0, state.bagTime - dt);
  hook.x += clamp((targetX ?? hook.x) - hook.x, -maxTravel, maxTravel);
  hook.x = clamp(hook.x, HOOK.radius, WORLD.width - HOOK.radius);
  for (const fish of state.fish) moveFish(fish, state.time, dt, previousHook !== null);

  if (state.phase === 'diving') {
    const slowedTime = Math.min(dt, state.brakeTime);
    hook.depth += normalDescentSpeed(state) * (dt - slowedTime * (1 - DIVE.brakeFactor));
    state.brakeTime = Math.max(0, state.brakeTime - dt);
    checkDebris(state, events, previousHook);
    checkCatches(state, events, previousHook);
    checkHazard(state, events, previousHook);

    const full = state.caught.length >= state.capacity;
    if (state.endless) {
      if (full) bankCatches(state, events);
      const section = endlessSectionAt(hook.depth - state.startDepth, state.endless.seed);
      if (section.kind !== state.endless.section.kind) {
        state.endless.section = section;
        events.push({ type: 'section', ...section });
      }
      if (state.endless.hits >= ENDLESS.hitLimit) {
        state.endless.forced = true;
        finishEndlessRun(state);
        events.push({ type: 'finish' });
      } else {
        fillEndlessView(state);
      }
    } else if (full || hook.depth >= state.depthLimit) {
      hook.depth = Math.min(hook.depth, state.depthLimit);
      state.phase = 'reeling';
      if (state.mode === 'campaign') state.reelSpeed = Math.max(HOOK.reelSpeed, hook.depth / DIVE.maxReelSeconds);
      events.push({ type: 'reel', reason: full ? 'full' : 'bottom' });
    }
  } else {
    hook.depth -= state.reelSpeed * dt;
    if (hook.depth <= 0) {
      hook.depth = 0;
      state.phase = 'result';
      events.push({ type: 'finish' });
    }
  }
  return events;
}

export function computeResult(state) {
  const byKind = new Map(state.endless?.banked);
  countCatches(byKind, state.caught);
  const caughtTotal = (state.endless?.bankedTotal ?? 0) + state.caught.length;
  const result = {
    score: state.score,
    penalties: state.penalties,
    caught: Array.from(byKind, ([kind, count]) => ({ kind, count })),
    caughtTotal,
    tokens: Math.floor(state.score / RULES.tokenDivisor),
    isNewBest: false,
  };
  if (state.mode === 'campaign') {
    const cleared = caughtTotal >= state.target && (!state.requiredKind || state.objectiveCaught > 0);
    result.campaign = {
      stage: state.stage,
      target: state.target,
      cleared,
      requiredKind: state.requiredKind,
      objectiveCaught: state.objectiveCaught,
      nextStage: cleared && state.stage < Number.MAX_SAFE_INTEGER ? state.stage + 1 : null,
    };
  }
  if (state.endless) {
    result.maxDepth = Math.floor(state.hook.depth);
    result.forced = state.endless.forced;
  }
  return result;
}


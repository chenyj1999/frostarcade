import { createInput } from './input.js';
import { computeResult, createRun, finishEndlessRun, lateralSpeed, pullLine, stepRun } from './logic/sim.js';
import { tryUpgrade } from './logic/upgrades.js';
import { createRenderer } from './render.js';
import { loadProfile, saveProfile } from './storage.js';
import { createUi } from './ui.js';

const STEP = 1 / 60;
const MAX_STEPS = 5;
const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
let profile = loadProfile();
let state = null;
let paused = false;
let previousFrame = null;
let accumulator = 0;
let lastStatusDepth = -1;
let frameId = null;

const canPause = () => state !== null && state.phase !== 'result';
const isPlaying = () => canPause() && !paused;
const input = createInput(canvas, { isPlaying, canPause, togglePause, brake });
const ui = createUi({ start, menu, togglePause, upgrade, retry, nextStage, cashOut, brake });

function resetClock() {
  previousFrame = null;
  accumulator = 0;
}

function scheduleFrame() {
  if (frameId === null) frameId = window.requestAnimationFrame(frame);
}

function start(mode, stage = 1) {
  if (mode === 'campaign' && (!Number.isSafeInteger(stage) || stage < 1 || stage > profile.unlockedStage)) return;
  state = createRun({
    mode,
    stage,
    seed: Date.now(),
    hookLevel: profile.hookLevel,
    sinkerLevel: profile.sinkerLevel,
    trait: ui.selectedTrait(),
  });
  input.reset(state.hook.x);
  renderer.reset();
  paused = false;
  lastStatusDepth = -1;
  resetClock();
  ui.playing(state);
  ui.updateRun(state);
  resize();
  scheduleFrame();
}

function retry() {
  if (state?.phase === 'result') start(state.mode, state.stage);
}

function nextStage() {
  if (state?.phase !== 'result') return;
  const next = computeResult(state).campaign?.nextStage;
  if (next) start('campaign', next);
}

function brake() {
  if (!isPlaying() || !pullLine(state)) return;
  ui.updateRun(state, [{ type: 'brake' }]);
  draw();
}

function cashOut() {
  if (!isPlaying() || !finishEndlessRun(state)) return;
  finish();
  draw();
}

function menu() {
  state = null;
  paused = false;
  input.clear();
  renderer.reset();
  resetClock();
  ui.menu(profile);
  resize();
}

function togglePause() {
  if (!canPause()) return false;
  paused = !paused;
  input.clear();
  resetClock();
  if (paused) {
    ui.paused();
  } else {
    ui.playing(state);
    ui.updateRun(state);
    scheduleFrame();
  }
  return true;
}

function upgrade(kind) {
  if (state !== null) return;
  const purchase = tryUpgrade(profile, kind);
  if (!purchase.ok) return;
  profile = purchase.profile;
  saveProfile(undefined, profile);
  ui.upgraded(profile, kind);
}

function finish() {
  const result = computeResult(state);
  result.isNewBest = result.score > profile.bestScore;
  profile.tokens = Math.min(Number.MAX_SAFE_INTEGER, profile.tokens + result.tokens);
  profile.bestScore = Math.max(profile.bestScore, result.score);
  if (result.campaign?.nextStage) {
    profile.unlockedStage = Math.max(profile.unlockedStage, result.campaign.nextStage);
  }
  input.clear();
  saveProfile(undefined, profile);
  ui.result(result);
}

function draw() {
  renderer.draw(state);
}

function frame(now) {
  frameId = null;
  if (!isPlaying()) return;
  if (previousFrame !== null) {
    accumulator = Math.min(accumulator + (now - previousFrame) / 1000, STEP * MAX_STEPS);
  }
  previousFrame = now;

  for (let steps = 0; steps < MAX_STEPS && accumulator + 1e-9 >= STEP && isPlaying(); steps += 1) {
    accumulator = Math.max(0, accumulator - STEP);
    input.update(STEP, state.hook.x, lateralSpeed(state));
    const events = stepRun(state, STEP, { targetX: input.getTargetX() });
    renderer.handleEvents(state, events);
    const depth = Math.floor(state.hook.depth);
    if (depth !== lastStatusDepth || events.length > 0) {
      ui.updateRun(state, events);
      lastStatusDepth = depth;
    }

    if (state.phase === 'result') finish();
  }

  draw();
  if (isPlaying()) scheduleFrame();
}

function resize() {
  renderer.resize();
  draw();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && isPlaying()) togglePause();
});
window.addEventListener('resize', resize);
renderer.onMotionChange(draw);
ui.menu(profile, false);
resize();


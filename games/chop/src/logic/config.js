// P0 preserves the audited v1 values. Ranges are suggestions for later tuning.
export const CELL = 480; // World pixels per region, 400–600.
export const SAVE_KEY = 'shuanglin_save_v2';
export const LEGACY_SAVE_KEY = 'shuanglin_save_v1';
export const PREFS_KEY = 'shuanglin_prefs_v2';
export const LEGACY_SOUND_KEY = 'shuanglin_snd';
export const LOBBY_FOCUS_KEY = 'shuanglin_lobby_focus';

// Landmark coordinates, in world pixels. Keep landmarks inside their region.
export const POS = {
  WH:[5,92],UP:[95,104],SAW:[168,105],CAMP:[0,198],TURRET:[178,-95],
  H:[[-94,40],[-146,125],[-196,112],[-202,184]],
  CIRC_CAMP:[-100,100],CIRC_TENT:[100,100],
  TENTS:[[-120,150],[-60,150],[60,150],[120,150],[-110,215],[-55,215],[55,215],[110,215]]
};
export const PLAYER_START = [0, 27]; // Within the first cell, with a clear path to trees.
// The fixed opening grove. Keep 14–22 trees and leave routes to the warehouse.
export const OPENING_TREES = [
  [-22,9,'small'],[21,23,'small'],[-51,17,'small'],[53,20,'small'],
  [6,-16,'small',2],[-23,-25,'small',2],[37,-24,'small'],[-73,-18,'small'],
  [-54,-48,'mid'],[61,-44,'mid'],[-10,-66,'mid'],[21,-78,'mid'],
  [96,-56,'mid'],[-97,-58,'mid'],[81,-102,'big'],[-65,-89,'big']
];

// HP 1–20, yield 1–14 logs, regrowth 12–45 s, drawing radius 8–26 world px.
export const TREE_TYPES = {
  small:{hp:3,yield:3,resp:20,r:11},
  mid:{hp:6,yield:4,resp:24,r:14},
  big:{hp:10,yield:7,resp:30,r:18}
};

// Fixed construction costs in wood. Suggested progression is 1–2.2× per step.
export const STEP_COST = {
  cabin1:12, workbench:25, east_forest:45, turret1:55, // Suggested 10–18 / 20–40 / 35–70 / 40–90.
  cabin2:66, north_forest:78, sawmill:90, cabin3:107, cabin4:130, campfire:160
};
export const STEP_COST_RATIO_MAX = 2.2; // Maximum successive cost ratio, 1.8–2.5.
export const ENDLESS_BASE = 180; // Wood before endless multipliers, 160–245.
export const ENDLESS_MULT = 1.3; // Cost growth per endless step, 1.1–1.5.
export const ENDLESS_REGIONS = 120; // Number of precomputed region placements, 60–160.
export const MAX_TENTS = 8; // Supported by POS.TENTS, 4–8.
export const CHOP_INTERVAL_BASE = 0.6; // Seconds between hits before upgrades, 0.35–0.8.
export const MOVE_SWING_SPEED_MULT = 1; // Movement speed during the axe animation, 0.7–1.
export const CHOP_MOVING_RATE_MULT = 1; // Attack cooldown rate while moving, 0.6–1.25.
export const LOGGING_TOOLS = [
  { name:'拓荒木斧', cost:0, damage:1, unlock:null, sound:'chop' },
  { name:'寬刃木斧', cost:18, damage:2, unlock:'turret', sound:'tool_axe2' },
  { name:'雙刃木斧', cost:38, damage:3, unlock:'north', sound:'tool_axe3' },
  { name:'手鋸', cost:60, damage:4, unlock:'saw', sound:'tool_saw' },
  { name:'電鋸', cost:120, damage:5, unlock:'campfire', sound:'tool_chainsaw' }
];
export const BEAR_GAIT = { stride:34, lift:4.5, bob:1.1 };
export const BEAR_ART = { stride:34, pawRadius:2.5, legMaxReach:18, stepLift:2.2, idleLookPeriod:3.8, idleLookDuration:.75 }; // Render-only world px/seconds; keep the existing bear footprint and scale.
export const SAW_SPIN_SPEED = 7; // Sawmill blade radians/second while producing, 4–10.

export const PLAYER = {
  bag: 10, bagPerLevel: 5, // Logs, 8–16 starting and 3–8 per level.
  speed: 140, speedPerLevel: 0.08, speedCap: 3, // World px/s 110–175, gains 5–15%, cap 2–4×.
  moveFirstGain: 0.15, swingFirstMult: 0.75, // Initial effects 10–22%, 0.65–0.85× interval.
  swingPerLevel: 0.9, swingMin: 0.15, // Multiplier 0.8–0.95, floor 0.1–0.25 s.
  radius: 9, chopExtra: 16, // Collision 7–12 and reach extension 10–22 world px.
  pickup: 72, unload: 62 // Radii, 55–100 and 50–75 world px.
};
export const WORKER = {
  cap: 6, homeOffset: 24, // Logs 4–10, world px 15–35.
  speed: 95, radius: 8, // World px/s 70–120, radius 6–11 world px.
  efficiencyPerLevel: 0.1, efficiencyCap: 4, // Gain 5–20%, cap 2–5×.
  efficiencyFirstGain: 0.30, // First worker efficiency upgrade, 20–40%.
  firstSwing: 0.2, swing: 0.9, collect: 0.9, // Seconds, 0.1–0.4 / 0.5–1.2 / 0.5–1.2.
  pickup: 52, unload: 66, // Radii, 40–70 and 50–80 world px.
  stuckPeriod: 1, stuckDistance: 6, nudge: 18 // Seconds 0.8–2, world px 4–10 and 12–25.
};
export const UPGRADE = {
  firstCost: 10, cost: 18, costMultiplier: 1.6, // Wood 6–10 / 14–30 and growth 1.3–1.9×.
  levelCap: 5, panelRadius: 56, refresh: 0.25 // Levels 4–8, world px 45–70, seconds 0.1–0.35.
};
export const GUIDE = {
  idle: 8, nearTree: 150, ring: 19, arrowMargin: 32 // Seconds 6–12 and world px 120–180; ring 12–26, margin 20–42 CSS px.
};
export const SAVE_LIMITS = {
  maxLevel: 2048, endlessSteps: ENDLESS_REGIONS * 3 // Allow v1 long-run progress within safe finite simulation ranges.
};
export const BUILD = {
  targetClearance: 43, edgeOffset: 45, radius: 46, // World px, 40–70 / 30–55 / 35–60.
  paymentInterval: 0.04, paymentDivisor: 28, paymentFlight: 0.22, // Seconds 0.02–0.07 and 0.15–0.35, divisor 20–40.
  sawMultiplier: 2, campGain: 0.15 // Yield multiplier 1.5–3, gain per level 0.1–0.25.
};
export const FOREST = {
  openingCap: 18, regionCap: 18, totalCap: 140, attempts: 500, // Count 14–22 per region, total 100–160, attempts 300–800.
  edge: 34, reservedGap: 58, treeGap: 40, // World px 20–45 / 40–70 / 32–55.
  weights: [[.85,.15,0],[.5,.45,.05],[.25,.5,.25],[.1,.4,.5]], // Relative weights, each row totals 1.
  minScale: .92, maxScale: 1.08, treeCollisionScale: 0.7, // Visual spread 0.85–1.15, trunk scale 0.6–0.8×.
  respawnGap: 22, respawnDelay: 1.5 // World px 16–28, seconds 1–3.
};
export const GOLDEN = {
  chance:.08, multiplier:2, first:[60,80], intervalMean:75, intervalMin:45, // 4–15%, 1.5–3×, fixed first, then mean 60–100 s and min 30–60 s.
  life:30, hp:8, wood:12, radius:14, near:160, minimumDistance:40, attempts:80 // Seconds 20–40, HP 6–10, wood 8–16, world px 10–18 / 120–180 / 30–55, attempts 30–120.
};
export const MILESTONE = {
  banner:1.5, camera:0.8, cameraBlend:.60, reveal:1.2, particles:30, bounce:.65 // Seconds 1.2–2 / .5–1 / .8–1.6 / .4–.9, camera .35–.7×, 18–38 particles.
};
export const THREAT = {
  firstDelay:20, warning:3, waveInterval:[60,90], waveCounts:[1,1,2,2,3], // Seconds 15–40 / 2–5 / 50–120, 1–3 bears per wave.
  hp:6, speed:55, radius:13, reach:25, attackInterval:1.5, life:25, // HP 4–9, world px/s 40–70, world px 10–16 / 18–30, seconds 1.2–2 / 20–35.
  stun:3, spillMax:3, spillRatio:.30, spillCap:96, wood:8, // Seconds 2–4, logs 2–4, fraction .2–.4, protected count 60–140, reward 6–12.
  turretRange:110, turretInterval:.8, turretDamage:1, trail:.18, entrySpacing:26 // World px 90–140, seconds .6–1.0, HP 1–2, seconds .1–.25, world px 22–34.
};
export const LOG = {
  cap: 140, minScatter: 30, maxScatter: 70, // Count 100–160, world px/s 20–100.
  bounce: 0.35, heightMin: 28, heightMax: 40, drag: 0.02, // Seconds 0.3–0.55, world px 24–46, drag 0.01–0.06.
  pickupSpeed: 160, pickupAcceleration: 700, pickupEnd: 10, // World px/s 120–220, px/s² 500–950, px 6–14.
  life: 90, targetHeight: 16, // Seconds 60–120, world px 12–20.
  unloadFactor: 2.2, unloadMin: 0.025, unloadMax: 0.08, unloadFlight: 0.28, // Factor 1.5–3, seconds 0.02–0.1 / 0.18–0.38.
  width: 12, heightOnGround: 5.5 // World px, 10–14 × 5–6.5.
};
export const VIEW = {
  dpr: 2, referenceHeight: 640, scaleMin: 0.7, scaleMax: 1.8, // DPR 1–3, CSS px 540–760, scale 0.65–2.
  follow: 8, tile: 120, warehouseRing: 58, axeUpgradeScale: 1.15, // Follow 5–12/s, world px 80–160 / 48–70, axe 1.1–1.3×.
  phoneBreakpoint: 480, phonePlayerMinCss: 50, playerHeight: 36.1, phoneMaxWorld: 300, // CSS px 420–520 / 46–60, measured character world px, world view 250–300.
  footprintStep: 18, footprintLife: 4, footprintMax: 40, // World px 14–28, seconds 2–5, count 24–48.
  flakes: 60, touchFlakes: 30, flakeSpeeds: [9, 21], // Counts 40–60 / 20–30, near/far CSS px/s 6–28.
  bagVisualMax: 40, bagLayerHeight: 3, bagLabel: 15 // Logs 24–40, world px 2.5–4 / 13–18.
};
export const INPUT = {
  touchRadius: 54, touchDeadZone: 8, moveDeadZone: 0.12 // CSS px 40–70 / 4–14, normalized 0.08–0.2.
};
export const TIMING = {
  frameMax: 0.05, autosave: 5, toastMs: 3600, // Seconds 0.03–0.06 / 3–10, toast 2400–4400 ms.
  swingFx: 0.18, fall: 0.3, pulse: 0.12, pickSound: 0.04 // Effect seconds, 0.08–0.5.
};
export const PARTICLES = { hit: 3, fell: 10, build: 26, unlock: 30, maxTexts: 41, cap: 300 }; // 2–32 particles per effect, 41 text labels and 300 particles globally.
export const FX = {
  stop: 50, specialStop: 80, // Milliseconds, 0–80 and 0–110.
  shake: 3, strongShake: 5, shakeMs: 140, shakeFalloff: 4.5, // CSS px 0–5 / 0–8, ms 100–200, decay exponent 3–6.
  hitCombo: 1.2, pickCombo: .4, hitPitch: 7, pickPitch: 12, // Seconds .8–1.6 /.25–.6, semitones 4–9 / 7–12.
  footsteps: .28, bagPulse: .44, rejectPulse: .24 // Seconds .22–.38 / .3–.6 / .16–.3.
};
export const AUDIO = {
  bpm:70, musicGain:.04, windGain:.02, fade:1.5, // BPM 60–85, gains 0–.04 / 0–.02, seconds 1–2.
  windFilter:350, footFilter:850, footGain:.035, noiseSeconds:2, // Hz 220–600 / 600–1200, gain .015–.05, seconds 1–3.
  notes:[0,2,4,7,9,7,4,2,0,4,7,9,12,9,7,4], base:196, // Pentatonic semitones, base frequency 160–240 Hz.
  voices:{
    chop:[170,.07,'sawtooth',.06,-70], fell:[110,.22,'triangle',.09,-60],
    pick:[620,.05,'triangle',.04], give:[420,.05,'square',.025,120],
    pay:[300,.04,'square',.02,60], full:[870,.11,'sine',.08,-110],
    reject:[115,.12,'triangle',.065,-45], warning:[220,.22,'square',.045,65],
    golden:[523,.25,'triangle',.08,160], bear:[135,.20,'triangle',.075,-55],
    tool_axe2:[185,.09,'triangle',.07,-45], tool_axe3:[125,.14,'triangle',.08,-35],
    tool_saw:[680,.055,'sawtooth',.035,-120], tool_chainsaw:[92,.18,'sawtooth',.065,55]
  }, // Frequency 90–900 Hz, seconds .04–.25, gain .02–.1, slide within ±180 Hz.
  chord:[392,523,784], chordSpacing:.11 // Hz 300–900, onset spacing .08–.14 seconds.
};
export const HAPTICS = { fell:8, full:20, delivery:12, build:[20,30,40],
  critical:15, bear_attack:25 }; // Milliseconds 5–30 for a pulse, 15–45 per pattern entry.

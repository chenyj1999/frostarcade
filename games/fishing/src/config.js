export const WORLD = { width: 540, height: 960, pxPerMeter: 8, maxDepth: 300, hookScreenY: 240 };

export const HOOK = {
  descendSpeed: 12,
  reelSpeed: 36,
  lateralMaxSpeed: 420,
  radius: 14,
};

export const RULES = {
  hitPenalty: 40,
  invulnSeconds: 1,
  comboStep: 0.1,
  comboMax: 0.5,
  depthBonusDivisor: 200,
  tokenDivisor: 10,
};

export const UPGRADES = {
  maxLevel: 10,
  hook: { baseCapacity: 2, perLevel: 1 },
  sinker: { startDepthPerLevel: 15 },
  firstCost: 15,
  baseCost: 50,
  costGrowth: 1.5,
};

export const SPAWN = {
  bandMeters: 10,
  fishPerBand: 2,
  urchinMin: 1,
  urchinExtraChance: 0.4,
  urchinSafeMargin: 8,
  urchinRadius: 18,
  edgeMargin: 40,
};

export const FISH = [
  { id: 'silverling', name: '銀小魚',   minDepth: 0,   maxDepth: 80,  score: 10,  speed: 70,  radius: 12, weight: 5, move: 'linear' },
  { id: 'bluetang',   name: '藍紋倒吊', minDepth: 10,  maxDepth: 120, score: 20,  speed: 90,  radius: 16, weight: 4, move: 'wave' },
  { id: 'redfin',     name: '紅鰭魚',   minDepth: 30,  maxDepth: 160, score: 35,  speed: 120, radius: 14, weight: 3, move: 'linear' },
  { id: 'bass',       name: '黑鱸',     minDepth: 60,  maxDepth: 220, score: 60,  speed: 80,  radius: 22, weight: 3, move: 'wave' },
  { id: 'trout',      name: '斑點鱒',   minDepth: 100, maxDepth: 260, score: 100, speed: 110, radius: 26, weight: 2, move: 'linear' },
  { id: 'lantern',    name: '燈籠魚',   minDepth: 180, maxDepth: 300, score: 200, speed: 60,  radius: 24, weight: 1, move: 'wave' },
];

export const STAGE_MIN_DIVE_METERS = 60;

export const DIVE = {
  // Fractions of a campaign dive.
  campaign: [0.3, 0.63],
  speeds: [HOOK.descendSpeed, 18, 24],
  generatedMaxSpeed: 28,
  maxReelSeconds: 2.5,
  brakeSeconds: 0.5,
  brakeFactor: 0.4,
};

export const TRAITS = {
  guard: { name: '防纏魚鉤' },
  light: { name: '輕線', lateralFactor: 1.22 },
  heavy: { name: '重錘', startDepthBonus: 12 },
};

export const DEBRIS = {
  net: { name: '廢漁網', radius: 22, seconds: 1.2, lateralFactor: 0.55 },
  bag: { name: '塑膠袋', radius: 16, seconds: 2.5 },
};

export const STAGES = [
  {
    startDepth: 0, depthLimit: 100, baseCapacity: 4, target: 3, speciesCount: 2,
    rows: [[0.22, 270, 235], [0.49, 195, 220], [0.76, 345, 220]],
  },
  {
    startDepth: 35, depthLimit: 175, baseCapacity: 5, target: 4, speciesCount: 3, requiredKind: 'redfin',
    rows: [[0.18, 345, 185], [0.38, 420, 180], [0.53, 270, 190],
      [0.71, 120, 180], [0.86, 195, 180]],
    featured: [[0.27, 405], [0.68, 125]],
  },
  {
    startDepth: 90, depthLimit: 240, baseCapacity: 6, target: 5, speciesCount: 5,
    rows: [[0.16, 195, 165], [0.31, 345, 160], [0.59, 420, 170], [0.8, 195, 155]],
    debris: [[0.24, 290, 'net'], [0.45, 380, 'bag'], [0.63, 135, 'net'], [0.87, 315, 'bag']],
  },
  {
    startDepth: 155, depthLimit: WORLD.maxDepth, baseCapacity: 7, target: 6,
    speciesCount: 6, requiredKind: 'lantern',
    rows: [[0.14, 195, 155], [0.29, 345, 155], [0.44, 420, 145],
      [0.56, 270, 160], [0.71, 120, 145], [0.85, 270, 160]],
    featured: [[0.37, 395], [0.68, 135]],
    debris: [[0.21, 315, 'bag'], [0.47, 280, 'net'], [0.64, 320, 'bag'], [0.8, 125, 'net']],
  },
];

export const ENDLESS = {
  chunkDepth: 120,
  lookAhead: 100,
  keepAbove: 36,
  hitLimit: 3,
  speeds: [12, 20, 32, 50, 72, 100],
  previewSeconds: 2.3,
  previewLeadSeconds: 0.8,
  cameraNearMeters: 8,
  tierSeconds: 5.6,
  introSeconds: 2,
  waveSeconds: 5.2,
  restSeconds: 1.6,
  wavePadding: 5.2,
  obstacleInterval: 0.65,
  lateralScatter: 38,
};

export const WAVE = { amplitudeMeters: 2, frequencyHz: 0.4 };


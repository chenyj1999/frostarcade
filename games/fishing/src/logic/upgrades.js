import { UPGRADES } from '../config.js';

export function capacityForLevel(level) {
  return UPGRADES.hook.baseCapacity + (level - 1) * UPGRADES.hook.perLevel;
}

export function startDepthForLevel(level) {
  return (level - 1) * UPGRADES.sinker.startDepthPerLevel;
}

export function upgradeCost(level) {
  if (level === 1) return UPGRADES.firstCost;
  return Math.round(UPGRADES.baseCost * UPGRADES.costGrowth ** (level - 1));
}

export function createProfile() {
  return { tokens: 0, bestScore: 0, hookLevel: 1, sinkerLevel: 1, unlockedStage: 1 };
}

export function tryUpgrade(profile, kind) {
  const next = { ...profile };
  const levelKey = kind === 'hook' ? 'hookLevel' : 'sinkerLevel';
  const level = next[levelKey];
  if (level >= UPGRADES.maxLevel) return { profile: next, ok: false, reason: 'maxLevel' };

  const cost = upgradeCost(level);
  if (next.tokens < cost) return { profile: next, ok: false, reason: 'noTokens' };

  next.tokens -= cost;
  next[levelKey] += 1;
  return { profile: next, ok: true };
}


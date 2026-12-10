import { RULES } from '../config.js';

export function comboMultiplier(combo) {
  return 1 + Math.min(RULES.comboMax, combo * RULES.comboStep);
}

export function fishScore(baseScore, depth, combo) {
  return Math.round(baseScore * (1 + depth / RULES.depthBonusDivisor) * comboMultiplier(combo));
}


import { UPGRADES } from './config.js';
import { createProfile } from './logic/upgrades.js';

export const STORAGE_KEY = 'deep-sea-angler:v1';

function cleanNumber(value, fallback, min, max = Number.MAX_SAFE_INTEGER) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : fallback;
}

export function sanitizeProfile(raw) {
  const defaults = createProfile();
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
    return {
      tokens: cleanNumber(raw.tokens, defaults.tokens, 0),
      bestScore: cleanNumber(raw.bestScore, defaults.bestScore, 0),
      hookLevel: cleanNumber(raw.hookLevel, defaults.hookLevel, 1, UPGRADES.maxLevel),
      sinkerLevel: cleanNumber(raw.sinkerLevel, defaults.sinkerLevel, 1, UPGRADES.maxLevel),
      unlockedStage: cleanNumber(raw.unlockedStage, defaults.unlockedStage, 1),
    };
  } catch {
    return defaults;
  }
}

export function loadProfile(storage) {
  try {
    return sanitizeProfile(JSON.parse((storage ?? window.localStorage).getItem(STORAGE_KEY)));
  } catch {
    return createProfile();
  }
}

export function saveProfile(storage, profile) {
  try {
    (storage ?? window.localStorage).setItem(STORAGE_KEY, JSON.stringify(sanitizeProfile(profile)));
  } catch {
    // Continue with the current in-memory profile when persistence is unavailable.
  }
}


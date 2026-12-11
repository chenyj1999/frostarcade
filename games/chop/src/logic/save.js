import { GOLDEN, LEGACY_SAVE_KEY, LEGACY_SOUND_KEY, PREFS_KEY, SAVE_KEY, SAVE_LIMITS, THREAT } from './config.js';
import { endlessCost, endlessId, LEGACY_STEP_ORDER, STEPS } from './ladder.js';
import { bagCapacity } from './economy.js';
import { newBear, newThreat } from './threat.js';

export const DEFAULT_PREFS = Object.freeze({ sound: true, music: true, haptics: true, enemies: true });
export const UPGRADE_KEYS = ['bag', 'swing', 'move', 'wk'];
const costs = new Map(STEPS.map(step => [step.key, step.cost]));
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
const number = (value, fallback = 0) => {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) throw new TypeError('Invalid save number');
  return Math.max(0, value);
};
const int = (value, upper) => Math.min(upper, Math.floor(number(value)));
const safeAdd = (a, b) => Math.min(Number.MAX_VALUE, a + b);

export function freshSave(prefs = DEFAULT_PREFS) {
  return {
    ver: 2, simTime: 0, stock: 0, carry: 0, steps: [], partialPay: {},
    upgrades: { bag: 0, swing: 0, move: 0, wk: 0 }, tools:{ logging:0 },
    seenHints: { intro: false, delivery: false },
    goldenState: null, threatState: null, spilledLogs: [], prefs: normalizePrefs(prefs)
  };
}

export function normalizePrefs(value, fallback = DEFAULT_PREFS) {
  return Object.fromEntries(Object.keys(DEFAULT_PREFS).map(key =>
    [key, typeof value?.[key] === 'boolean' ? value[key] : fallback[key]]));
}

function upgrades(value) {
  return Object.fromEntries(UPGRADE_KEYS.map(key => [key, int(value?.[key], SAVE_LIMITS.maxLevel)]));
}

function settlePartial(save, id, amount, cost) {
  if (amount >= cost) {
    if (!save.steps.includes(id)) save.steps.push(id);
    save.stock = safeAdd(save.stock, amount - cost);
  } else if (amount > 0) {
    save.partialPay[id] = amount;
  }
}

export function migrateLegacy(value, prefs) {
  if (!isRecord(value) || value.ver !== undefined && value.ver !== 1) {
    throw new TypeError('Unknown legacy save');
  }
  const save = freshSave(prefs);
  const order = LEGACY_STEP_ORDER;
  const count = int(value.stepN, order.length + SAVE_LIMITS.endlessSteps);
  const paid = number(value.paid);
  save.stock = number(value.stock);
  save.upgrades = upgrades(value.up);
  save.seenHints = { intro: !!value.hint, delivery: !!(count || paid || save.stock) };
  save.steps = order.slice(0, count);
  for (let index = 0; index < count - order.length; index++) save.steps.push(endlessId(index));
  if (count < order.length) {
    settlePartial(save, order[count], paid, costs.get(order[count]));
  } else if (count - order.length < SAVE_LIMITS.endlessSteps) {
    const index = count - order.length;
    settlePartial(save, endlessId(index), paid, endlessCost(index));
  } else {
    save.stock = safeAdd(save.stock, paid);
  }
  return save;
}

export function validateSave(value) {
  if (!isRecord(value) || value.ver !== 2 || !Array.isArray(value.steps) ||
      !isRecord(value.partialPay) || !isRecord(value.upgrades)) {
    throw new TypeError('Invalid v2 save');
  }
  const save = freshSave(value.prefs);
  save.simTime = number(value.simTime);
  save.stock = number(value.stock);
  save.upgrades = upgrades(value.upgrades);
  save.tools = { logging:int(value.tools?.logging,4) };
  save.carry = int(value.carry, bagCapacity(save.upgrades.bag));
  save.seenHints = { intro: !!value.seenHints?.intro, delivery: !!value.seenHints?.delivery };
  const ids = new Set(value.steps);
  save.steps = [...ids].filter(id => costs.has(id));
  let count = 0;
  for (let index = 0; index < ids.size && ids.has(endlessId(index)); index++) {
    save.steps.push(endlessId(index));
    count++;
  }
  for (const [id, amount] of Object.entries(value.partialPay)) {
    const paid = number(amount);
    if (save.steps.includes(id)) {
      save.stock = safeAdd(save.stock, paid);
    } else if (costs.has(id)) {
      settlePartial(save, id, paid, costs.get(id));
    } else {
      if (id === endlessId(count)) {
        settlePartial(save, id, paid, endlessCost(count));
        if (save.steps.includes(id)) count++;
      } else {
        save.stock = safeAdd(save.stock, paid);
      }
    }
  }
  if (isRecord(value.goldenState)) {
    const { delivered, next, active } = value.goldenState;
    save.goldenState = { delivered:number(delivered), next:number(next), active:null };
    if (isRecord(active) && Number.isFinite(active.x) && Number.isFinite(active.y) && active.hp > 0) {
      save.goldenState.active = { x:active.x, y:active.y, hp:int(active.hp,GOLDEN.hp), expires:number(active.expires) };
    }
  }
  if (isRecord(value.threatState) && save.steps.includes('east_forest')) {
    const threat=value.threatState;
    save.threatState=newThreat(number(threat.eastTime));
    save.threatState.next=number(threat.next,save.threatState.next);
    save.threatState.wave=int(threat.wave,Number.MAX_SAFE_INTEGER-1);
    save.threatState.warned=!!threat.warned;
    save.threatState.turretReady=number(threat.turretReady);
    if(Array.isArray(threat.bears)){
      for(const bear of threat.bears.slice(0,THREAT.waveCounts.at(-1))){
        if(!Number.isFinite(bear?.x)||!Number.isFinite(bear?.y)||!(bear.hp>0))continue;
        const restored=newBear(bear.x,bear.y,number(bear.spawn));
        restored.hp=int(bear.hp,THREAT.hp);
        restored.nextAttack=number(bear.nextAttack,restored.spawn);
        save.threatState.bears.push(restored);
      }
    }
  }
  if(Array.isArray(value.spilledLogs)){
    save.spilledLogs=value.spilledLogs.slice(0,THREAT.spillCap)
      .filter(drop=>Number.isFinite(drop?.x)&&Number.isFinite(drop?.y))
      .map(({x,y})=>({x,y}));
  }
  return save;
}

export function persistSave(storage, save) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* Storage can be unavailable. */ }
}

export function persistPrefs(storage, prefs) {
  try { storage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* Storage can be unavailable. */ }
}

export function readSave(storage) {
  let prefs, legacySound;
  try { legacySound = storage.getItem(LEGACY_SOUND_KEY); } catch { /* Optional preference. */ }
  try { prefs = JSON.parse(storage.getItem(PREFS_KEY)); } catch { /* Use the saved or legacy preference. */ }
  const fallback = { ...DEFAULT_PREFS, sound: legacySound !== '0' };
  try {
    const current = storage.getItem(SAVE_KEY);
    if (current !== null) {
      const parsed = JSON.parse(current);
      const save = validateSave(parsed);
      save.prefs = normalizePrefs(prefs, normalizePrefs(parsed.prefs, fallback));
      return save;
    }
    const legacy = storage.getItem(LEGACY_SAVE_KEY);
    if (legacy !== null) {
      const save = migrateLegacy(JSON.parse(legacy), normalizePrefs(prefs, fallback));
      persistSave(storage, save);
      return save;
    }
  } catch { /* A bad save returns to a fresh game. */ }
  return freshSave(normalizePrefs(prefs, fallback));
}

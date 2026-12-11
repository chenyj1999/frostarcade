import { BUILD, CHOP_INTERVAL_BASE, LOGGING_TOOLS, PLAYER, TREE_TYPES, UPGRADE, WORKER } from './config.js';

const rank = level => Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
const afterFirst = (level, first, later) => level === 0 ? 0 : first + (level - 1) * later;

export function swingInterval(level) {
  const n = rank(level);
  return Math.max(PLAYER.swingMin, n === 0 ? CHOP_INTERVAL_BASE
    : CHOP_INTERVAL_BASE * PLAYER.swingFirstMult * PLAYER.swingPerLevel ** (n - 1));
}

export const bagCapacity = level => PLAYER.bag + PLAYER.bagPerLevel * rank(level);
export const movementSpeed = level => PLAYER.speed * Math.min(PLAYER.speedCap,
  1 + afterFirst(rank(level), PLAYER.moveFirstGain, PLAYER.speedPerLevel));
export const workerEfficiency = level => Math.min(WORKER.efficiencyCap,
  1 + afterFirst(rank(level), WORKER.efficiencyFirstGain, WORKER.efficiencyPerLevel));
export const woodValue = (hasSaw, campLevel) =>
  (hasSaw ? BUILD.sawMultiplier : 1) * (1 + BUILD.campGain * rank(campLevel));
export const upgradeCost = level => rank(level) === 0 ? UPGRADE.firstCost
  : Math.min(Number.MAX_VALUE, Math.floor(UPGRADE.cost * UPGRADE.costMultiplier ** (rank(level) - 1)));
export const treeStats = kind => TREE_TYPES[kind];
export const yieldOnFell = (tree, multiplier = 1) => tree.yield * multiplier;

export function purchaseLoggingTool(save, unlocked = {}) {
  const level = Math.min(LOGGING_TOOLS.length - 1, Math.max(0, Math.floor(save.tools?.logging ?? 0)));
  const next = LOGGING_TOOLS[level + 1];
  if (!next) return { ok:false, reason:'maxed', save };
  const canBuild = next.unlock === null || next.unlock === 'turret' && unlocked.turret ||
    next.unlock === 'north' && unlocked.north || next.unlock === 'saw' && unlocked.saw ||
    next.unlock === 'campfire' && unlocked.campfire;
  if (!canBuild) return { ok:false, reason:'locked', save };
  if (!Number.isFinite(save.stock) || save.stock < next.cost) return { ok:false, reason:'funds', save };
  return { ok:true, level:level+1, cost:next.cost,
    save:{...save,stock:save.stock-next.cost,tools:{...save.tools,logging:level+1}} };
}

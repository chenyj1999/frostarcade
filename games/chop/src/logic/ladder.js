// The positional order of the nine fixed steps stored by v1.
export const LEGACY_STEP_ORDER = Object.freeze([
  'cabin1', 'east_forest', 'workbench', 'cabin2', 'north_forest',
  'sawmill', 'cabin3', 'cabin4', 'campfire'
]);
import { ENDLESS_BASE, ENDLESS_MULT, ENDLESS_REGIONS, MAX_TENTS, POS, STEP_COST } from './config.js';


export const STEPS = [
  { key:'cabin1', id:'house', name:'木屋', pos:POS.H[0], previewText:'建好會有工人' },
  { key:'workbench', id:'upgrade', name:'升級台', pos:POS.UP, previewText:'建好可以強化能力' },
  { key:'east_forest', id:'expand', name:'東側林地', cell:[1,0], previewText:'解鎖更多樹木' },
  { key:'turret1', id:'turret', name:'砲台', pos:POS.TURRET, previewText:'建好會自動打北極熊' },
  { key:'cabin2', id:'house', name:'木屋', pos:POS.H[1], previewText:'第二位工人自動搬運' },
  { key:'north_forest', id:'expand', name:'北側林地', cell:[0,-1], previewText:'開放北方林木' },
  { key:'sawmill', id:'saw', name:'鋸木台', pos:POS.SAW, previewText:'入庫木材價值加倍' },
  { key:'cabin3', id:'house', name:'木屋', pos:POS.H[2], previewText:'第三位工人加入' },
  { key:'cabin4', id:'house', name:'木屋', pos:POS.H[3], previewText:'第四位工人加入' },
  { key:'campfire', id:'campfire', name:'營火廣場', pos:POS.CAMP, previewText:'解鎖持續擴建與能力升級' }
].map(step => Object.freeze({ ...step, cost: STEP_COST[step.key], silhouette: step.id }));

export const endlessId = index => 'endless-' + index;
export const endlessCost = index => Math.min(Number.MAX_VALUE,
  Math.round(ENDLESS_BASE * ENDLESS_MULT ** (index + 1) / 10) * 10);

const cycle=['expand','camp','tent'];
export function endlessKind(index, expanded, tents) {
  const kind=cycle[index%cycle.length];
  if((kind==='expand'&&expanded>=ENDLESS_REGIONS)||(kind==='tent'&&tents>=MAX_TENTS))return 'camp';
  return kind;
}

export function previewSteps(completed) {
  const available = STEPS.filter(step => !completed.includes(step.key));
  return { current: available[0] ?? null, next: available[1] ?? null };
}

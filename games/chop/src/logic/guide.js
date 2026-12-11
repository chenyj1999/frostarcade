import { GUIDE } from './config.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function marker(kind, target) {
  return target && Number.isFinite(target.x) && Number.isFinite(target.y)
    ? { kind, x: target.x, y: target.y } : null;
}

export function pickGuideTarget({ player, balance, remaining, capacity, warehouse, build, trees, idle }) {
  const full = player.carry >= capacity;
  const noRoom = player.carry + (player.res ?? 0) >= capacity;
  if (build && balance >= remaining && (player.carry === 0 || noRoom)) return marker('build', build);
  let nearby = null, nearest = Infinity, gold = null;
  for (const tree of trees) {
    if (!tree.alive) continue;
    const d = distance(player, tree);
    if (d < nearest) { nearest = d; nearby = tree; }
    if (tree.golden && Number.isFinite(d)) gold = tree;
  }
  if (full || player.carry > 0 && idle >= GUIDE.idle && nearest > GUIDE.nearTree) {
    return marker('warehouse', warehouse);
  }
  return marker(gold ? 'golden' : 'tree', gold ?? nearby);
}

import { CELL, FOREST, GOLDEN, OPENING_TREES } from './config.js';

export const openingGrove = () => OPENING_TREES.slice(0,FOREST.openingCap)
  .map(([x, y, type, wood]) => ({ x, y, type, wood }));
const gap = (a, b) => Math.hypot(a.x-b.x,a.y-b.y);
const between = (rng, min, max) => min + (max-min)*rng();

export function regionGrove(cx, cy, occupied, reserved, rng) {
  const points=[];
  const cap = Math.min(FOREST.regionCap, FOREST.totalCap-1-occupied.length);
  const ring=Math.max(Math.abs(cx),Math.abs(cy));
  const weights=FOREST.weights[Math.min(ring,FOREST.weights.length-1)];
  const span=CELL/2-FOREST.edge;
  for(let i=0;i<FOREST.attempts&&points.length<cap;i++){
    const point={x:cx*CELL+between(rng,-span,span),y:cy*CELL+between(rng,-span,span)};
    if(reserved.some(site=>gap(site,point)<FOREST.reservedGap) ||
       occupied.some(tree=>gap(tree,point)<FOREST.treeGap) ||
       points.some(tree=>gap(tree,point)<FOREST.treeGap)) continue;
    const roll=rng();
    point.type=roll<weights[0]?'small':roll<weights[0]+weights[1]?'mid':'big';
    points.push(point);
  }
  return points;
}

export const criticalRoll = (delivered,rng) => delivered && rng()<GOLDEN.chance;
export const firstGoldenTime = (time,rng) => time+between(rng,...GOLDEN.first);
export const nextGoldenTime = (time,rng) =>
  time+between(rng,GOLDEN.intervalMin,2*GOLDEN.intervalMean-GOLDEN.intervalMin);

export function goldPosition(player, allowed, rng) {
  for(let i=0;i<GOLDEN.attempts;i++){
    const angle=rng()*Math.PI*2, distance=between(rng,GOLDEN.minimumDistance,GOLDEN.near);
    const point={x:player.x+Math.cos(angle)*distance,y:player.y+Math.sin(angle)*distance};
    if(allowed(point))return point;
  }
  return null;
}

export function goldenAppearance(state, time, findPosition, rng) {
  if (!state || state.active || time < state.next) return null;
  const position=findPosition();
  if (!position) return null;
  state.next=nextGoldenTime(time,rng);
  state.active={...position,expires:time+GOLDEN.life,hp:GOLDEN.hp};
  return state.active;
}

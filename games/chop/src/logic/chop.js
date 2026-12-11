import { CHOP_MOVING_RATE_MULT, FOREST, MOVE_SWING_SPEED_MULT, PLAYER } from './config.js';

export function nearestInReach(actor, targets, radiusOf = target => target.r * FOREST.treeCollisionScale) {
  let nearest = null;
  let best = Infinity;
  for (const target of targets) {
    if (!target.alive) continue;
    const distance = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (distance < best && distance < radiusOf(target) + PLAYER.radius + PLAYER.chopExtra) {
      nearest = target;
      best = distance;
    }
  }
  return nearest;
}

export function tickSwing(cooldown, dt, interval, moving, target, movingRate = CHOP_MOVING_RATE_MULT) {
  const remaining = cooldown - dt * (moving ? movingRate : 1);
  if (remaining > 1e-9) return { hit: false, cooldown: remaining };
  if (!target) return { hit: false, cooldown: 0 };
  return { hit: true, cooldown: cooldown > 0 ? interval + remaining : interval };
}

export function attackFacing(actor, target) {
  const axe = Math.sign(target.x - actor.x) || actor.face;
  return { face: actor.moving ? actor.face : axe, axe };
}

export function swingSpeed(speed, axeTimer, multiplier = MOVE_SWING_SPEED_MULT) {
  return axeTimer > 0 ? speed * multiplier : speed;
}

export function damageTarget(target, damage = 1) {
  target.hp = Math.max(0, target.hp - Math.max(0, Number.isFinite(damage) ? damage : 1));
  return target.hp === 0;
}

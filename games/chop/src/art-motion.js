// Render-only animal foot placement. Coordinates remain world-space and never
// feed back into collision, movement, combat, or saved game state.
export function createQuadrupedPose(x, y, heading = 0) {
  return {
    x, y, heading, distance: 0, initialized: false,
    feet: Array.from({ length: 4 }, () => ({ x: 0, y: 0, phase: 0, swing: null }))
  };
}

const wrap = value => ((value % 1) + 1) % 1;
const mounts = [[-11,-5],[-11,5],[10,-5],[10,5]];
const worldMount = (x, y, angle, [lx, ly]) => ({
  x: x + lx * Math.cos(angle) - ly * Math.sin(angle),
  y: y + lx * Math.sin(angle) + ly * Math.cos(angle)
});

export function stepQuadrupedPose(pose, x, y, heading, dt, reducedMotion = false, stride = 34) {
  const dx = x - pose.x, dy = y - pose.y;
  const turn = Math.atan2(Math.sin(heading - pose.heading), Math.cos(heading - pose.heading));
  if (!pose.initialized || Math.hypot(dx, dy) > stride * 2) {
    pose.x = x; pose.y = y; pose.heading = heading; pose.distance = 0; pose.initialized = true;
    pose.feet.forEach((foot, index) => {
      const point = worldMount(x, y, heading, mounts[index]);
      Object.assign(foot, point, { phase: wrap(index / 4), swing: null });
    });
    return pose;
  }

  const travel = Math.hypot(dx, dy) + Math.abs(turn) * 12;
  pose.distance += reducedMotion ? 0 : travel;
  pose.x = x; pose.y = y; pose.heading = heading;
  const cycle = pose.distance / Math.max(1, stride);
  pose.feet.forEach((foot, index) => {
    const phase = wrap(cycle + index / 4);
    const inSwing = phase >= .78 || phase < .12;
    if (!reducedMotion && inSwing && !foot.swing && foot.phase < .78 && phase >= .78) {
      const start = { x: foot.x, y: foot.y };
      const mount = worldMount(x, y, heading, mounts[index]);
      foot.swing = { start, end: { x: mount.x + Math.cos(heading) * 4, y: mount.y + Math.sin(heading) * 4 } };
    }
    if (foot.swing) {
      if (reducedMotion || (foot.phase >= .78 && phase < .78 && phase >= .12)) {
        Object.assign(foot, foot.swing.end); foot.swing = null;
      } else {
        const progress = phase >= .78 ? (phase - .78) / .34 : (.22 + phase) / .34;
        const t = Math.max(0, Math.min(1, progress));
        foot.x = foot.swing.start.x + (foot.swing.end.x - foot.swing.start.x) * t;
        foot.y = foot.swing.start.y + (foot.swing.end.y - foot.swing.start.y) * t;
      }
    }
    foot.phase = phase;
  });
  return pose;
}

export function footLift(foot, maxLift = 2.2) {
  if (!foot.swing) return 0;
  const length = Math.hypot(foot.swing.end.x - foot.swing.start.x, foot.swing.end.y - foot.swing.start.y);
  const moved = Math.hypot(foot.x - foot.swing.start.x, foot.y - foot.swing.start.y);
  const progress = length ? Math.min(1, moved / length) : 0;
  return Math.sin(progress * Math.PI) * maxLift;
}

export function boundedFootTarget(bodyX, bodyY, foot, maxReach = 18) {
  const dx = foot.x - bodyX, dy = foot.y - bodyY;
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance > maxReach) {
    const scale = distance && Number.isFinite(distance) ? maxReach / distance : 0;
    return { x: bodyX + dx * scale, y: bodyY + dy * scale };
  }
  return { x: foot.x, y: foot.y };
}

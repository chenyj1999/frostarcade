import { ENDLESS, WORLD } from '../config.js';

const { height, pxPerMeter } = WORLD;
const nearMeters = ENDLESS.cameraNearMeters;
const middleMeters = 38;
const falloffMeters = 12;
const diveAnchorY = height * 0.7;
const scaleReferenceY = 226;
export const obstacleClearance = 26;

const clamp01 = value => Math.max(0, Math.min(1, value));
const ease = value => value * value * (3 - 2 * value);

export function shiftMotion(from, to) {
  if (from === 32 && to === 50) return { duration: 0.45, dip: 29, streams: 3 };
  if (from === 50 && to === 72) return { duration: 0.52, dip: 39, streams: 4 };
  return null;
}

export function shiftFrame(shift, age) {
  if (!shift || age < 0 || age >= shift.duration) return { lagPixels: 0, trail: 0 };
  const progress = age / shift.duration;
  const dip = progress < 0.36 ? ease(progress / 0.36) : ease((1 - progress) / 0.64);
  return {
    lagPixels: shift.dip * dip,
    trail: ease(Math.min(progress / 0.2, 1)) * (1 - ease(progress)),
  };
}

// Integral of a scale that changes linearly from one end of a depth range to the other.
function scaledDistance(distance, length, first, last) {
  return distance * (first + (last - first) * distance / (2 * length));
}

export function diveCamera(hookDepth, sightDepth, controlsTop, lagPixels) {
  const cameraDepth = hookDepth - lagPixels / pxPerMeter;
  const nearLimit = nearMeters + lagPixels / pxPerMeter;
  const hookY = diveAnchorY + lagPixels;
  // Preserve the previous depth scale, then place the whole projection at the new anchor.
  const referenceClearY = Math.min(height, controlsTop) - obstacleClearance;
  const room = referenceClearY - scaleReferenceY - lagPixels;
  const shoulder = middleMeters - nearMeters;
  const nearPixels = nearMeters * pxPerMeter;
  const tail = sightDepth - middleMeters;
  const falloff = Math.min(falloffMeters, tail / 2);
  const nominalMiddleScale = 6.5 + 0.7 * clamp01((room - 505) / 120);
  // Reserve half a pixel per meter for the far field even if the controls take up extra space.
  const maxMiddleScale = (room - nearPixels - shoulder * pxPerMeter / 2
    - (tail - falloff / 2) / 2) / ((shoulder + falloff) / 2);
  const middleScale = Math.max(0.5, Math.min(nominalMiddleScale, maxMiddleScale));
  const middlePixels = nearPixels + scaledDistance(shoulder, shoulder, pxPerMeter, middleScale);
  const farScale = (room - middlePixels - falloff * middleScale / 2) / (tail - falloff / 2);

  function toY(objectDepth) {
    const relative = objectDepth - cameraDepth;
    if (relative <= nearLimit) return diveAnchorY + relative * pxPerMeter;

    const pastNear = relative - nearLimit;
    if (pastNear <= shoulder) {
      return hookY + nearPixels + scaledDistance(pastNear, shoulder, pxPerMeter, middleScale);
    }

    const pastMiddle = pastNear - shoulder;
    const easedDepth = Math.min(pastMiddle, falloff);
    return hookY + middlePixels + scaledDistance(easedDepth, falloff, middleScale, farScale)
      + Math.max(0, pastMiddle - falloff) * farScale;
  }

  return { toY, hookY: toY(hookDepth), farScale, clearY: height - obstacleClearance };
}

export function fixedCamera(hookDepth) {
  return {
    toY: depth => diveAnchorY + (depth - hookDepth) * pxPerMeter,
    hookY: diveAnchorY,
    farScale: pxPerMeter,
  };
}

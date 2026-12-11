import { FX } from './config.js';

export const stopDuration = (special, reduced) => reduced ? 0 : (special ? FX.specialStop : FX.stop)/1000;
export const remainingTime = (remaining, dt) => Math.max(0, remaining-dt);

export function shakeAmplitude(strength, secondsLeft, reduced) {
  if (reduced || secondsLeft <= 0) return 0;
  const fraction = Math.min(1, secondsLeft*1000/FX.shakeMs);
  return strength * fraction * Math.exp(-FX.shakeFalloff*(1-fraction));
}

export function nextPitch(previous, now, windowSeconds, max) {
  return { time:now, steps:previous && now-previous.time <= windowSeconds ? Math.min(max,previous.steps+1) : 0 };
}

export const easeOut = fraction => 1 - (1-Math.max(0,Math.min(1,fraction)))**3;
export const arcHeight = (progress, height) => Math.sin(Math.PI*Math.max(0,Math.min(1,progress)))*height;
export const semitones = steps => 2**(steps/12);

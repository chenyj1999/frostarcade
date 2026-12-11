import { HAPTICS } from './logic/config.js';

export function vibrate(device, enabled, event) {
  const pattern = HAPTICS[event];
  if (!enabled || !pattern || typeof device?.vibrate !== 'function') return;
  try { device.vibrate(pattern); } catch { /* Optional browser capability. */ }
}

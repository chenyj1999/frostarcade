import { HOOK, WORLD } from './config.js';

const directions = new Map([
  ['ArrowLeft', -1], ['KeyA', -1], ['ArrowRight', 1], ['KeyD', 1],
]);
const clampX = x => Math.min(WORLD.width - HOOK.radius, Math.max(HOOK.radius, x));

export function createInput(canvas, { isPlaying, canPause, togglePause, brake }) {
  let targetX = WORLD.width / 2;
  let activePointer = null;
  let keyboardStarted = false;
  const held = new Set();

  function aim(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0) targetX = clampX((event.clientX - rect.left) / rect.width * WORLD.width);
    keyboardStarted = held.size > 0;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!isPlaying() || !event.isPrimary || event.button !== 0 || activePointer !== null) return;
    if (event.pointerType !== 'mouse') {
      activePointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
    }
    aim(event);
  });

  canvas.addEventListener('pointermove', event => {
    if (!isPlaying() || !event.isPrimary) return;
    if (event.pointerId === activePointer || (activePointer === null && event.pointerType === 'mouse')) {
      aim(event);
    }
  });

  function releasePointer(event) {
    if (event.pointerId === activePointer) activePointer = null;
  }

  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('lostpointercapture', releasePointer);

  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space' || event.code === 'Escape') {
      if (!canPause()) return;
      event.preventDefault();
      if (!event.repeat) togglePause();
      return;
    }

    if (!isPlaying()) return;
    if (event.code === 'KeyF') {
      event.preventDefault();
      if (!event.repeat) brake();
      return;
    }
    if (!directions.has(event.code)) return;
    event.preventDefault();
    if (held.size === 0) keyboardStarted = true;
    held.add(event.code);
  });

  window.addEventListener('keyup', event => held.delete(event.code));
  window.addEventListener('blur', clear);

  function clear() {
    held.clear();
    keyboardStarted = false;
    const pointer = activePointer;
    activePointer = null;
    if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  }

  return {
    clear,
    reset(x) {
      clear();
      targetX = x;
    },
    update(dt, hookX, speed) {
      if (!held.size) return;
      if (keyboardStarted) {
        targetX = hookX;
        keyboardStarted = false;
      }
      const left = held.has('ArrowLeft') || held.has('KeyA');
      const right = held.has('ArrowRight') || held.has('KeyD');
      targetX = clampX(targetX + (Number(right) - Number(left)) * speed * dt);
    },
    getTargetX: () => targetX,
  };
}

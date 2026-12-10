import assert from 'node:assert/strict';
import test from 'node:test';
import { ENDLESS, WORLD } from '../src/config.js';
import { diveCamera, fixedCamera, obstacleClearance, shiftFrame, shiftMotion } from '../src/logic/camera.js';
import { endlessSightDepthAt } from '../src/logic/endless.js';

const desktopControls = 885.7;
const phoneControls = 865.5;
const shortControls = 851.8;
const baseView = (WORLD.height - WORLD.hookScreenY) / WORLD.pxPerMeter;
const anchor = WORLD.height * 0.7;
const originalAnchor = 226;

function oldView(speed) {
  return Math.max(baseView, speed * ENDLESS.previewSeconds);
}

test('the 70% anchor retains the earlier 30 m spacing at 32, 50 and 72', () => {
  for (const controlsTop of [desktopControls, phoneControls, shortControls]) {
    const spacings = [32, 50, 72].map(speed => {
      const sight = oldView(speed);
      const camera = diveCamera(500, sight, controlsTop, 0);
      assert.equal(camera.hookY, anchor);
      const originalHorizon = controlsTop - obstacleClearance;
      assert.ok(Math.abs(camera.toY(500 + sight) - (originalHorizon + anchor - originalAnchor)) < 1e-9);
      assert.equal(camera.clearY, WORLD.height - obstacleClearance);
      return camera.toY(538) - camera.toY(508);
    });
    assert.ok(Math.max(...spacings) - Math.min(...spacings) < 1e-9);
    assert.ok(spacings[0] > 220);
  }
});

test('each gear-shift dip and wake retain the previous projection scale at the new anchor', () => {
  for (const [from, to] of [[32, 50], [50, 72]]) {
    const motion = shiftMotion(from, to);
    assert.deepEqual(shiftFrame(motion, 0), { lagPixels: 0, trail: 0 });
    assert.deepEqual(shiftFrame(motion, motion.duration), { lagPixels: 0, trail: 0 });
    const peak = shiftFrame(motion, motion.duration * 0.36);
    assert.equal(peak.lagPixels, motion.dip);
    assert.ok(peak.trail > 0.5);
    for (const controlsTop of [desktopControls, phoneControls, shortControls]) {
      for (let frame = 0; frame <= 32; frame += 1) {
        const { lagPixels } = shiftFrame(motion, frame / 60);
        const camera = diveCamera(640, oldView(to), controlsTop, lagPixels);
        assert.ok(Math.abs(camera.hookY - anchor - lagPixels) < 1e-9);
        assert.ok(Math.abs(camera.toY(640 + oldView(to)) - (controlsTop - obstacleClearance + anchor - originalAnchor)) < 1e-9);
        assert.ok(Math.abs(camera.toY(642) - camera.hookY - 2 * WORLD.pxPerMeter) < 1e-9);
        assert.ok(camera.toY(639) < camera.hookY);
      }
    }
  }
  assert.ok(shiftMotion(50, 72).dip > shiftMotion(32, 50).dip);
  assert.equal(shiftMotion(20, 32), null);
});

test('earlier preview easing never shortens the old view and has no speed jumps at its joins', () => {
  let boundary = 0;
  for (let tier = 0; tier < ENDLESS.speeds.length - 1; tier += 1) {
    const speed = ENDLESS.speeds[tier];
    const nextSpeed = ENDLESS.speeds[tier + 1];
    boundary += speed * ENDLESS.tierSeconds;
    const oldCurrent = oldView(speed);
    const difference = oldView(nextSpeed) - oldCurrent;
    const oldLead = speed * ENDLESS.previewLeadSeconds;
    for (let i = 0; i <= 80; i += 1) {
      const progress = i / 80;
      const target = boundary - oldLead * (1 - progress);
      assert.ok(endlessSightDepthAt(target) + 1e-9 >= oldCurrent + difference * progress);
    }
    for (const depth of [boundary - oldLead * 1.5, boundary]) {
      const epsilon = 0.0001;
      const left = (endlessSightDepthAt(depth) - endlessSightDepthAt(depth - epsilon)) / epsilon;
      const right = (endlessSightDepthAt(depth + epsilon) - endlessSightDepthAt(depth)) / epsilon;
      assert.ok(Math.abs(left - right) < 0.001);
    }
  }
});

test('the fixed camera also anchors at 70% with the original collision-space scale', () => {
  const camera = fixedCamera(80);
  assert.equal(camera.hookY, WORLD.height * 0.7);
  assert.equal(camera.toY(80), camera.hookY);
  assert.equal(camera.toY(84) - camera.hookY, 4 * WORLD.pxPerMeter);
});

test('the camera projection stays monotonic with continuous slope at depth joins', () => {
  const camera = diveCamera(640, oldView(72), phoneControls, 39);
  for (const relative of [8, 38, 50]) {
    const depth = 640 + relative;
    const epsilon = 0.0001;
    const left = (camera.toY(depth) - camera.toY(depth - epsilon)) / epsilon;
    const right = (camera.toY(depth + epsilon) - camera.toY(depth)) / epsilon;
    assert.ok(left > 0 && right > 0 && Math.abs(left - right) < 0.001);
  }
});

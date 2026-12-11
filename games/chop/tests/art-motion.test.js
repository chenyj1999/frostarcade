import test from 'node:test';
import assert from 'node:assert/strict';
import { boundedFootTarget, createQuadrupedPose, footLift, stepQuadrupedPose } from '../src/art-motion.js';

test('initial paw placements stay anchored in world space while body moves', () => {
  const pose = createQuadrupedPose(10, 20);
  stepQuadrupedPose(pose, 10, 20, 0, 1 / 30);
  const planted = pose.feet.map(({ x, y }) => [x, y]);
  stepQuadrupedPose(pose, 11, 20, 0, 1 / 30);
  assert.deepEqual(pose.feet.map(({ x, y }) => [x, y]), planted);
});

test('turning advances staggered steps and interpolates lifted paws', () => {
  const pose = createQuadrupedPose(0, 0);
  stepQuadrupedPose(pose, 0, 0, 0, 1 / 30);
  for (let i = 0; i < 15; i++) stepQuadrupedPose(pose, 0, 0, Math.PI / 2, 1 / 30);
  assert.ok(pose.distance > 0);
  assert.ok(pose.feet.some(foot => foot.swing));
  assert.ok(pose.feet.some(foot => footLift(foot) > 0));
});

test('reduced motion settles paws and teleport resets render-only anchors', () => {
  const pose = createQuadrupedPose(0, 0);
  stepQuadrupedPose(pose, 0, 0, 0, 1 / 30);
  for (let i = 0; i < 30; i++) stepQuadrupedPose(pose, i, 0, 0, 1 / 30);
  stepQuadrupedPose(pose, 31, 0, 0, 1 / 30, true);
  assert.ok(pose.feet.every(foot => foot.swing === null && footLift(foot) === 0));
  stepQuadrupedPose(pose, 1000, 500, 1, 1 / 30);
  assert.ok(pose.feet.every(foot => Number.isFinite(foot.x) && Number.isFinite(foot.y)));
});

test('a stale paw target is clamped beside the bear instead of drawing a long leg', () => {
  const target = boundedFootTarget(10, 20, { x: -900, y: 600 }, 18);
  assert.ok(Math.hypot(target.x - 10, target.y - 20) <= 18.000001);
});

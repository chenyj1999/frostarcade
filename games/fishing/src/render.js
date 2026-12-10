import { ENDLESS, FISH, HOOK, WORLD } from './config.js';
import { diveCamera, fixedCamera, shiftFrame, shiftMotion } from './logic/camera.js';
import { ENDLESS_SECTIONS, endlessSafeBands, endlessSightDepthAt, endlessSpeedAt } from './logic/endless.js';
import { descentSpeed } from './logic/sim.js';

const { width, height, hookScreenY, pxPerMeter, maxDepth } = WORLD;
const tau = Math.PI * 2;
const typeface = '"Microsoft JhengHei", "PingFang TC", system-ui, sans-serif';
const fishColors = {
  silverling: ['#d5e6be', '#5eaaad'],
  bluetang: ['#69ccf5', '#435ba4'],
  redfin: ['#fbb783', '#d6636e'],
  bass: ['#a7c88f', '#37666e'],
  trout: ['#ecc88c', '#ae776b'],
  lantern: ['#c0f0a1', '#357e83'],
};
const fishNames = new Map(FISH.map(({ id, name }) => [id, name]));
const particles = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 139 + 36) % width,
  y: (i * 193 + 38) % height,
  radius: 1 + (i % 5) * 0.65,
  speed: 10 + (i % 6) * 6,
}));

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  ctx.fillStyle = fill;
  ctx.fill();
}

function polygon(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawFish(ctx, fish, y, detail = false, scale = 1) {
  const [light, dark] = fishColors[fish.kind];
  ctx.save();
  ctx.translate(fish.x, y);
  const visualRadius = fish.radius * scale;
  ctx.scale(fish.dir * visualRadius, visualRadius);

  polygon(ctx, [[-0.6, 0], [-1.73, -0.65], [-1.61, 0], [-1.73, 0.63]], dark);
  polygon(ctx, [[-0.45, -0.4], [-0.14, -0.97], [0.43, -0.45]], dark);
  polygon(ctx, [[-0.45, 0.44], [-0.23, 0.76], [0.53, 0.48]], dark);
  const body = ctx.createLinearGradient(0, -0.62, 0, 0.62);
  body.addColorStop(0, light);
  body.addColorStop(1, dark);
  ellipse(ctx, 0, 0, 1, 0.62, body);
  polygon(ctx, [[0.4, 0.05], [-0.28, 0.2], [-0.38, 0.43], [0.15, 0.26]], dark);
  ellipse(ctx, 0.63, -0.14, 0.105, 0.105, '#09242c');
  ellipse(ctx, 0.66, -0.17, 0.035, 0.035, '#edffec');

  if (fish.kind === 'trout' || detail) {
    for (let i = 0; i < 16; i += 1) {
      ellipse(ctx, -0.77 + i % 6 * 0.213, -0.33 + Math.floor(i / 6) * 0.19,
        0.02 + i % 4 * 0.008, 0.02, '#d9f0b876');
    }
  }
  if (fish.kind === 'lantern') {
    ctx.strokeStyle = light;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(0.6, -0.45);
    ctx.quadraticCurveTo(1.37, -1.5, 1.46, -0.56);
    ctx.stroke();
    const glow = ctx.createRadialGradient(1.46, -0.56, 0, 1.46, -0.56, 0.42);
    glow.addColorStop(0, '#e3fa9fbb');
    glow.addColorStop(1, '#ddff9f00');
    ellipse(ctx, 1.46, -0.56, 0.42, 0.42, glow);
    ellipse(ctx, 1.46, -0.56, 0.1, 0.1, '#efffbb');
  }
  ctx.restore();
}

function drawSurveyArt(ctx) {
  const light = ctx.createRadialGradient(332, 304, 22, 332, 304, 305);
  light.addColorStop(0, '#4aad996c');
  light.addColorStop(1, '#1a7f8600');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);

  ctx.lineWidth = 1;
  ctx.strokeStyle = '#a4dac341';
  for (const radius of [112, 145, 181, 224]) {
    ctx.beginPath();
    ctx.arc(326, 302, radius, -1.33, 1.86);
    ctx.stroke();
  }
  ctx.strokeStyle = '#acdbc255';
  ctx.beginPath();
  ctx.moveTo(255, 164);
  ctx.lineTo(327, 302);
  ctx.lineTo(476, 387);
  ctx.stroke();

  ctx.globalAlpha = 0.48;
  drawFish(ctx, { x: 115, dir: -1, kind: 'silverling', radius: 16 }, 257);
  drawFish(ctx, { x: 170, dir: 1, kind: 'bass', radius: 28 }, 417);
  drawFish(ctx, { x: 435, dir: 1, kind: 'bluetang', radius: 22 }, 187);
  ctx.globalAlpha = 1;
  drawFish(ctx, { x: 290, dir: 1, kind: 'lantern', radius: 92 }, 324, true);
}

const rockProfiles = [
  [18, 54, 81, 60, 71, 38, 51, 19, 29, 17],
  [40, 24, 47, 66, 43, 68, 55, 85, 52, 34],
];

function drawRockLayer(ctx, profile, depth, drift, size, tint, right) {
  const spacing = 112;
  const period = profile.length * spacing;
  const offset = depth * drift % period;
  ctx.save();
  if (right) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.moveTo(0, -period);
  for (let i = 0; i <= profile.length * 2; i += 1) {
    ctx.lineTo(profile[i % profile.length] * size, i * spacing - offset);
  }
  ctx.lineTo(0, period * 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDeepLayers(ctx, depth, time, still) {
  const drift = still ? 0 : depth;
  ctx.save();
  drawRockLayer(ctx, rockProfiles[0], drift, 0.9, 1.1, '#0b263075', false);
  drawRockLayer(ctx, rockProfiles[1], drift, 0.74, 1.1, '#0c27316e', true);
  drawRockLayer(ctx, rockProfiles[1], drift + 48, 1.55, 0.74, '#081d2882', false);
  drawRockLayer(ctx, rockProfiles[0], drift + 75, 1.38, 0.72, '#081d287d', true);

  for (let i = 0; i < 18; i += 1) {
    const edge = 8 + (i * 19) % 52;
    const x = i % 2 === 0 ? edge : width - edge;
    const offset = still ? 0 : depth * (2.8 + (i % 4) * 0.45) + time * 15;
    const y = ((i * 143 - offset) % height + height) % height;
    ellipse(ctx, x, y, i % 4 === 0 ? 1.8 : 0.9, 1.4, '#b0e4d72f');
  }
  for (let i = 0; i < 4; i += 1) {
    const x = i % 2 === 0 ? 25 + i * 8 : width - 32 - i * 5;
    const y = ((117 + i * 227 - drift * 0.8) % height + height) % height;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 13);
    glow.addColorStop(0, '#65d5bc35');
    glow.addColorStop(1, '#65d5bc00');
    ellipse(ctx, x, y, 13, 13, glow);
  }
  ctx.restore();
}

function drawWater(ctx, depth, time, still, speed, streakThreshold, showLayers) {
  const shadow = Math.min(depth / maxDepth, 1);
  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, 'hsl(' + (189 + shadow * 14) + ' 65% ' + (24 - shadow * 15) + '%)');
  background.addColorStop(0.68, 'hsl(' + (192 + shadow * 10) + ' 64% ' + (15 - shadow * 9) + '%)');
  background.addColorStop(1, '#071820');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  if (showLayers) drawDeepLayers(ctx, depth, time, still);
  for (const particle of particles) {
    const offset = (time * particle.speed + depth * (1.3 + particle.radius * 0.45)) % height;
    const y = (particle.y - (still ? 0 : offset) + height) % height;
    ellipse(ctx, particle.x, y, particle.radius, particle.radius, '#aee4d94a');
    if (still || speed <= streakThreshold || particle.radius < 2.7) continue;
    ctx.fillStyle = '#aee4d94a';
    ctx.fillRect(particle.x, y, 1.4, Math.min(60, (speed - streakThreshold) * 2.5));
  }
}

function drawDepthMarks(ctx, depth, depthLimit, toY, hookY, sightDepth) {
  const surface = toY(0);
  const floor = toY(depthLimit);
  if (surface > 0) {
    ctx.fillStyle = '#9fdcd014';
    ctx.fillRect(0, 0, width, surface);
    ctx.strokeStyle = '#b0f1da9c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, surface);
    for (let x = 1; x <= width; x += 5) ctx.lineTo(x, surface + Math.sin(x / 22) * 3);
    ctx.stroke();
  }
  if (floor < height) {
    ctx.fillStyle = '#06141c';
    ctx.fillRect(0, floor, width, height - floor);
    ctx.fillStyle = '#60939755';
    ctx.fillRect(0, floor, width, 2);
  }

  ctx.font = '600 16px ' + typeface;
  ctx.fillStyle = '#b1d9d589';
  const firstMark = Math.max(10, Math.ceil((depth + (180 - hookY) / pxPerMeter) / 10) * 10);
  const lastMark = Math.min(depthLimit, depth + sightDepth);
  for (let mark = firstMark; mark <= lastMark; mark += 10) {
    const y = toY(mark);
    if (y > height - 15) break;
    ctx.fillRect(width - 13, y, 13, 1);
    if (mark % 30 === 0) {
      ctx.textAlign = 'right';
      ctx.fillText(mark + ' m', width - 18, y + 5);
    }
  }
  ctx.textAlign = 'start';
}

function drawUrchin(ctx, urchin, y) {
  const { x, radius } = urchin;
  ctx.strokeStyle = '#c498b5';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < 13; i += 1) {
    const angle = i * tau / 13;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    ctx.moveTo(x + dx * radius * 0.55, y + dy * radius * 0.55);
    ctx.lineTo(x + dx * radius, y + dy * radius);
  }
  ctx.stroke();
  ellipse(ctx, x, y, radius * 0.68, radius * 0.68, '#32253e');
  ellipse(ctx, x - radius * 0.23, y - radius * 0.2, radius * 0.16, radius * 0.12, '#c498b5');
}

function drawDebris(ctx, item, y) {
  const { x, kind, radius } = item;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 2;

  if (kind === 'net') {
    ctx.rotate(-0.28);
    ctx.fillStyle = '#9a724855';
    ctx.fillRect(-radius * 0.8, -radius * 0.62, radius * 1.6, radius * 1.24);
    ctx.strokeStyle = '#d4a97c';
    ctx.beginPath();
    for (let i = -2; i <= 2; i += 1) {
      ctx.moveTo(i * radius * 0.4, -radius * 0.62);
      ctx.lineTo(i * radius * 0.4, radius * 0.62);
      ctx.moveTo(-radius * 0.8, i * radius * 0.31);
      ctx.lineTo(radius * 0.8, i * radius * 0.31);
    }
    ctx.stroke();
  } else {
    polygon(ctx, [[-12, -13], [-5, -13], [-3, -6], [6, -6], [7, -13], [13, -13],
      [13, 11], [1, 15], [-12, 10]], '#a4d8e4');
    ctx.strokeStyle = '#3a7287';
    ctx.stroke();
  }
  ctx.restore();
}

function drawWake(ctx, hook, camera, intensity, streams) {
  if (intensity <= 0) return;

  const startY = camera.toY(hook.depth - 1.1);
  const endY = camera.toY(hook.depth - (streams === 4 ? 7.2 : 5.8));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 204, width, height - 204);
  ctx.clip();
  const tint = ctx.createLinearGradient(0, endY, 0, startY);
  tint.addColorStop(0, '#b5efe300');
  tint.addColorStop(0.7, 'rgba(181,239,227,' + 0.43 * intensity + ')');
  tint.addColorStop(1, 'rgba(214,254,239,' + 0.64 * intensity + ')');
  ctx.strokeStyle = tint;
  ctx.lineWidth = streams === 4 ? 1.9 : 1.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < streams; i += 1) {
    const offset = (i - (streams - 1) / 2) * 7;
    ctx.beginPath();
    ctx.moveTo(hook.x + offset, startY);
    ctx.quadraticCurveTo(hook.x + offset * 1.7, (endY + startY) / 2,
      hook.x + offset * 2.5, endY + Math.abs(offset) * 1.35);
    ctx.stroke();
    ellipse(ctx, hook.x + offset * 1.65, startY - 5 - i * 3, 1.3, 2.2,
      'rgba(214,254,239,' + 0.48 * intensity + ')');
  }
  ctx.restore();
}

function drawHook(ctx, state, y, still) {
  const x = state.hook.x;
  ctx.save();
  if (state.invuln > 0 && !still) ctx.globalAlpha = 0.7 + 0.3 * Math.cos(state.time * tau * 2);
  ctx.strokeStyle = state.invuln > 0 ? '#f5adab' : '#cae7c8';
  ctx.lineCap = 'round';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, -5);
  ctx.lineTo(x, y - 13);
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(x, y - 9, 4, 0, tau);
  ctx.moveTo(x, y - 5);
  ctx.lineTo(x, y + 11);
  ctx.moveTo(x - 8, y - 1);
  ctx.lineTo(x + 8, y - 1);
  ctx.moveTo(x - 12, y + 3);
  ctx.quadraticCurveTo(x - 11, y + 13, x, y + 13);
  ctx.quadraticCurveTo(x + 11, y + 13, x + 12, y + 3);
  ctx.stroke();
  ctx.restore();
}

function drawHud(ctx, state) {
  ctx.fillStyle = '#071c27ed';
  ctx.beginPath();
  ctx.roundRect(22, 20, 280, 92, 12);
  ctx.fill();
  ctx.fillStyle = '#a9d4cf';
  ctx.font = '600 19px ' + typeface;
  ctx.fillText(state.bagTime > 0 ? '魚＋塑膠袋' : '已鉤', 38, 49);
  ctx.fillText('分數', 170, 49);
  ctx.fillStyle = '#f1f8e8';
  ctx.font = '800 31px ' + typeface;
  const occupied = state.bagTime > 0 ? '+1' : '';
  ctx.fillText(state.caught.length + occupied + '/' + state.capacity, 38, 86, 116);
  ctx.fillText(state.score, 170, 86, 116);
  ctx.fillStyle = '#092733';
  ctx.beginPath();
  ctx.roundRect(22, 119, 280, 39, 9);
  ctx.fill();
  ctx.fillStyle = '#e2f5d9';
  ctx.font = '700 20px ' + typeface;
  ctx.fillText('深度 ' + Math.floor(state.hook.depth) + ' m', 38, 145, 118);
  let speedLabel = state.phase === 'reeling' ? '收鉤中 ↑' : Math.round(descentSpeed(state)) + ' m/s';
  if (state.netTime > 0 && state.phase === 'diving') speedLabel += ' · 纏網';
  ctx.fillStyle = '#d7ef98';
  ctx.fillText(speedLabel, 168, 145, 115);
  const required = state.requiredKind ? ' · ' + fishNames.get(state.requiredKind)
    + ' ' + Math.min(state.objectiveCaught, 1) + '/1' : '';
  const modeLabel = state.endless
    ? ENDLESS_SECTIONS[state.endless.section.kind] + ' · 入袋 ' + state.endless.bankedTotal
      + ' · 容錯 ' + (ENDLESS.hitLimit - state.endless.hits)
    : '第 ' + state.stage + ' 關 · 目標 ' + state.target + ' 條' + required;
  ctx.fillStyle = '#092733';
  ctx.beginPath();
  ctx.roundRect(22, 165, 280, 36, 9);
  ctx.fill();
  ctx.fillStyle = state.endless?.section.kind === 'safe' ? '#d7ef98' : '#e2f5d9';
  ctx.font = '700 18px ' + typeface;
  ctx.fillText(modeLabel, 38, 189, 248);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let popups = [];
  let lastHit = -Infinity;
  let controlsTop = height;
  let nominalSpeed = null;
  let shift = null;
  let shiftStart = 0;

  return {
    resize() {
      const rect = canvas.getBoundingClientRect();
      const density = window.devicePixelRatio || 1;
      const stage = document.getElementById('stage').getBoundingClientRect();
      const oldPlayHeight = Math.min(stage.height, stage.width * height / width);
      const actionHeight = Math.max(44, ...['pull-line', 'finish-endless']
        .map(id => document.getElementById(id).getBoundingClientRect().height));
      // The controls sit outside the play area now. Reference their old in-field geometry for scale.
      controlsTop = oldPlayHeight > 0 ? height * (0.979 - actionHeight / oldPlayHeight) : height;
      canvas.width = Math.max(1, Math.round(rect.width * density));
      canvas.height = Math.max(1, Math.round(rect.height * density));
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    },
    onMotionChange(callback) {
      motion.addEventListener('change', callback);
    },
    reset() {
      popups = [];
      lastHit = -Infinity;
      nominalSpeed = null;
      shift = null;
    },
    handleEvents(state, events) {
      if (state.endless && state.phase === 'diving') {
        const nextSpeed = endlessSpeedAt(state.hook.depth - state.startDepth);
        if (nextSpeed !== nominalSpeed) {
          shift = shiftMotion(nominalSpeed, nextSpeed);
          shiftStart = state.time;
          nominalSpeed = nextSpeed;
        }
      }
      let index = 0;
      for (const event of events) {
        if (event.type !== 'catch' && event.type !== 'hit') continue;
        const hit = event.type === 'hit';
        if (hit) lastHit = state.time;
        popups.push({
          x: Math.max(48, Math.min(width - 48, state.hook.x)),
          depth: state.hook.depth,
          offset: index * 29,
          time: state.time,
          text: hit ? '−' + event.amount : '+' + event.gained,
          color: hit ? '#ffc0bd' : '#e4fca5',
        });
        index += 1;
      }
    },
    draw(state) {
      const depth = state?.hook.depth ?? 0;
      const time = state?.time ?? 0;
      const still = motion.matches;
      const speed = state?.phase === 'diving' ? descentSpeed(state) : 0;
      const streakThreshold = state?.endless ? ENDLESS.speeds[0] : HOOK.descendSpeed;
      drawWater(ctx, depth, time, still, speed, streakThreshold, Boolean(state));
      if (!state) {
        drawSurveyArt(ctx);
        return;
      }

      const travel = depth - state.startDepth;
      const normalView = (height - hookScreenY) / pxPerMeter;
      const sightDepth = state.endless ? endlessSightDepthAt(travel) : normalView;
      if (state.endless && nominalSpeed === null) nominalSpeed = endlessSpeedAt(travel);
      const motionFrame = shiftFrame(!still && state.phase === 'diving' ? shift : null, time - shiftStart);
      const camera = state.endless
        ? diveCamera(depth, sightDepth, controlsTop, motionFrame.lagPixels)
        : fixedCamera(depth);
      const { toY, hookY, farScale } = camera;
      const limit = ENDLESS.cameraNearMeters;
      ctx.save();
      const sinceHit = time - lastHit;
      if (!still && sinceHit < 0.22) ctx.translate(Math.sin(sinceHit * 105) * 5 * (1 - sinceHit / 0.22), 0);
      if (state.endless) {
        const first = travel - hookY / pxPerMeter;
        const last = travel + sightDepth;
        for (const [top, bottom] of endlessSafeBands(first, last)) {
          const y = toY(state.startDepth + top);
          const endY = toY(state.startDepth + bottom);
          ctx.fillStyle = '#8cce9b1a';
          ctx.fillRect(0, y, width, endY - y);
          ctx.fillStyle = '#a6e7ac70';
          ctx.fillRect(0, y, width, 1);
          ctx.fillRect(0, endY, width, 1);
        }
      }
      drawDepthMarks(ctx, depth, state.depthLimit, toY, hookY, sightDepth);
      if (shift) drawWake(ctx, state.hook, camera, motionFrame.trail, shift.streams);
      const compression = Math.max(0, 1 - farScale / pxPerMeter);
      for (const fish of state.fish) {
        const y = toY(fish.depth);
        if (y < -40 || y > height + 40) continue;
        const distance = Math.min(1, Math.max(0, (fish.depth - depth - limit) / 75));
        const fade = 1 - compression * distance * 0.7;
        if (fish.bonus || (fish.objective && state.objectiveCaught === 0)) {
          const radius = (fish.radius * 1.45 + 5) * fade;
          ctx.strokeStyle = '#fcdf91';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(fish.x, y, radius, 0, tau);
          ctx.stroke();
        }
        ctx.globalAlpha = fish.bonus ? 1 : fade;
        drawFish(ctx, fish, y, false, fade);
        ctx.globalAlpha = 1;
      }
      // Admit obstacles at the stable world-distance boundary above the controls.
      const obstacleLimit = state.endless ? depth + sightDepth : Infinity;
      for (const item of state.debris) {
        if (item.depth > obstacleLimit) continue;
        const y = toY(item.depth);
        if (y > -30 && y < height + 30) drawDebris(ctx, item, y);
      }
      for (const urchin of state.urchins) {
        if (urchin.depth > obstacleLimit) continue;
        const y = toY(urchin.depth);
        if (y > -30 && y < height + 30) drawUrchin(ctx, urchin, y);
      }
      drawHook(ctx, state, hookY, still);
      ctx.restore();

      popups = popups.filter(popup => time - popup.time < 0.85);
      ctx.save();
      ctx.font = '900 26px ' + typeface;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0a2532';
      ctx.lineWidth = 4;
      for (const popup of popups) {
        const age = time - popup.time;
        const y = (still ? hookY : toY(popup.depth) - age * 44) + 52 + popup.offset;
        ctx.globalAlpha = still ? 1 : Math.min(1, (0.85 - age) * 4);
        ctx.strokeText(popup.text, popup.x, y);
        ctx.fillStyle = popup.color;
        ctx.fillText(popup.text, popup.x, y);
      }
      ctx.restore();
      drawHud(ctx, state);
    },
  };
}


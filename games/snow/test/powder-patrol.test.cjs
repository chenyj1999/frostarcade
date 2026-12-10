const assert = require('node:assert/strict');

const { readFileSync, readdirSync } = require('node:fs');
const { performance } = require('node:perf_hooks');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const source = 'index.html';
const dt = 1 / 60;
const up = { x: 0, y: -1 };
const idle = { x: 0, y: 0 };
const sum = values => values.reduce((total, value) => total + value, 0);

function eventTarget(properties = {}) {
  const listeners = new Map();
  return {
    ...properties,
    addEventListener(type, callback) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(callback);
    },
    fire(type, event = {}) {
      for (const callback of listeners.get(type) || []) callback(event);
    },
  };
}

function boot({ initial, storageFails = false, debug = false } = {}) {
  const storage = initial ? new Map(initial) : new Map();
  const canvasCalls = { updates: 0, last: null };
  const noop = () => {};
  const context = new Proxy({
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(image, x, y, rx, ry, rw, rh) {
      canvasCalls.updates++;
      canvasCalls.last = { rx, ry, rw, rh };
    },
    createLinearGradient() { return { addColorStop: noop }; },
    measureText(value) { return { width: value.length * 7 }; },
  }, { get: (target, property) => target[property] ?? noop });
  const element = () => eventTarget({
    dataset: {}, style: {}, children: [], hidden: false, textContent: '',
    showModal() { this.open = true; },
    close() { this.open = false; this.fire('close'); },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this[name] = value; },
    getContext() { return context; },
    querySelectorAll() { return this.controls || []; },
    setPointerCapture: noop, focus: noop,
  });
  const nodes = new Map([...html.matchAll(/<([\w-]+)[^>]*\bid="([^"]+)"([^>]*)>/g)]
    .map(([, tag, id, tail]) => [id, Object.assign(element(), { tagName: tag.toUpperCase(), hidden: /\bhidden\b/.test(tail) })]));
  nodes.get('debug').controls = ['radius', 'halfAngle', 'rate', 'speed']
    .map(tune => Object.assign(element(), { dataset: { tune } }));
  const document = eventTarget({
    hidden: false,
    getElementById(id) {
      assert.ok(nodes.has(id), '缺少 HTML 元素 ' + id);
      return nodes.get(id);
    },
    createElement: element,
  });
  const window = eventTarget({
    innerWidth: 980, innerHeight: 700, devicePixelRatio: 3,
    matchMedia: () => ({ matches: false }),
  });
  let frame;
  let time = 0;
  const sandbox = vm.createContext({
    window, document, performance, atob, btoa, URLSearchParams,
    location: { search: debug ? '?debug=1' : '' },
    requestAnimationFrame(callback) { frame = callback; },
    localStorage: {
      getItem(key) {
        if (storageFails) throw new Error('storage read failed');
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        if (storageFails) throw new Error('storage write failed');
        storage.set(key, value);
      },
    },
  });
  // 僅在測試的 VM 副本取得閉包內物件，交付頁面不需要全域掛鉤。
  const instrumented = script.replace(/\}\)\(\);\s*$/,
    'return { TUNING, CELL, FIELDS, UPGRADES, game, input, suck, SnowField, fieldConfig, encodeDepth, decodeDepth, overlaps, SAVE_KEY, SOUND_KEY }; })();');
  const exports = vm.runInContext(instrumented, sandbox, { filename: source });
  assert.ok(exports);
  return {
    ...exports, storage, nodes, window, document, canvasCalls,
    frame(step = dt) {
      time += step * 1000;
      frame(time);
    },
  };
}

test('可解析 HTML 內嵌腳本，交付僅有內嵌資源', () => {
  assert.doesNotThrow(() => new vm.Script(script, { filename: source }));
  assert.doesNotMatch(html, /\b(?:src|href)\s*=\s*["'](?:\/|https?:)|\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(|window\.__/i);
  assert.ok(readdirSync(root).includes('.nojekyll'));
});

test('吸雪限定扇形、跳過障礙、回傳局部範圍，容量與雪厚增量一致', () => {
  const { suck } = boot();
  const field = { cols: 32, rows: 32, depth: new Float32Array(1024).fill(1), blocked: new Uint8Array(1024), totalNow: 1023 };
  const cell = (x, y) => y * field.cols + x;
  field.blocked[cell(9, 8)] = 1;
  field.depth[cell(9, 8)] = 0;
  const first = suck(field, 68, 68, 0, 90, .5, 2, .05, Infinity);
  assert.ok(first.removedDepth > 0);
  assert.ok(field.depth[cell(10, 8)] < field.depth[cell(16, 8)]);
  assert.equal(field.depth[cell(8, 14)], 1);
  assert.equal(field.depth[cell(7, 8)], 1);
  assert.equal(field.depth[cell(9, 8)], 0);
  assert.ok(first.dirtyRect.w < field.cols && first.dirtyRect.h < field.rows);
  for (const angle of [0, .72, 2.31, -2.9, -1.5]) {
    const before = sum(field.depth);
    const cap = .014;
    const result = suck(field, 68, 68, angle, 90, .6, 2, .05, cap);
    assert.ok(result.removedDepth <= cap && result.removedDepth > cap - .00002);
    assert.ok(Math.abs(before - sum(field.depth) - result.removedDepth) < 1e-9);
    assert.ok(Math.abs(field.totalNow - sum(field.depth)) < 1e-9);
  }
  assert.equal(suck(field, 68, 68, 0, 90, .5, 2, .05, 0).dirtyRect, null);
});

test('RLE 量化值往返相同，拒絕截斷、超長、非法深度及空跑段', () => {
  const { encodeDepth, decodeDepth } = boot();
  const values = Float32Array.of(...new Array(302).fill(1.23), 0, .005, .247, 2);
  const encoded = encodeDepth(values);
  const output = decodeDepth(encoded, values.length);
  assert.equal(encodeDepth(output), encoded);
  assert.ok(values.every((value, i) => Math.abs(value - output[i]) <= .0050001));
  for (const bad of ['', '!!', btoa('\x01'), btoa('\x00\x01'), btoa('\x01\xc9')]) {
    assert.throws(() => decodeDepth(bad, 1));
  }
  assert.throws(() => decodeDepth(encoded, values.length - 1));
  assert.throws(() => decodeDepth(encoded, values.length + 1));
});

test('假 DOM 以主迴圈連跑 30,000 幀，覆蓋指標、方向鍵、取消與暫停', () => {
  const app = boot({ debug: true, storageFails: true });
  const { game, window, nodes, canvasCalls } = app;
  const world = nodes.get('world');
  assert.equal(world.width, 1960);
  app.frame();
  const start = { ...game.player };
  window.fire('keydown', { code: 'ArrowUp', preventDefault() {} });
  for (let i = 0; i < 60; i++) app.frame();
  assert.ok(game.player.y < start.y - 135);
  assert.ok(game.bucket > 0);
  assert.ok(canvasCalls.last.rw < game.field.cols);
  window.fire('keyup', { code: 'ArrowUp' });
  const beforeDrag = game.player.x;
  world.fire('pointerdown', { pointerId: 4, button: 0, clientX: 100, clientY: 490 });
  world.fire('pointermove', { pointerId: 4, clientX: 151, clientY: 490 });
  for (let i = 0; i < 60; i++) app.frame();
  assert.ok(game.player.x > beforeDrag + 100);
  window.fire('pointercancel', { pointerId: 4 });
  assert.equal(app.input.stick, null);
  const angle = game.player.angle;
  for (let i = 0; i < 29999 - 120; i++) app.frame();
  assert.equal(game.player.angle, angle);
  assert.match(nodes.get('metrics').textContent, /60 幀／秒/);
  nodes.get('menu-button').fire('click');
  assert.ok(game.paused);
  nodes.get('menu-close').fire('click');
  assert.ok(!game.paused);
  window.fire('pagehide');
  assert.ok(!app.storage.size);
});

test('卸雪逐塊結算，四項升級、容量上限與升級面板正確', () => {
  const { game, nodes } = boot();
  const base = game.spec();
  game.bucket = base.capacity;
  assert.ok(game.full());
  game.player = { ...game.player, ...game.field.station };
  game.update(dt, idle, dt);
  assert.ok(game.bucket < base.capacity);
  assert.equal(game.coins, 0);
  for (let i = 0; i < 144; i++) game.update(dt, idle, dt);
  assert.equal(game.coins, base.capacity);
  assert.equal(game.bucket, 0);
  assert.equal(game.buy('power'), false);
  game.coins = 1000;
  game.player = { ...game.player, ...game.field.workbench };
  game.update(dt, idle, dt);
  assert.equal(nodes.get('upgrades').hidden, false);
  for (const id of ['power', 'range', 'tank', 'pace']) assert.ok(game.buy(id));
  const next = game.spec();
  assert.equal(game.coins, 800);
  assert.equal(game.cost(1), 77);
  assert.equal(next.rate, base.rate * 1.15);
  assert.equal(next.radius, base.radius + 8);
  assert.equal(next.halfAngle, 33.5 * Math.PI / 180);
  assert.equal(next.capacity, base.capacity + 25);
  assert.equal(next.speed, base.speed * 1.06);
  game.update(dt, { x: 0, y: -1 }, dt);
  for (let i = 0; i < 60; i++) game.update(dt, up, dt);
  assert.equal(nodes.get('upgrades').hidden, true);
  game.levels.tank = 10;
  game.player = { ...game.player, ...game.field.station };
  game.bucket = game.spec().capacity;
  for (let i = 0; i < 151; i++) game.update(dt, idle, dt);
  assert.equal(game.bucket, 0);
  assert.equal(game.transfers.length, 0);
  game.updateHud();
  assert.equal(nodes.get('bucket').textContent, '桶 0 / 350');
});

test('固定種子、障礙碰撞、寶物、掃光、獎金及第 4 塊之後生成', () => {
  const { game, SnowField, fieldConfig, TUNING, overlaps, nodes } = boot();
  const field = game.field;
  assert.equal(field.depth.length, 30000);
  assert.deepEqual(new SnowField(fieldConfig(0)).obstacles, field.obstacles);
  assert.ok(field.blocked.some(value => value === 1));
  assert.equal(field.depth.reduce((n, value, i) => n + (field.blocked[i] ? value : 0), 0), 0);
  const rock = field.obstacles.find(item => item.r);
  game.player.x = rock.x - rock.r - game.player.r - 4;
  game.player.y = rock.y;
  for (let i = 0; i < 60; i++) game.update(dt, { x: 1, y: 0 }, dt);
  assert.ok(game.player.x < rock.x);
  assert.equal(overlaps(rock, game.player.x, game.player.y, game.player.r), false);
  const item = field.treasures[0];
  for (const index of item.cells) {
    field.totalNow -= field.depth[index];
    field.depth[index] = 0;
  }
  game.revealTreasures({ x: item.cx - 1, y: item.cy - 1, w: 3, h: 3 });
  assert.equal(game.coins, TUNING.treasureReward);
  assert.equal(game.found.size, 1);
  // 建立正好超過 98% 的合法殘雪，測試完整掃光而非直接設定完成。
  field.totalNow = 0;
  const remaining = field.totalInitial * .019;
  for (let i = 0; i < field.depth.length; i++) {
    field.depth[i] = Math.min(field.depth[i], Math.max(0, remaining - field.totalNow));
    field.totalNow += field.depth[i];
  }
  for (let i = 0; i < 45; i++) game.update(dt, idle, dt);
  assert.ok(game.complete);
  assert.equal(sum(field.depth), 0);
  assert.equal(game.found.size, 8);
  assert.equal(game.coins, 300 + 8 * TUNING.treasureReward);
  assert.equal(nodes.get('progress').textContent, '清除 100%');
  game.update(dt, idle, dt);
  assert.equal(game.coins, 300 + 8 * TUNING.treasureReward);
  game.player = { ...game.player, ...field.gate };
  game.update(dt, idle, dt);
  assert.equal(game.fieldBounds.name, '街道');
  assert.equal(game.coins, 100 + 8 * TUNING.treasureReward);
  assert.equal(fieldConfig(3).fee, 1500);
  assert.equal(fieldConfig(4).fee, 2100);
  assert.equal(fieldConfig(42).width, 2400);
  assert.equal(fieldConfig(42).height, 3600);
  assert.equal(fieldConfig(42).thickRatio, .8);
});

test('定時、重載與離頁存檔，保留進度及在途雪塊，壞檔回到新遊戲', () => {
  const app = boot();
  const { game, storage, SAVE_KEY, SOUND_KEY } = app;
  for (let i = 0; i < 310; i++) game.update(dt, up, dt);
  assert.ok(storage.has(SAVE_KEY));
  game.coins = 110;
  game.player = { ...game.player, ...game.field.workbench };
  assert.ok(game.buy('range'));
  const item = game.field.treasures[0];
  for (const index of item.cells) {
    game.field.totalNow -= game.field.depth[index];
    game.field.depth[index] = 0;
  }
  game.revealTreasures({ x: item.cx - 1, y: item.cy - 1, w: 3, h: 3 });
  game.player = { ...game.player, ...game.field.station };
  game.update(dt, idle, dt);
  assert.ok(game.transfers.length);
  game.toggleSound();
  assert.equal(storage.get(SOUND_KEY), '0');
  app.window.fire('pagehide');

  const loaded = boot({ initial: storage }).game;
  const original = game.serialize();
  assert.equal(JSON.stringify(loaded.serialize()), JSON.stringify(original));
  assert.ok(Math.abs(loaded.field.progress() - game.field.progress()) <= .005);
  assert.equal(loaded.sound, false);
  for (let i = 0; i < 15; i++) loaded.update(dt, idle, dt);
  assert.ok(loaded.coins > original.coins);

  for (const bad of ['{', JSON.stringify({ ...original, version: 2 }),
    JSON.stringify({ ...original, depth: 'AA==' }), JSON.stringify({ ...original, coins: -3 })]) {
    const result = boot({ initial: [[SAVE_KEY, bad]] });
    assert.equal(result.game.fieldIndex, 0);
    assert.equal(result.game.coins, 0);
    assert.equal(result.game.field.progress(), 0);
  }
  const restart = boot({ initial: storage });
  restart.nodes.get('menu-button').fire('click');
  restart.nodes.get('restart').fire('click');
  restart.nodes.get('restart-yes').fire('click');
  assert.equal(restart.game.coins, 0);
  assert.equal(JSON.parse(restart.storage.get(SAVE_KEY)).coins, 0);
});


test('音效由操作解鎖，只有吸到雪才播放，並隨桶量提高音高', () => {
  const { game, window, nodes } = boot();
  const pitches = [];
  const volumes = [];
  let created = 0;
  window.AudioContext = class {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
      created++;
    }
    createOscillator() {
      return {
        frequency: { setTargetAtTime: frequency => pitches.push(frequency) },
        connect: gain => gain,
        start() {},
      };
    }
    createGain() {
      return { gain: { setTargetAtTime: volume => volumes.push(volume) }, connect() {} };
    }
  };
  game.update(dt, idle, dt);
  assert.equal(created, 0);
  window.fire('pointerdown');
  assert.equal(created, 1);
  game.update(dt, idle, dt);
  assert.equal(volumes.length, 0);
  for (let i = 0; i < 100; i++) game.update(dt, up, dt);
  assert.ok(volumes[0] > 0);
  assert.ok(pitches.at(-1) > pitches[0]);
  game.update(dt, idle, dt);
  assert.equal(volumes.at(-1), 0);
  game.update(dt, up, dt);
  nodes.get('menu-button').fire('click');
  assert.equal(volumes.at(-1), 0);
});

function directionTo(player, point, speed) {
  const dx = point.x - player.x;
  const dy = point.y - player.y;
  const distance = Math.max(Math.hypot(dx, dy), speed * dt);
  return { x: dx / distance, y: dy / distance };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function makePatrol(game) {
  const { width, height } = game.fieldBounds;
  const edge = game.player.r;
  const stride = Math.min(82, 45 + 19 * game.fieldIndex);
  const waypoints = [];
  // 橫走割草機路線。先從後院出入口附近開始，移動至下一列時反向。
  for (let y = height - edge; y > edge - stride; y -= stride) {
    const lane = Math.max(edge, y);
    const westbound = waypoints.length % 4 === 2;
    waypoints.push(
      { x: westbound ? width - edge : edge, y: lane },
      { x: westbound ? edge : width - edge, y: lane },
    );
  }
  return waypoints;
}

function searchPatch(game, cell, salt) {
  const { depth, cols, rows } = game.field;
  const { player, fieldBounds } = game;
  const tile = 7;
  let best;
  let high = 0;
  for (let y = 0; y < rows; y += tile) {
    for (let x = 0; x < cols; x += tile) {
      let snow = 0;
      let sx = 0;
      let sy = 0;
      for (let ey = y; ey < Math.min(rows, y + tile); ey++) {
        for (let ex = x; ex < Math.min(cols, x + tile); ex++) {
          const weight = depth[ey * cols + ex];
          snow += weight;
          sx += weight * ex;
          sy += weight * ey;
        }
      }
      if (snow < .55) continue;
      const target = { x: (sx / snow + .5) * cell, y: (sy / snow + .5) * cell };
      const score = snow / (1 + distance(player, target) / 166) *
        (1 + .08 * Math.sin(salt * 907 + x * 71 + y * 11));
      if (score <= high) continue;
      high = score;
      best = target;
    }
  }
  if (!best) return [];
  const { width, height } = fieldBounds;
  const edge = player.r;
  const clamp = (value, max) => Math.max(edge, Math.min(max - edge, value));
  const route = [
    [{ x: clamp(best.x - 75, width), y: best.y }, { x: clamp(best.x + 32, width), y: best.y }],
    [{ x: clamp(best.x + 75, width), y: best.y }, { x: clamp(best.x - 32, width), y: best.y }],
    [{ x: best.x, y: clamp(best.y - 75, height) }, { x: best.x, y: clamp(best.y + 32, height) }],
    [{ x: best.x, y: clamp(best.y + 75, height) }, { x: best.x, y: clamp(best.y - 32, height) }],
  ];
  route.sort((a, b) => {
    const score = path => distance(player, path[0]) + 3 * Math.max(0, 67 - distance(best, path[0]));
    return score(a) - score(b);
  });
  return route[0];
}

function makeRobot(app) {
  const { game, TUNING } = app;
  let rng = 349;
  function random() {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  }
  let waypoints;
  let state;
  let index = -1;
  let trips;
  let firstUpgrade;
  let start;
  let firstAffordable;
  let sidestep = null;
  let seekingSince;
  let ref;
  let target;
  let targetSince;
  const results = [];
  const priorities = ['power', 'range', 'power', 'range', 'tank', 'power', 'range', 'pace', 'tank', 'power', 'pace', 'range', 'power',
    'tank', 'pace', 'range', 'tank', 'power', 'range', 'pace', 'power', 'range', 'tank', 'pace', 'power', 'range', 'pace'];
  let nextUpgrade = 0;

  function tick(time) {
    if (index !== game.fieldIndex) {
      index = game.fieldIndex;
      waypoints = makePatrol(game);
      state = 'patrol';
      trips = 0;
      start = time;
      seekingSince = time;
      target = null;
      ref = { ...game.player };
      sidestep = null;
    }
    if (firstAffordable === undefined && game.coins >= game.cost(0)) firstAffordable = time;
    if (game.complete && !results[index]) {
      results[index] = { field: game.fieldBounds.name, seconds: Math.round(time - start), unloadingTrips: trips };
    }
    if (game.complete && state !== 'gate' && state !== 'unload') {
      state = game.full() ? 'unload' : 'gate';
    } else if (state === 'patrol' && (game.full() ||
        (nextUpgrade === 0 && game.bucket >= Math.max(25, 52 - game.coins)))) {
      state = 'unload';
    }
    const nextId = priorities[nextUpgrade];
    const canUpgrade = nextId && game.coins >= game.cost(game.levels[nextId]);

    let objective;
    let reach;
    if (state === 'unload') {
      objective = game.field.station;
      reach = TUNING.meltRadius - 6;
      if (distance(game.player, objective) <= reach) {
        if (game.bucket > 0 || game.transfers.length) return idle;
        trips++;
        if (game.complete && results[index]) results[index].unloadingTrips = trips;
        state = game.complete ? 'gate' : canUpgrade ? 'upgrade' : 'patrol';
        return idle;
      }
    } else if (state === 'upgrade') {
      objective = game.field.workbench;
      reach = TUNING.upgradeRadius - 5;
      if (distance(game.player, objective) <= reach) {
        while (priorities[nextUpgrade] && game.buy(priorities[nextUpgrade])) {
          nextUpgrade++;
          if (firstUpgrade === undefined) firstUpgrade = time;
        }
        state = 'patrol';
        return idle;
      }
    } else if (state === 'gate') {
      objective = game.field.gate;
      reach = TUNING.gateRadius - 4;
    } else {
      if (!waypoints.length) waypoints = searchPatch(game, app.CELL, random());
      while (waypoints.length && distance(game.player, waypoints[0]) < 3.8) waypoints.shift();
      objective = waypoints[0];
      reach = 3.8;
      if (!objective) return idle;
    }

    if (target !== objective) {
      ref = { ...game.player };
      seekingSince = time;
      sidestep = null;
      target = objective;
      targetSince = time;
    }
    if (state === 'patrol' && time - targetSince > 14) {
      waypoints.shift();
      return idle;
    }
    if (sidestep && (distance(game.player, sidestep) < 7 || time > sidestep.until)) sidestep = null;
    if (time - seekingSince >= .43) {
      if (!sidestep && distance(game.player, ref) < 15 && distance(game.player, objective) > reach) {
        const angle = Math.atan2(objective.y - game.player.y, objective.x - game.player.x) +
          (random() < .5 ? -1 : 1) * (1 + random() * 1.2);
        const { width, height } = game.fieldBounds;
        const r = game.player.r;
        sidestep = {
          x: Math.max(r, Math.min(width - r, game.player.x + Math.cos(angle) * 76)),
          y: Math.max(r, Math.min(height - r, game.player.y + Math.sin(angle) * 76)),
          until: time + .48,
        };
      }
      ref = { ...game.player };
      seekingSince = time;
    }
    return directionTo(game.player, sidestep || objective, game.spec().speed);
  }
  return { tick, results, timing: () => ({ firstAffordable, firstUpgrade, current: game.fieldBounds.name, progress: game.field.progress() }) };
}

test('機器人實玩 30 分鐘並量測局部雪格更新', t => {
  const app = boot();
  const { game } = app;
  const robot = makeRobot(app);
  let updates = 0;
  let gridTime = 0;
  const vacuum = game.vacuum.bind(game);
  game.vacuum = (...args) => {
    const start = performance.now();
    const result = vacuum(...args);
    gridTime += performance.now() - start;
    updates++;
    return result;
  };
  for (let frame = 0; frame < 30 * 60 * 60; frame++) {
    game.update(dt, robot.tick(frame * dt), dt);
  }
  const timing = robot.timing();
  const mean = gridTime / updates;
  t.diagnostic(JSON.stringify({ ...timing, averageGridMs: +mean.toFixed(3), gridUpdates: updates, results: robot.results }));
  assert.ok(updates > 1000);
  assert.ok(mean < 2, '雪地更新平均必須小於 2 毫秒');
  assert.ok(timing.firstAffordable <= 60 && timing.firstUpgrade <= 60, '60 秒內應能購買首次升級');
  assert.ok(game.fieldIndex >= 3, '30 分鐘須抵達第 4 塊');
  assert.ok(robot.results[0].seconds >= 4 * 60 && robot.results[0].seconds <= 8 * 60);
  assert.ok(robot.results[0].unloadingTrips >= 6 && robot.results[0].unloadingTrips <= 12);
});

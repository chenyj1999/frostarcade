import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const games = JSON.parse(await read('games.json'));
const home = await read('index.html');

test('大廳登錄三個既有遊戲並保留可用的靜態連結', async () => {
  assert.deepEqual(games.map(game => game.id), ['chop', 'snow', 'fishing']);
  for (const { path, cover } of games) {
    assert.ok(home.includes(`href="${path}"`));
    for (const resource of [path, cover]) {
      assert.ok(resource.startsWith('./'));
      assert.ok((await stat(new URL(resource, root))).isFile());
    }
  }
});

test('GS6 霜林拓荒階段變更紀錄隨遊戲保留於原始碼', async () => {
  assert.match(await read('games/chop/HUB_CHANGES.md'), /^## P0\b/m);
});

test('GS7 保留霜林拓荒的回大廳連結與登錄資料', async () => {
  assert.equal(games.find(game => game.id === 'chop').backButton, undefined);
  assert.match(await read('games/chop/index.html'), /href="\.\.\/\.\.\/index\.html"[^>]*>[^<]*回大廳/);
});

test('打包器收錄霜林拓荒 HTML、樣式與模組', async () => {
  const packager = await read('scripts/package-site.mjs');
  for (const path of ['games/chop/index.html', 'games/chop/style.css', 'games/chop/src']) {
    assert.ok(packager.includes(`'${path}'`));
    assert.ok(await stat(new URL(path, root)));
  }
});

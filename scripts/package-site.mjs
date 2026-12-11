import assert from 'node:assert/strict';
import { cp, mkdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const source = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? 'dist');
const site = new URL('https://example.github.io/frostarcade/');
const publicFiles = [
  'index.html',
  'games.json',
  'hub',
  'games/chop/index.html',
  'games/chop/style.css',
  'games/chop/src',
  'games/snow/index.html',
  'games/fishing/index.html',
  'games/fishing/style.css',
  'games/fishing/src',
];

await mkdir(output);
for (const path of publicFiles) {
  await cp(join(source, path), join(output, path), { recursive: true });
}

function publicFile(relative, base = site) {
  const url = new URL(relative, base);
  assert.ok(url.href.startsWith(site.href), `Link leaves the Pages project: ${relative}`);
  return join(output, decodeURIComponent(url.pathname.slice(site.pathname.length)));
}

const games = JSON.parse(await readFile(join(output, 'games.json'), 'utf8'));
assert.ok(Array.isArray(games) && games.length > 0, 'A published game list is required');
assert.equal(new Set(games.map(game => game.id)).size, games.length, 'Game IDs must be unique');
const homeHtml = await readFile(join(output, 'index.html'), 'utf8');
new vm.Script(await readFile(publicFile('./hub/hub.js'), 'utf8'), { filename: 'hub/hub.js' });
for (const [, resource] of homeHtml.matchAll(/\b(?:src|href)="(\.\/hub\/[^"]+)"/g)) {
  assert.ok((await stat(publicFile(resource))).isFile());
}
for (const game of games) {
  const gameHtml = await readFile(publicFile(game.path), 'utf8');
  assert.ok(homeHtml.includes(`href="${game.path}"`), `Missing fallback for ${game.id}`);
  assert.ok((await stat(publicFile(game.cover))).isFile());
  const link = gameHtml.match(/<a href="([^"]+)"[^>]*>[^<]*回大廳<\/a>/);
  assert.ok(link, `Missing return link for ${game.id}`);
  assert.equal(new URL(link[1], new URL(game.path, site)).href, new URL('index.html', site).href);
  for (const [, code] of gameHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    new vm.Script(code, { filename: game.path });
  }
}
console.log(`Packaged and checked ${games.length} games in ${output}`);

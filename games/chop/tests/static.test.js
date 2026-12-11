import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const text = relative => readFile(resolve(root, relative), 'utf8');
const html = await text('index.html');
const sourceNames = await readdir(resolve(root, 'src'), { recursive: true });
const paths = ['index.html', 'style.css', ...sourceNames.filter(name => name.endsWith('.js')).map(name => 'src/' + name)];
const entries = await Promise.all(paths.map(async name => [name, await text(name)]));

test('ST1 viewport permits zoom and includes cutout insets', () => {
  assert.match(html, /viewport-fit=cover/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=/);
});
test('ST2 relative references work on case-sensitive hosts', async () => {
  for (const [name, source] of entries) {
    const refs = [...source.matchAll(/(?:\b(?:src|href)=["']|\bfrom\s+['"]|\burl\(["']?)([^"'\s)]+)/g)];
    for (const [, ref] of refs) {
      assert.match(ref, /^\.\.?\//, name + ': ' + ref);
      let path = dirname(resolve(root, name));
      for (const segment of ref.split('/')) {
        if (segment === '.') continue;
        if (segment !== '..') assert.ok((await readdir(path)).includes(segment), ref);
        path = resolve(path, segment);
      }
    }
  }
});
test('ST3 no external URLs in production files', () => {
  for (const [, source] of entries) assert.doesNotMatch(source, /https?:\/\//);
});
test('ST4 avoid dynamic evaluation and keep game logic independent of the DOM', () => {
  for (const [name, source] of entries) {
    assert.doesNotMatch(source, /\beval\(|\bdocument\.write\(|new Function\(/);
    if (name.startsWith('src/logic')) assert.doesNotMatch(source, /\b(?:window|document)\b/);
  }
});
test('ST5 test interface declaration is gated', async () => {
  const main = await text('src/main.js');
  assert.match(main, /const testMode = params\.get\('test'\) === '1'/);
  assert.match(main, /if \(testMode\) \{\s*function drawFrame[\s\S]+?window\.__chopTest =/);
  assert.equal((main.match(/window\.__chopTest/g) ?? []).length, 1);
});
test('ST6 no dependencies', async () => {
  const manifest = JSON.parse(await text('package.json'));
  assert.equal(manifest.dependencies, undefined);
  assert.equal(manifest.devDependencies, undefined);
});
test('ST7 no new Chop image, audio or workflow files', async () => {
  const files = await readdir(root, { recursive: true });
  assert.ok(files.every(file => !/\.(png|jpe?g|webp|gif|mp3|wav|ogg)$/i.test(file) &&
    !file.replaceAll('\\','/').includes('.github/workflows')));
});
test('ST8 storage keys retain the Chop namespace', () => {
  const config = entries.find(([name]) => name.endsWith('config.js'))[1];
  const keys = [...config.matchAll(/(?:SAVE|SOUND|PREFS|FOCUS)_KEY = '([^']+)'/g)].map(([, key]) => key);
  assert.equal(keys.length, 5);
  assert.ok(keys.every(key => key.startsWith('shuanglin_')));
});
test('ST9 game canvas and status have accessible metadata', () => {
  assert.match(html, /<canvas[^>]+role="img"[^>]+aria-label="[^"]+"/);
  assert.match(html, /id="toast"[^>]+aria-live="polite"/);
});

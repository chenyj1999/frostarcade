import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = url => readFileSync(url, 'utf8');

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.js') ? [path] : [];
  });
}

test('HTML includes the stylesheet and module and uses only relative asset paths', () => {
  const html = read(new URL('index.html', root));
  const assets = [...html.matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)]
    .map(([, double, single, plain]) => double ?? single ?? plain);
  for (const required of ['./style.css', './src/main.js']) assert.ok(assets.includes(required));
  for (const path of assets) {
    assert.doesNotMatch(path, /^(?:[/\\]|[a-z][\w+.-]*:)/i);
    assert.ok(statSync(new URL(path, root)).isFile());
  }
});

test('all project imports use existing relative files', () => {
  for (const source of sourceFiles(new URL('src/', root))) {
    const imports = read(source).matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)['"]([^'"]+)['"]/g);
    for (const [, path] of imports) {
      assert.match(path, /^\.\.?\//, source.pathname);
      assert.ok(statSync(new URL(path, source)).isFile());
    }
  }
});

test('logic contains no DOM, browser storage or animation frame references', () => {
  for (const source of sourceFiles(new URL('src/logic/', root))) {
    assert.doesNotMatch(read(source), /document|window|localStorage|requestAnimationFrame|canvas/, source.pathname);
  }
});

test('package is dependency-free and npm test uses automatic Node discovery', () => {
  const manifest = JSON.parse(read(new URL('package.json', root)));
  assert.equal(manifest.scripts.test, 'node --test');
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.ok(!Object.hasOwn(manifest, field));
  }
});


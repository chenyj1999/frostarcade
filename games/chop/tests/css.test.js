import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
test('CSS1 respect reduced motion in HUD and menu', () => {
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]+animation:none;transition:none/);
});
test('CSS2 include all four safe-area insets', () => {
  for (const side of ['top','right','bottom','left']) assert.ok(css.includes('env(safe-area-inset-' + side));
});
test('CSS3 gear and menu meet the 48 CSS pixel touch target', () => {
  assert.match(css, /#gear\{[^}]*min-width:48px;min-height:48px/);
  assert.match(css, /#menu button,\.btn\{[^}]*min-width:48px;min-height:48px/);
});
test('CSS4 landscape panel remains scrollable', () => {
  assert.match(css, /max-height:\s*480px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]+#upg\{[^}]*overflow-y:auto/);
});
test('CSS5 touch-action separates game touches and standard UI controls', () => {
  assert.match(css, /canvas\{[^}]*touch-action:none/);
  assert.match(css, /html,body\{[^}]*touch-action:manipulation/);
});
test('CSS6 fixed pixel font sizes all meet the minimum', () => {
  for (const [, size] of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(size) >= 11);
});

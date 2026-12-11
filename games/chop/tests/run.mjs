import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const files = [
  'rng.test.js', 'baseline.test.js', 'chop.test.js', 'art-motion.test.js', 'guide.test.js', 'economy.test.js',
  'ladder.test.js', 'save.test.js', 'static.test.js', 'css.test.js', 'fx.test.js', 'audio.test.js', 'haptics.test.js',
  'spawn.test.js', 'golden.test.js', 'preview.test.js', 'threat.test.js', 'boundaries.test.js', 'events.test.js'
];
const result = spawnSync(process.execPath, [
  '--test', '--test-isolation=none', ...files.map(file => fileURLToPath(new URL(file, import.meta.url)))
], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

function run(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${args.join(' ')} exited with ${signal ?? code}`));
    });
  });
}

const temporary = await mkdtemp(join(tmpdir(), 'frostarcade-test-'));
try {
  await run('--check', 'hub/hub.js');
  await run('scripts/package-site.mjs', join(temporary, 'site'));
  await run('games/chop/tests/audit-storage.mjs');
  await run('--test', '--test-isolation=none', 'scripts/hub.test.mjs');
  const games = await readdir(join(root, 'games'), { withFileTypes: true });
  for (const game of games.filter(entry => entry.isDirectory())) {
    const directory = join(root, 'games', game.name);
    const path = join(directory, 'package.json');
    if (!(await stat(path, { throwIfNoEntry: false }))) continue;
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    if (manifest.scripts?.test) {
      const npm = process.env.npm_execpath;
      if (!npm) throw new Error('Run this suite through npm.');
      const options = manifest.scripts.test === 'node --test' ? ['--', '--test-isolation=none'] : [];
      await run(npm, '--prefix', directory, 'test', ...options);
    }
  }
  const strict=process.argv.includes('--strict');
  await run(strict?'games/chop/tests/e2e/run.mjs':'games/chop/tests/e2e/smoke.mjs',...(strict?['--strict']:[]));
} finally {
  await rm(temporary, { recursive: true, force: true });
}

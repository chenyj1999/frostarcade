import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { withChrome } from './chrome.mjs';
import { playChop } from '../support/bot.js';

const seeds = [11, 23, 37, 53, 71];
const options = process.argv.slice(2);
const destination = options.find(option => !option.startsWith('--'));
const fields = [
  't_first_resource', 't_first_full', 't_first_delivery', 't_first_worker', 't_workbench',
  't_first_upgrade_purchased', 't_east_forest', 'max_structure_gap', 'max_silent_gap', 'visible_tree_median'
];
await withChrome(async open => {
  const page = await open(390, 844, true, { path: '/games/chop/index.html?test=1' });
  try {
    const runs = [];
    for (const seed of seeds) {
      runs.push(await page.evaluate(`(${playChop})(${JSON.stringify({ seed, seconds: 300 })})`));
    }
    assert.deepEqual(page.errors, []);
    const medians = Object.fromEntries(fields.map(field => {
      const values = runs.map(run => run[field] ?? Infinity).sort((a, b) => a - b);
      return [field, Number.isFinite(values[2]) ? Number(values[2].toFixed(3)) : null];
    }));
    const full = runs.map(run => run.t_first_full);
    const fullRatio = full.every(Number.isFinite) ? Math.max(...full) / Math.min(...full) : null;
    const output = JSON.stringify({ seeds, runs, medians, fullRatio }, null, 2) + '\n';
    console.log(output);
    if (destination) await writeFile(destination, output);
    if (options.includes('--gate')) {
      const limits = {
        t_first_resource: [0, 3.5], t_first_full: [6, 12], t_first_delivery: [0, 15],
        t_first_worker: [15, 25], t_workbench: [0, 50], t_first_upgrade_purchased: [0, 75],
        t_east_forest: [0, 100], max_structure_gap: [0, 60], max_silent_gap: [0, 1.7]
      };
      for (const [key, [min, max]] of Object.entries(limits)) {
        const value = medians[key];
        assert.ok(Number.isFinite(value) && value >= min && value <= max,
          `${key}=${value}, expected ${min}–${max}`);
      }
      assert.ok(Number.isFinite(fullRatio) && fullRatio <= 1.25, 'full bag timing ratio exceeds 1.25');
      assert.ok(runs.every(run => run.t_first_full >= 6 && run.t_first_worker >= 15),
        'an individual seed fell below the pacing floor');
      console.log('E4 five-seed pace gate passed');
    }
    if(options.includes('--forest')){
      assert.ok(Number.isFinite(medians.visible_tree_median)&&medians.visible_tree_median>=5,
        'E5 median visible trees below five');
      console.log('E5 median visible trees: '+medians.visible_tree_median);
    }
  } finally {
    await page.close();
  }
}, { strict: true });

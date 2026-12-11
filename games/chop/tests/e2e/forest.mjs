import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

export async function checkForest(page) {
  const results=await page.evaluate(`(() => {
    const t=window.__chopTest;
    const dt=1/30;
    const events=[];
    window.addEventListener('frostarcade:event',event=>events.push(event.detail));
    t.seed(37);t.reset({save:{stock:12,stepN:0}});
    const initial=document.querySelector('#objPreview').textContent;
    const opening=t.state();
    const nearest=Math.min(...opening.trees.map(tree=>Math.hypot(tree.x-opening.P.x,tree.y-opening.P.y)));
    t.teleportPlayer(...opening.curStep.pos);
    t.step(dt,60);
    const following=document.querySelector('#objPreview').textContent;
    const milestone=t.events().some(event=>event.type==='step_completed'&&event.id==='cabin1');
    const graphics=t.state().effects.cameraOffset;

    t.seed(37);
    t.reset({save:{ver:2,carry:1,steps:[],partialPay:{},upgrades:{}}});
    const warehouse=t.state().warehouse;
    t.teleportPlayer(warehouse.x,warehouse.y);
    t.step(dt,30);
    const delivered=t.events().find(event=>event.type==='first_delivery').time;
    t.teleportPlayer(-175,-177);
    for(let second=0;second<82&&!t.state().golden;second++)t.step(dt,30);
    const gold=t.state().golden;
    const spawn=t.events().find(event=>event.type==='golden_tree_spawned');
    const player=t.state().P;
    const distance=Math.hypot(gold.x-player.x,gold.y-player.y);
    t.teleportPlayer(gold.x,gold.y);
    for(let frame=0;frame<240&&!events.some(event=>event.type==='golden_tree_felled');frame++)t.step(dt);
    const reward=events.find(event=>event.type==='golden_tree_felled');
    const after=t.state();
    const toast=document.querySelector('#toast').textContent;
    return {initial,following,milestone,nearest,graphics,elapsed:spawn.time-delivered,distance,
      reward,particles:after.parts.length,toast,logs:after.drops.length};
  })()`);
  assert.equal(results.initial,'建好會有工人');
  assert.equal(results.following,'建好可以強化能力');
  assert.ok(results.milestone&&results.nearest<=40,JSON.stringify(results));
  assert.ok(results.elapsed>=60&&results.elapsed<=80&&results.distance<=160,JSON.stringify(results));
  assert.equal(results.reward?.amount,12);
  assert.ok(results.particles>0&&results.logs>=12&&results.toast.includes('金色樹'),JSON.stringify(results));
  console.log('E6 preview advances after cabin and E7 golden tree reward verified: '+JSON.stringify(results));
  if(process.env.CHOP_FOREST_METRICS)await writeFile(process.env.CHOP_FOREST_METRICS,JSON.stringify(results,null,2)+'\n');
}

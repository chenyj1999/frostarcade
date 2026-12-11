import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withChrome } from './chrome.mjs';
import { checkForest } from './forest.mjs';
import { checkThreat } from './threat.mjs';

const screenshots=process.env.CHOP_SCREENSHOTS;
if(screenshots) await mkdir(screenshots,{recursive:true});
async function capture(page,name){
  if(!screenshots)return;
  const {data}=await page.call('Page.captureScreenshot',{format:'png'});
  await writeFile(join(screenshots,name+'.png'),Buffer.from(data,'base64'));
}
async function press(page, key, code, windowsVirtualKeyCode) {
  const args = { key, code, windowsVirtualKeyCode };
  await page.call('Input.dispatchKeyEvent', { type:'keyDown', ...args, ...(key==='Enter'?{text:'\r'}:{}) });
  await page.call('Input.dispatchKeyEvent', { type:'keyUp', ...args });
}

await withChrome(async open => {
  for (const [width, height, mobile] of [[1280,800,false],[390,844,true],[844,390,true]]) {
    const page = await open(width, height, mobile);
    try {
      const state = await page.evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve({
        gameLoaded: document.querySelector('#objT').textContent.includes('木屋'),
        testExposed: '__chopTest' in window,
        canvasWidth: document.querySelector('canvas').getBoundingClientRect().width,
        viewportWidth: innerWidth,
        overflow: document.documentElement.scrollWidth > innerWidth,
        separated: (() => {
          const [left, center, right] = [...document.querySelector('#top').children].map(el => el.getBoundingClientRect());
          return left.left >= 0 && left.right <= center.left && center.right <= right.left && right.right <= innerWidth;
        })()
      })))`);
      assert.ok(state.gameLoaded, JSON.stringify(state));
      assert.equal(state.testExposed, false);
      assert.equal(state.canvasWidth, state.viewportWidth);
      assert.equal(state.overflow, false);
      assert.ok(state.separated, JSON.stringify(state));
      assert.deepEqual(page.errors, []);
      await capture(page,`${width}x${height}-hud`);
      console.log(`E1 browser smoke ${width}×${height} passed`);
    } finally {
      await page.close();
    }
  }
  const page = await open(390, 844, true, { path: '/games/chop/index.html?test=1' });
  try {
    const observations = await page.evaluate(`(() => {
      const test = window.__chopTest;
      test.seed(7); test.reset();
      const before = test.state();
      const expected = JSON.stringify(before.trees);
      before.P.x = -999;
      const isolated = test.state().P.x !== before.P.x;
      test.setInput({x: 1, y: 0});
      test.step(1/30, 30);
      const moved = test.state();
      test.seed(7); test.reset();
      return {isolated, moved: moved.P.x > 0, time: moved.time,
        deterministic: JSON.stringify(test.state().trees) === expected,
        hasSaved: localStorage.getItem('shuanglin_save_v1') !== null};
    })()`);
    assert.ok(observations.isolated && observations.moved && observations.deterministic);
    assert.ok(Math.abs(observations.time - 1) < 1e-10);
    assert.equal(observations.hasSaved, false);
    assert.deepEqual(page.errors, []);
    const view=await page.evaluate('window.__chopTest.state().view');
    assert.ok(view.playerHeight >= 50 && view.logWidth >= 14 && view.worldWidth <= 300, JSON.stringify(view));
    console.log('E2 phone scale: ' + JSON.stringify(view));
    await page.evaluate("document.querySelector('#gear').focus()");
    await press(page, ' ', 'Space', 32);
    const menu=await page.evaluate(`({
      focused: document.activeElement.id,
      open: document.querySelector('#gear').getAttribute('aria-expanded'),
      targets: [...document.querySelectorAll('#gear,#menu button,#menu a')].map(button => {
        const { width, height }=button.getBoundingClientRect();
        return [width,height];
      })
    })`);
    assert.equal(menu.open,'true');
    assert.equal(menu.focused,'bSnd');
    assert.ok(menu.targets.every(([width,height])=>width>=48&&height>=48),JSON.stringify(menu));
    const before=await page.evaluate("document.activeElement.textContent");
    await press(page,'Enter','Enter',13);
    assert.notEqual(await page.evaluate("document.activeElement.textContent"),before);
    await capture(page,'390x844-menu');
    await press(page,'Escape','Escape',27);
    assert.equal(await page.evaluate("document.activeElement.id + ':' + document.querySelector('#gear').getAttribute('aria-expanded')"),'gear:false');
    console.log('E3 native Space and Enter activation, Escape focus return and 48px targets passed');

    const crossing = await page.evaluate(`(() => {
      const test = window.__chopTest;
      test.seed(7); test.reset();
      test.teleportPlayer(-170, 41);
      test.setInput({x: 1, y: 0});
      test.step(1/30, 75);
      const hits = test.events().filter(event => event.type === 'hit' && event.player && event.moving);
      return {distance: test.state().P.x + 170, hits: hits.length,
        targets: new Set(hits.map(hit => hit.x + ',' + hit.y)).size};
    })()`);
    assert.ok(crossing.distance > 280 && crossing.targets >= 2, JSON.stringify(crossing));
    console.log('E14 moving through the forest hits multiple trees: ' + JSON.stringify(crossing));
    const normal=await page.evaluate(`(() => {
      const test=window.__chopTest;
      test.reset();test.step(1/30);
      const first=test.state();
      for(let frame=0;frame<45&&test.state().effects.hitStop===0;frame++)test.step(1/30);
      return { effects:[first.P.axe>0,first.parts.length>0,
        first.trees.some(tree=>tree.shake>0),first.trees.some(tree=>tree.hp<tree.max)],
        fell:test.state().effects };
    })()`);
    assert.equal(normal.effects.filter(Boolean).length,4);
    assert.ok(normal.fell.hitStop>0&&normal.fell.shake>0,JSON.stringify(normal.fell));
    await page.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const reduced=await page.evaluate(`(() => {
      const test=window.__chopTest;test.reset();test.step(1/30,39);
      return test.state().effects;
    })()`);
    assert.deepEqual([reduced.reducedMotion,reduced.hitStop,reduced.shake,
      reduced.cameraOffset,reduced.fogReveal,reduced.snowTime],[true,0,0,0,0,0]);
    const reducedUnlock=await page.evaluate(`(() => {
      const t=window.__chopTest;
      t.reset({save:{ver:2,stock:45,steps:['cabin1','workbench'],partialPay:{},upgrades:{}}});
      t.teleportPlayer(...t.state().curStep.pos);
      for(let i=0;i<90&&!t.state().S.steps.includes('east_forest');i++)t.step(1/30);
      t.step(1/30,3);
      const s=t.state();
      return [s.S.steps.includes('east_forest'),s.effects.cameraOffset,s.effects.fogReveal,s.parts.length,!!s.milestone];
    })()`);
    assert.deepEqual(reducedUnlock,[true,0,0,0,true]);
    console.log('E11 impact feedback and reduced motion passed');
    await page.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await checkForest(page);
    await checkThreat(page);
    assert.deepEqual(page.errors,[]);
  } finally {
    await page.close();
  }
  const landscape=await open(844,390,true,{path:'/games/chop/index.html?test=1'});
  try {
    const panels=await landscape.evaluate(`(() => {
      const t=window.__chopTest;
      t.reset({save:{stock:10,stepN:3}});
      const w=t.state().workbench;
      t.teleportPlayer(w.x,w.y-43);
      t.step(1/30);
      document.querySelector('#bHelp').click();
      const up=document.querySelector('#upg');
      const help=document.querySelector('#toast').getBoundingClientRect();
      const bounds=up.getBoundingClientRect();
      return {visible:up.classList.contains('on'), left:bounds.left, right:bounds.right, helpRight:help.right,
        scroll:getComputedStyle(up).overflowY, width:innerWidth};
    })()`);
    assert.ok(panels.visible&&panels.left>panels.helpRight&&panels.right<=panels.width&&panels.scroll==='auto',JSON.stringify(panels));
    assert.deepEqual(landscape.errors,[]);
    await capture(landscape,'844x390-upgrades-help');
  } finally {
    await landscape.close();
  }
}, { strict: process.argv.includes('--strict') });

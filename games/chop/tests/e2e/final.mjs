import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { withChrome } from './chrome.mjs';

const observations={};
await withChrome(async open=>{
  const performance=await open(1280,800,false,{init:`(() => {
    const frames=[];
    window.chopFrameSample=new Promise(resolve=>{
      let first,last;
      const frame=at=>{
        first??=at;
        if(last!==undefined)frames.push(at-last);
        last=at;
        if(at-first<10000)requestAnimationFrame(frame);
        else resolve(frames);
      };
      requestAnimationFrame(frame);
    });
  })()`});
  try{
    const frames=await performance.evaluate('window.chopFrameSample');
    frames.sort((a,b)=>a-b);
    const p95=frames[Math.floor(frames.length*.95)];
    observations.performance={frames:frames.length,p95};
    assert.ok(frames.length>=450&&p95<=20,JSON.stringify(observations.performance));
    assert.deepEqual(performance.errors,[]);
    console.log('E10 desktop first 10 seconds: '+JSON.stringify(observations.performance));
  }finally{await performance.close();}

  observations.migrations=[];
  for(const fixture of ['opening','middle','endless']){
    const contents=await readFile(new URL(`../fixtures/save-v1-${fixture}.json`,import.meta.url),'utf8');
    const legacy=JSON.parse(contents);
    const page=await open(390,844,true,{
      path:'/games/chop/index.html?test=1',
      init:`if (!localStorage.getItem('shuanglin_save_v1')) localStorage.setItem('shuanglin_save_v1',${JSON.stringify(contents)})`
    });
    try{
      const state=await page.evaluate("JSON.parse(localStorage.getItem('shuanglin_save_v2'))");
      assert.ok(state.stock>=legacy.stock);
      assert.deepEqual(state.upgrades,legacy.up);
      await page.evaluate('window.__chopTest.step(1/30,6)');
      await page.navigateAfter(()=>page.call('Page.reload'));
      const current=await page.evaluate(`({
        state:window.__chopTest.state().S,
        old:localStorage.getItem('shuanglin_save_v1'),
        persisted:JSON.parse(localStorage.getItem('shuanglin_save_v2'))
      })`);
      assert.deepEqual(current.persisted,state);
      assert.deepEqual(current.state.steps,state.steps);
      assert.equal(current.state.stock,state.stock);
      assert.equal(current.old,contents);
      assert.equal(current.persisted.ver,2);
      assert.deepEqual(page.errors,[]);
      observations.migrations.push({fixture,before:legacy.stock,after:current.state.stock,steps:current.state.steps.length});
    }finally{await page.close();}
  }
  console.log('E12 Chrome v1 migration and reload: '+JSON.stringify(observations.migrations));

  const lobby=await open(1280,800,false,{path:'/index.html'});
  try {
    const ready=`new Promise(resolve=>{
      function check(){
        const card=document.querySelector('[data-game="chop"] .card');
        if(card)resolve({focused:document.activeElement===card,href:card.getAttribute('href')});
        else requestAnimationFrame(check);
      }
      check();
    })`;
    const initial=await lobby.evaluate(ready);
    assert.equal(initial.focused,false);
    await lobby.navigateAfter(()=>lobby.evaluate("document.querySelector('[data-game=chop] .card').click()"));
    assert.equal(await lobby.evaluate('location.pathname'),'/games/chop/index.html');
    await lobby.evaluate("document.querySelector('#gear').click()");
    await lobby.navigateAfter(()=>lobby.evaluate("document.querySelector('#menu .lobby-link').click()"));
    const returned=await lobby.evaluate(ready);
    assert.equal(await lobby.evaluate('location.pathname'),'/index.html');
    assert.equal(returned.focused,true);
    assert.equal(returned.href,initial.href);
    assert.equal(await lobby.evaluate("sessionStorage.getItem('shuanglin_lobby_focus')"),null);
    assert.deepEqual(lobby.errors,[]);
    observations.lobby=returned;
    console.log('E13 lobby round trip restores focus to the Chop card');
  }finally{await lobby.close();}
}, {strict:process.argv.includes('--strict')});
if(process.env.CHOP_FINAL_METRICS&&observations.performance){
  await writeFile(process.env.CHOP_FINAL_METRICS,JSON.stringify(observations,null,2)+'\n');
}

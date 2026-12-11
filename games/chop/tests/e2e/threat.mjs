import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

export async function checkThreat(page) {
  const result=await page.evaluate(`(() => {
    const t=window.__chopTest, dt=1/30;
    const state=()=>t.state();
    const advance=(seconds)=>t.step(dt,Math.round(seconds/dt));
    const find=type=>t.events().find(event=>event.type===type);
    const base={ver:2,stock:105,steps:['cabin1','workbench'],partialPay:{},upgrades:{}};
    t.seed(29);t.reset({save:base});
    t.teleportPlayer(...state().curStep.pos);advance(3);
    const east=t.events().find(event=>event.type==='step_completed'&&event.id==='east_forest');
    t.teleportPlayer(...state().curStep.pos);advance(3);
    const turret=state().D.turret;
    t.teleportPlayer(168,-158);
    for(let i=0;i<42&&!find('turret_shot');i++)advance(1);
    const first=find('bear_wave');
    const notice=find('bear_warning');
    const shot=find('turret_shot');
    const bearHp=state().bears[0]?.hp;
    t.setPrefs({enemies:false});advance(.1);
    const off=state().bears.length;

    t.seed(31);t.reset({save:{...base,stock:100,carry:10,steps:[...base.steps,'east_forest','turret1']}});
    t.forceSpawn('bear');
    const enemy=state().bears[0];
    t.teleportPlayer(enemy.x-16,enemy.y);
    t.setInput({x:0,y:1});advance(.1);
    const spill=find('bear_attack');
    const afterSpill=state();
    t.setPrefs({enemies:false});t.setInput({x:0,y:0});advance(2);
    const recovered=state().P.carry;

    t.seed(41);t.reset({save:{...base,stock:100,steps:[...base.steps,'east_forest','turret1']}});
    let last=100,min=100,violations=0,maximum={bears:0,trees:0,drops:0,particles:0,texts:0,shots:0};
    function finite(obj,seen=new WeakSet()){
      if(typeof obj==='number')return Number.isFinite(obj);
      if(!obj||typeof obj!=='object'||seen.has(obj))return true;
      seen.add(obj);
      return Object.values(obj).every(value=>finite(value,seen));
    }
    let pass=true;
    for(let i=0;i<710&&state().time<600;i++){
      advance(1);
      const s=state();
      if(!finite(s))pass=false;
      if(s.S.stock<last)violations++;
      last=s.S.stock;min=Math.min(min,last);
      for(const [key,n] of Object.entries({bears:s.bears.length,trees:s.trees.length,drops:s.drops.length,
        particles:s.parts.length,texts:s.texts.length,shots:s.projectiles.length}))maximum[key]=Math.max(maximum[key],n);
    }
    const elapsed=state().time, waves=t.events().filter(event=>event.type==='bear_wave').length;
    const next=state().curStep.key;
    t.teleportPlayer(...state().curStep.pos);advance(5);
    return {east:east?.time,first:first?.time,notice:notice?.time,turret,shot:shot?.time,bearHp,off,
      spill,afterSpill:afterSpill.P.carry,protectedLogs:afterSpill.drops.filter(drop=>drop.spilled).length,recovered,
      elapsed,waves,min,violations,pass,maximum,progressed:next!==state().curStep.key};
  })()`);
  assert.ok(result.first-result.east>=20&&result.first-result.notice>=2.9,JSON.stringify(result));
  assert.ok(result.turret&&result.shot>result.first&&result.bearHp<6&&result.off===0,JSON.stringify(result));
  assert.equal(result.spill?.spilled,3,JSON.stringify(result));
  assert.deepEqual([result.afterSpill,result.protectedLogs,result.recovered],[7,3,10]);
  assert.ok(result.pass&&result.elapsed>=600&&result.waves>=6&&result.violations===0&&result.min>=100&&result.progressed,JSON.stringify(result));
  const {bears,trees,drops,particles,texts,shots}=result.maximum;
  assert.ok(bears<=3&&trees<=140&&drops<=140&&particles<=300&&texts<=41&&shots<=1,JSON.stringify(result));
  console.log('E8/E9 threat and soak: '+JSON.stringify(result));
  if(process.env.CHOP_THREAT_METRICS)await writeFile(process.env.CHOP_THREAT_METRICS,JSON.stringify(result,null,2)+'\n');
}

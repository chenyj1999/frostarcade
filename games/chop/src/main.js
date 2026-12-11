import { CELL, POS, PLAYER_START, STEP_COST, ENDLESS_REGIONS, MAX_TENTS, PLAYER, WORKER,
  UPGRADE, BUILD, FOREST, LOG, VIEW, INPUT, TIMING, PARTICLES, GUIDE, FX, GOLDEN, MILESTONE, THREAT, LOGGING_TOOLS, BEAR_GAIT, SAW_SPIN_SPEED,
  LOBBY_FOCUS_KEY } from './logic/config.js';
import { attackFacing, damageTarget, nearestInReach, swingSpeed, tickSwing } from './logic/chop.js';
import { arcHeight, easeOut, nextPitch, remainingTime, shakeAmplitude, stopDuration } from './logic/fx.js';
import { createAudio } from './audio.js';
import { vibrate } from './haptics.js';
import { createRng } from './logic/rng.js';
import { STEPS, endlessCost, endlessId, endlessKind, previewSteps } from './logic/ladder.js';
import { bagCapacity, movementSpeed, purchaseLoggingTool, swingInterval, treeStats, upgradeCost, woodValue, workerEfficiency, yieldOnFell } from './logic/economy.js';
import { pickGuideTarget } from './logic/guide.js';
import { criticalRoll, firstGoldenTime, goldenAppearance, goldPosition, openingGrove, regionGrove } from './logic/spawn.js';
import { emit } from './events.js';
import { trimDrops } from './logic/drops.js';
import { nearestTarget, newBear, newThreat, nextStun, scheduleWave, spillCount, stepBear, timedOut, turretShot } from './logic/threat.js';
import { freshSave, migrateLegacy, normalizePrefs, persistPrefs, persistSave, readSave, validateSave } from './logic/save.js';

let storage;
try { storage = window.localStorage; } catch { /* Optional browser storage. */ }

const params = new URLSearchParams(location.search);
const testMode = params.get('test') === '1';
let rng = createRng(crypto.getRandomValues(new Uint32Array(1))[0]).float;
let testInput = { x: 0, y: 0 };
const testEvents = [];
function record(type, detail = {}) {
  if (testMode) testEvents.push({ type, time, ...detail });
  emit(type, detail);
}

/* ========= 基本工具 ========= */
const $=id=>document.getElementById(id);
const cv=$('c'),ctx=cv.getContext('2d');
const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
const touchQuery=matchMedia('(pointer: coarse)');
const rand=(a,b)=>a+rng()*(b-a);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const key=(cx,cy)=>cx+','+cy;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const fmt=n=>n>=1e8?(n/1e8).toFixed(1)+'億':n>=1e4?(n/1e4).toFixed(1)+'萬':String(n);
let W=0,H=0,DPR=1,SC=1,time=0;
const motionTime = () => motionQuery.matches ? 0 : time;

function resize(){
  DPR=Math.min(window.devicePixelRatio||1,VIEW.dpr);
  W=window.innerWidth;H=window.innerHeight;
  cv.width=Math.floor(W*DPR);cv.height=Math.floor(H*DPR);
  SC=clamp(Math.min(W/CELL,H/VIEW.referenceHeight),VIEW.scaleMin,VIEW.scaleMax);
  if (W <= VIEW.phoneBreakpoint && W < H) {
    SC=Math.max(SC, VIEW.phonePlayerMinCss/VIEW.playerHeight, W/VIEW.phoneMaxWorld);
  }
}
window.addEventListener('resize',resize);resize();

/* ========= 內容資料（之後擴充主要改這裡） ========= */
const RESERVED=[POS.WH,POS.UP,POS.SAW,POS.CAMP,...POS.H,POS.CIRC_CAMP,POS.CIRC_TENT,...POS.TENTS,POS.TURRET]
  .map(([x,y])=>({x,y}));
const ICON={house:'🏠',expand:'🌲',upgrade:'⬆️',saw:'🪚',campfire:'🔥',camp:'🔥',tent:'⛺',turret:'🛡️'};
const GUIDE_COLOR={build:'#ffe278',warehouse:'#78ddff',tree:'#fff',golden:'#ffc044',bear:'#ff635c'};
const UPGRADES={
  bag:{name:'背包容量'},swing:{name:'砍伐速度'},move:{name:'移動速度'},wk:{name:'工人效率'}
};
// 林地擴張順序（從已解鎖區域外圍由近到遠）
const ORDER=(()=>{
  const un=new Set(['0,0','1,0','0,-1']),out=[];
  for(let i=0;i<ENDLESS_REGIONS;i++){
    let best=null,bs=1e9;
    for(const k of un){
      const [cx,cy]=k.split(',').map(Number);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=cx+dx,ny=cy+dy;
        if(un.has(key(nx,ny)))continue;
        const ring=Math.max(Math.abs(nx),Math.abs(ny));
        const ang=(Math.atan2(ny,nx)+Math.PI*2+0.3)%(Math.PI*2);
        const sc=ring*10+ang;
        if(sc<bs){bs=sc;best=[nx,ny];}
      }
    }
    un.add(key(best[0],best[1]));out.push(best);
  }
  return out;
})();

/* ========= 遊戲狀態 ========= */
let S,D,P,cam={x:0,y:100};
let trees=[],drops=[],flies=[],parts=[],texts=[],workers=[];
const footprints=[];
let footX=0,footY=0,footSide=1;
let curStep=null,buildT=0,saveT=0,hudPulse=0;
let stopLeft=0,shakeLeft=0,shakeStrength=0,footTimer=0,bagPulse=0,wasFull=false,rejectTimer=0,rejectedButton=null;
let pickPitch=null,milestone=null,fog=null,goldenTree=null,nextPreview=null;
let projectiles=[],turretAngle=0;
let sawBladeAngle=0,sawOutputTimer=0;
const charPoses=new WeakMap();

function newDerived(){return {cells:new Set(['0,0']),houses:[],workers:0,upBuilt:false,turret:false,saw:false,campfire:false,campLv:0,tents:0,endlessN:0,expandEndless:0};}

let lastPickup = 0, deliveryAmount = 0, firstDeliveryShown = false;
function paidFor(step = curStep) { return step ? S.partialPay[step.key] ?? 0 : 0; }

function save(){
  if (testMode) return;
  const pending = flies.reduce((total, flight) => total + flight.v, 0);
  const spilledLogs=drops.filter(drop=>drop.spilled).map(({x,y,to})=>to?{x:to.x,y:to.y}:{x,y});
  persistSave(storage, { ...S, simTime: time, carry: P.carry, spilledLogs,
    stock: Math.min(Number.MAX_VALUE, S.stock + pending) });
}

/* ========= 數值公式 ========= */
const bagCap = () => bagCapacity(S.upgrades.bag);
const swingInt = () => swingInterval(S.upgrades.swing);
const moveSpd = () => movementSpeed(S.upgrades.move);
const wkEff = () => workerEfficiency(S.upgrades.wk);
const woodVal = () => woodValue(D.saw, D.campLv);
const upCost = key => upgradeCost(S.upgrades[key]);
const upMax = () => D.campfire ? Infinity : UPGRADE.levelCap;

/* ========= 擴建步驟 ========= */
function expandPos(c){
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const ux=c[0]-dx,uy=c[1]-dy;
    if(D.cells.has(key(ux,uy)))return [ux*CELL+dx*(CELL/2-BUILD.edgeOffset),uy*CELL+dy*(CELL/2-BUILD.edgeOffset)];
  }
  return [0,0];
}
function makeStep(fixed) {
  if (fixed) return fixed.cell ? { ...fixed, pos: expandPos(fixed.cell) } : fixed;
  const e = D.endlessN;
  const kind = endlessKind(e,D.expandEndless,D.tents);
  const step = { key: endlessId(e), id: kind, cost: endlessCost(e), endless: true, silhouette: kind };
  if (kind === 'expand') {
    step.cell = ORDER[D.expandEndless];
    step.pos = expandPos(step.cell);
    step.name = '林地擴張';
    step.previewText = '解鎖更多樹木';
  } else if (kind === 'camp') {
    step.name = '營火升級 Lv.' + (D.campLv + 1);
    step.pos = POS.CIRC_CAMP;
    step.previewText = '提升木材入庫價值';
  } else {
    step.name = '營地帳篷';
    step.pos = POS.CIRC_TENT;
    step.previewText = '再增加一位工人';
  }
  return step;
}
function applyStep(s,silent){
  switch(s.id){
    case 'house':D.houses.push(s.pos);addWorker(s.pos);break;
    case 'expand':
      unlockCell(s.cell,silent);
      if(s.key==='east_forest'&&!S.threatState)S.threatState=newThreat(time);
      if(s.endless)D.expandEndless++;
      break;
    case 'upgrade':D.upBuilt=true;break;
    case 'turret':D.turret=true;break;
    case 'saw':D.saw=true;break;
    case 'campfire':D.campfire=true;break;
    case 'camp':D.campLv++;break;
    case 'tent':D.tents++;addWorker(POS.TENTS[D.tents-1]||POS.WH);break;
  }
  if(s.endless)D.endlessN++;
}
function activateStep(){
  const previews=previewSteps(S.steps);
  curStep=makeStep(previews.current);
  nextPreview=previews.next ? makeStep(previews.next) : null;
  const p=curStep.pos;
  trees=trees.filter(t=>Math.hypot(t.x-p[0],t.y-p[1])>BUILD.targetClearance);
}
const completionText={
  cabin1:'木屋完成！工人加入',workbench:'升級台完成！可以強化能力',
  east_forest:'東側林地解鎖！更多樹木',turret1:'砲台完成！',
  campfire:'營火點亮！無盡模式開啟'
};
const milestoneColors=['#ffe27a','#78ddff','#84e5ae','#ff9e77'];
function markMilestone(message,x,y) {
  milestone={message,x,y,start:time};
  for(let i=0;i<MILESTONE.particles;i++) burst(x,y,1,milestoneColors[i%milestoneColors.length]);
}
function completeStep(){
  const st=curStep;
  applyStep(st,false);
  S.steps.push(st.key);
  delete S.partialPay[st.key];
  markMilestone(completionText[st.key] ?? st.name+'完成！',st.pos[0],st.pos[1]);
  if(st.cell&&!motionQuery.matches)fog={cell:st.cell,start:time};
  audio.play('build');feedback('build');
  record('step_completed',{id:st.key});
  activateStep();save();
}
function replay(){
  for (const step of STEPS) {
    if (S.steps.includes(step.key)) applyStep(makeStep(step), true);
  }
  while (S.steps.includes(endlessId(D.endlessN))) applyStep(makeStep(), true);
}

/* ========= 世界：區域與樹木 ========= */
function unlockCell(c,silent){
  D.cells.add(key(c[0],c[1]));
  spawnTrees(c[0],c[1]);
  if(!silent){
    const x=c[0]*CELL,y=c[1]*CELL;
    for(let i=0;i<PARTICLES.unlock;i++)particle({x:x+rand(-200,200),y:y+rand(-200,200),vx:rand(-20,20),vy:rand(-60,-10),t:0,life:rand(.6,1.2),c:'#ffffff',s:rand(2,4)});
  }
}
const inCell=(x,y)=>D.cells.has(key(Math.floor((x+CELL/2)/CELL),Math.floor((y+CELL/2)/CELL)));
function inUnlocked(x,y,r){return inCell(x-r,y-r)&&inCell(x+r,y-r)&&inCell(x-r,y+r)&&inCell(x+r,y+r);}

function makeTree(x, y, type, size, wood) {
  const stats = treeStats(type);
  return { x, y, type, r: stats.r, hp: stats.hp, max: stats.hp, yield: wood ?? stats.yield,
    resp: stats.resp, alive: true, fall: 0, rt: 0, shake: 0, claim: null, sz: size };
}

function spawnTrees(cx,cy){
  if (cx === 0 && cy === 0) {
    for (const tree of openingGrove()) trees.push(makeTree(tree.x, tree.y, tree.type, 1, tree.wood));
    return;
  }
  const available = FOREST.totalCap - 1 - trees.length;
  if (available < FOREST.regionCap) {
    const far = trees.filter(tree=>!tree.golden&&!tree.claim &&
      Math.hypot(tree.x-cx*CELL,tree.y-cy*CELL)>CELL && Math.hypot(tree.x,tree.y)>CELL/2)
      .sort((a,b)=>dist(P,b)-dist(P,a)).slice(0,FOREST.regionCap-available);
    const removed=new Set(far);
    trees=trees.filter(tree=>!removed.has(tree));
  }
  for(const tree of regionGrove(cx,cy,trees,RESERVED,rng)){
    trees.push(makeTree(tree.x,tree.y,tree.type,rand(FOREST.minScale,FOREST.maxScale)));
  }
}

function markGoldenSchedule() {
  S.goldenState={delivered:time,next:firstGoldenTime(time,rng),active:null};
}
function addGolden(state) {
  goldenTree=makeTree(state.x,state.y,'mid',1,GOLDEN.wood);
  Object.assign(goldenTree,{golden:true,r:GOLDEN.radius,max:GOLDEN.hp,hp:state.hp,expires:state.expires});
  trees.push(goldenTree);
}
function updateGolden() {
  const state=S.goldenState;
  if(!state)return;
  if(goldenTree&&(!goldenTree.alive||time>=goldenTree.expires)){
    state.active=null;
    for(const worker of workers)if(worker.tree===goldenTree)worker.tree=null;
    trees=trees.filter(tree=>tree!==goldenTree);
    goldenTree=null;
  }
  const active=goldenAppearance(state,time,()=>goldPosition(P,point=>
    inUnlocked(point.x,point.y,GOLDEN.radius)&&trees.length<FOREST.totalCap&&
    !trees.some(tree=>dist(tree,point)<FOREST.treeGap)&&!RESERVED.some(site=>dist(site,point)<FOREST.reservedGap),rng),rng);
  if(active){
    addGolden(active);record('golden_tree_spawned',{x:active.x,y:active.y});
    toast('金色樹出現了！');
  }
}

/* ========= 實體 ========= */
function addWorker(pos){
  D.workers++;
  workers.push({x:pos[0],y:pos[1]+WORKER.homeOffset,carry:0,res:0,cap:WORKER.cap,st:'seek',tree:null,sw:0,axe:0,unT:0,wait:0,col:'#e0883c',face:1,stuck:0,lx:0,ly:0,home:pos});
}
const bagOf=e=>e===P?bagCap():e.cap;

const obstacles=()=>{
  const o=[{x:POS.WH[0],y:POS.WH[1]-6,r:30}];
  for(const h of D.houses)o.push({x:h[0],y:h[1]-8,r:20});
  if(D.saw)o.push({x:POS.SAW[0],y:POS.SAW[1]-6,r:22});
  if(D.upBuilt)o.push({x:POS.UP[0],y:POS.UP[1]-6,r:18});
  if(D.campfire)o.push({x:POS.CAMP[0],y:POS.CAMP[1]-4,r:18});
  for(let i=0;i<D.tents;i++){const t=POS.TENTS[i];if(t)o.push({x:t[0],y:t[1]-6,r:14});}
  return o;
};
let OBS=[];

function canStand(x,y,r,ox,oy){
  if(!inUnlocked(x,y,r))return false;
  for(const t of trees){
    if(!t.alive)continue;
    const m=t.r*FOREST.treeCollisionScale+r;
    if(Math.abs(t.x-x)>m||Math.abs(t.y-y)>m)continue;
    const dn=Math.hypot(t.x-x,t.y-y);
    if(dn<m&&dn<Math.hypot(t.x-ox,t.y-oy))return false;
  }
  for(const b of OBS){
    const m=b.r+r;
    if(Math.abs(b.x-x)>m||Math.abs(b.y-y)>m)continue;
    const dn=Math.hypot(b.x-x,b.y-y);
    if(dn<m&&dn<Math.hypot(b.x-ox,b.y-oy))return false;
  }
  return true;
}
function moveEntity(e,dx,dy,r){
  const nx=e.x+dx;if(canStand(nx,e.y,r,e.x,e.y))e.x=nx;
  const ny=e.y+dy;if(canStand(e.x,ny,r,e.x,e.y))e.y=ny;
}

/* ========= 輸入 ========= */
const keys={};
const js={on:false,id:null,bx:0,by:0,x:0,y:0};
window.addEventListener('keydown',e=>{
  initAudio(e);
  if(e.key==='Escape'&&el.menu.classList.contains('on')){e.preventDefault();closeMenu();return;}
  const control=e.target instanceof Element&&e.target.closest('button,a,#menu,#upg');
  if(control){
    if(e.code==='Space'&&control.matches('#menu a')&&!e.repeat){e.preventDefault();control.click();}
    return;
  }
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)toggleMenu(true);return;}
  keys[e.code]=true;
  if(e.code.startsWith('Arrow'))e.preventDefault();
});
window.addEventListener('keyup',e=>{keys[e.code]=false;});
cv.addEventListener('pointerdown',e=>{
  initAudio(e);closeMenu();
  if(js.on)return;
  js.on=true;js.id=e.pointerId;js.bx=js.x=e.clientX;js.by=js.y=e.clientY;
  try{cv.setPointerCapture(e.pointerId);}catch(_){}
});
cv.addEventListener('pointermove',e=>{if(js.on&&e.pointerId===js.id){js.x=e.clientX;js.y=e.clientY;}});
const endPtr=e=>{if(js.on&&e.pointerId===js.id)js.on=false;};
cv.addEventListener('pointerup',e=>{initAudio(e);endPtr(e);});
cv.addEventListener('pointercancel',endPtr);
window.addEventListener('blur',()=>{js.on=false;for(const k in keys)keys[k]=false;});

/* ========= 音效 ========= */
const audio=createAudio({
  createContext:()=>{
    const Engine=window.AudioContext||window.webkitAudioContext;
    return Engine?new Engine():null;
  },
  prefs:()=>S.prefs
});
const initAudio=event=>{if(event.isTrusted)audio.unlock();};
const feedback=event=>vibrate(navigator,
  S.prefs.haptics&&!motionQuery.matches&&navigator.userActivation?.hasBeenActive!==false,event);
const prefLabels={sound:'音效',music:'音樂',haptics:'震動',enemies:'敵人事件'};
function refreshPreferences(){
  for(const button of document.querySelectorAll('[data-pref]')){
    const name=button.dataset.pref, enabled=S.prefs[name];
    button.textContent=prefLabels[name]+'：'+(enabled?'開':'關');
    button.setAttribute('aria-pressed',String(enabled));
  }
  audio.refresh();
}

function impact(special=false,strength=special?FX.strongShake:FX.shake,freeze=true){
  if(motionQuery.matches)return;
  if(freeze)stopLeft=stopDuration(special,false);
  shakeLeft=FX.shakeMs/1000;
  shakeStrength=strength;
}

/* ========= 特效 ========= */
function particle(p){
  if(motionQuery.matches)return;
  if(parts.length>=PARTICLES.cap)parts.shift();
  parts.push(p);
}
function burst(x,y,n,c,coin=false){for(let i=0;i<n;i++){const a=rng()*6.283,s=rand(30,120);particle({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-30,t:0,life:rand(.4,.9),c,s:rand(2,4),coin});}}
function addText(x,y,s,c,life){if(texts.length>=PARTICLES.maxTexts)texts.shift();texts.push({x,y,s,c,t:0,life:life||.9});}

/* ========= 砍伐與掉落 ========= */
function hitTree(t,who){
  record('hit', { player: who === P, moving: !!who.moving, x: t.x, y: t.y });
  const tool = LOGGING_TOOLS[S.tools?.logging ?? 0];
  const damage = who === P && !t.golden ? tool.damage : 1;
  const defeated = damageTarget(t,damage);
  if(t.golden&&S.goldenState?.active)S.goldenState.active.hp=t.hp;
  t.shake=TIMING.swingFx;who.axe=TIMING.swingFx;
  if(who===P){
    t.combo=nextPitch(t.combo,time,FX.hitCombo,FX.hitPitch);
    audio.play(who===P&&!t.golden?tool.sound:'chop',t.combo.steps);
  }
  for(let i=0;i<PARTICLES.hit;i++)particle({x:t.x+rand(-6,6),y:t.y-rand(6,22),vx:rand(-50,50),vy:rand(-60,-10),t:0,life:.45,c:rng()<.5?'#ffffff':'#c9a070',s:rand(1.5,3)});
  if(defeated)fellTree(t);
}
function fellTree(t){
  record('tree_felled');
  t.alive=false;t.fall=TIMING.fall;t.rt=t.resp;t.claim=null;
  const lucky=!t.golden&&criticalRoll(S.seenHints.delivery,rng);
  spawnLogs(t.x,t.y,yieldOnFell(t,lucky?GOLDEN.multiplier:1));
  if(t.golden||lucky){
    const label=t.golden?'金色樹！':'幸運！';
    burst(t.x,t.y-10,MILESTONE.particles,'#ffc43b',!!t.golden);
    addText(t.x,t.y-36,label,'#ffce54',MILESTONE.banner);
    audio.play('golden');feedback('critical');impact(!!t.golden,FX.strongShake);
    if(t.golden){
      toast(label+' +' + GOLDEN.wood + ' 根木材');
      record('golden_tree_felled',{x:t.x,y:t.y,amount:GOLDEN.wood});
    }
    return;
  }
  burst(t.x,t.y-10,PARTICLES.fell,'#e8f2fa');
  if(dist(t,P)<260){
    audio.play('fell');
    feedback('fell');
    impact();
  }
}
function spawnLogs(x,y,count,spilled=false){
  for(let i=0;i<count;i++){
    const angle=rng()*Math.PI*2,speed=rand(LOG.minScatter,LOG.maxScatter);
    drops.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,t:0,st:'g',to:null,h:0,sp:0,
      arc:rand(LOG.heightMin,LOG.heightMax),spilled});
  }
  trimDrops(drops,LOG.cap);
}
function carriers(){return [P,...workers];}

function bearEntry() {
  let entry={x:CELL*1.5-THREAT.radius-2,y:0};
  for(const region of D.cells){
    const [cx,cy]=region.split(',').map(Number);
    const x=(cx+.5)*CELL-THREAT.radius-2;
    if(x>entry.x&&!D.cells.has(key(cx+1,cy)))entry={x,y:cy*CELL};
  }
  return entry;
}
function spawnBears(count){
  const state=S.threatState;
  const edge=bearEntry();
  for(let i=0;i<count&&state.bears.length<THREAT.waveCounts.at(-1);i++){
    const y=edge.y+THREAT.entrySpacing*(i-(count-1)/2);
    state.bears.push(newBear(edge.x,y,time));
  }
  record('bear_wave',{size:state.bears.length});
}
function hitBear(bear,source){
  bear.hp=Math.max(0,bear.hp-(source==='turret'?THREAT.turretDamage:1));
  bear.flash=TIMING.swingFx;
  bear.alive=bear.hp>0;
  burst(bear.x,bear.y-10,PARTICLES.hit,'#ffcf72');
  if(bear.alive)return;
  spawnLogs(bear.x,bear.y,THREAT.wood);
  burst(bear.x,bear.y-10,MILESTONE.particles,'#ffc94e',true);
  addText(bear.x,bear.y-36,'北極熊退走！','#fff3ad',MILESTONE.banner);
  audio.play('golden');feedback('critical');impact(true);
  record('bear_defeated',{source,x:bear.x,y:bear.y});
}
function updateThreat(dt){
  const state=S.threatState;
  projectiles=projectiles.filter(shot=>time-shot.at<THREAT.trail);
  if(!state)return;
  if(!S.prefs.enemies){
    state.bears.length=0;state.warned=false;state.next=time+THREAT.firstDelay;
    return;
  }
  state.bears=state.bears.filter(bear=>bear.alive&&!timedOut(bear,time));
  const wave=scheduleWave(state,time,true,rng);
  if(wave?.warning){toast('⚠ 北極熊來了！');audio.play('warning');record('bear_warning');}
  if(wave?.size)spawnBears(wave.size);
  const targets=carriers();
  for(const bear of state.bears){
    const target=nearestTarget(bear,targets);
    bear.flash=remainingTime(bear.flash,dt);
    if(!stepBear(bear,target,time,dt,(x,y)=>inUnlocked(x,y,THREAT.radius)))continue;
    if(target===P){
      const room=THREAT.spillCap-drops.filter(drop=>drop.spilled).length;
      const count=Math.min(spillCount(P.carry),room);
      if(count>0){P.carry-=count;spawnLogs(P.x,P.y,count,true);}
      audio.play('bear');feedback('bear_attack');impact(false,FX.strongShake,false);
      record('bear_attack',{target:'player',spilled:count});
    }else{
      target.stunnedUntil=nextStun(time);
      record('bear_attack',{target:'worker',spilled:0});
    }
  }
  if(D.turret){
    const [x,y]=POS.TURRET;
    const target=turretShot(state,{x,y},state.bears,time);
    if(target){
      turretAngle=Math.atan2(target.y-y,target.x-x);
      if(!motionQuery.matches)projectiles.push({x,y:y-19,tx:target.x,ty:target.y-10,at:time});
      audio.play('pay');hitBear(target,'turret');
      record('turret_shot',{x:target.x,y:target.y});
    }
  }
}

function updDrops(dt){
  const cs=carriers();
  for(let i=drops.length-1;i>=0;i--){
    const d=drops[i];d.t+=dt;
    if(d.st==='g'){
      if(d.t<LOG.bounce){
        const x=d.x+d.vx*dt,y=d.y+d.vy*dt;
        if(!d.spilled||inCell(x,y)){d.x=x;d.y=y;}
        d.vx*=Math.pow(LOG.drag,dt);d.vy*=Math.pow(LOG.drag,dt);
        d.h=motionQuery.matches?0:arcHeight(d.t/LOG.bounce,d.arc);
      }
      else{
        d.h=0;
        for(const c of cs){
          if(d.spilled&&c!==P)continue;
          const rr=c===P?PLAYER.pickup:WORKER.pickup;
          if(Math.hypot(c.x-d.x,c.y-d.y)<rr&&c.carry+c.res<bagOf(c)){d.st='f';d.to=c;c.res++;d.sp=LOG.pickupSpeed;break;}
        }
        if(d.st==='g'&&!d.spilled&&d.t>LOG.life)drops.splice(i,1);
      }
    }else{
      const c=d.to,tx=c.x,ty=c.y-LOG.targetHeight;
      const dx=tx-d.x,dy=ty-d.y,dn=Math.hypot(dx,dy);
      d.sp+=LOG.pickupAcceleration*dt;
      if(dn<LOG.pickupEnd){c.res--;c.carry++;if(c===P){
        lastPickup=time;record('pickup',{carry:c.carry});
        pickPitch=nextPitch(pickPitch,time,FX.pickCombo,FX.pickPitch);
        audio.play('pick',pickPitch.steps);
      }drops.splice(i,1);}
      else{const m=Math.min(dn,d.sp*dt);d.x+=dx/dn*m;d.y+=dy/dn*m;d.h=0;}
    }
  }
}
function tryUnload(e,dt){
  e.unT-=dt;
  if(e.carry>0&&e.unT<=0){
    e.unT=clamp(LOG.unloadFactor/(e.carry+1),LOG.unloadMin,LOG.unloadMax);
    e.carry--;
    flies.push({sx:e.x,sy:e.y-16,tx:POS.WH[0],ty:POS.WH[1]-14,t:0,dur:LOG.unloadFlight,v:woodVal(),player:e===P,sawPowered:D.saw});
    if(e===P){
      record('unload');audio.play('give');
      if(e.carry===0)feedback('delivery');
    }
  }
}
function updFlies(dt){
  for(let i=flies.length-1;i>=0;i--){
    const f=flies[i];f.t+=dt;
    if(f.t>=f.dur){if (f.v) {
        record('delivery', { amount: f.v });
        S.stock += f.v;
        hudPulse = TIMING.pulse;
        if(f.sawPowered)sawOutputTimer=Math.max(sawOutputTimer,1.35);
        if (f.player) {
          if (!S.seenHints.delivery) {
            S.seenHints.delivery = true;
            markGoldenSchedule();
            record('first_delivery', { amount: f.v });
          }
          deliveryAmount += f.v;
        }
      }
      flies.splice(i,1);}
  }
  const away=Math.hypot(P.x-POS.WH[0],P.y-POS.WH[1])>=PLAYER.unload;
  if (deliveryAmount && (P.carry === 0 || away) && !flies.some(flight => flight.player)) {
    addText(POS.WH[0],POS.WH[1]-35,'+'+fmt(deliveryAmount),'#a9f9ff',1.4);
    if (!firstDeliveryShown) {
      firstDeliveryShown = true;
      const missing = Math.max(0, STEP_COST.cabin1 - (S.partialPay.cabin1 ?? 0) - Math.floor(S.stock));
      markMilestone('首袋入庫！+'+fmt(deliveryAmount),POS.WH[0],POS.WH[1]);
      toast(missing?'首袋入庫！再 '+missing+' 根就能蓋木屋':'首袋入庫！材料已經足夠蓋木屋');
      audio.play('build');
    }
    deliveryAmount=0;
  }
}

/* ========= 工人 AI ========= */
function nearestTree(from,claimOk){
  let best=null,bd=1e9;
  for(const t of trees){
    if(!t.alive)continue;
    if(claimOk&&t.claim&&t.claim.alive!==false&&t.claim!==claimOk&&workers.includes(t.claim))continue;
    const d=Math.hypot(t.x-from.x,t.y-from.y);
    if(d<bd){bd=d;best=t;}
  }
  return best;
}
function moveToward(w,tx,ty,spd,dt){
  const dx=tx-w.x,dy=ty-w.y,dn=Math.hypot(dx,dy);
  if(dn<1)return dn;
  const m=Math.min(dn,spd*dt);
  moveEntity(w,dx/dn*m,dy/dn*m,WORKER.radius);
  if(Math.abs(dx)>2)w.face=dx>0?1:-1;
  return dn;
}
function updWorker(w,dt){
  if(w.stunnedUntil>time)return;
  const f=wkEff(),spd=WORKER.speed*f;
  if(w.axe>0)w.axe-=dt;
  // 卡住偵測
  w.stuck+=dt;
  if(w.stuck>WORKER.stuckPeriod){
    if(Math.hypot(w.x-w.lx,w.y-w.ly)<WORKER.stuckDistance&&(w.st==='go'||w.st==='home')){
      if(w.tree){w.tree.claim=null;w.tree=null;}
      w.st=w.carry>0&&w.st==='home'?'home':'seek';
      moveEntity(w,rand(-WORKER.nudge,WORKER.nudge),rand(-WORKER.nudge,WORKER.nudge),WORKER.radius);
    }
    w.lx=w.x;w.ly=w.y;w.stuck=0;
  }
  switch(w.st){
    case 'seek':{
      const t=nearestTree(w,w);
      if(t){w.tree=t;t.claim=w;w.st='go';}
      else if(w.carry>0||w.res>0)w.st='home';
      else{w.wait-=dt;if(w.wait<=0){w.wait=rand(1.5,3);w.wx=POS.WH[0]+rand(-70,70);w.wy=POS.WH[1]-40+rand(-20,20);}
           if(w.wx!==undefined)moveToward(w,w.wx,w.wy,spd*.5,dt);}
      break;}
    case 'go':{
      const t=w.tree;
      if(!t||!t.alive){w.tree=null;w.st='seek';break;}
      moveToward(w,t.x,t.y+t.r*FOREST.treeCollisionScale,spd,dt);
      if(Math.hypot(t.x-w.x,t.y-w.y)<t.r*FOREST.treeCollisionScale+WORKER.radius+PLAYER.chopExtra){w.st='chop';w.sw=WORKER.firstSwing;}
      break;}
    case 'chop':{
      const t=w.tree;
      if(!t||!t.alive){w.tree=null;w.st='collect';w.wait=WORKER.collect;break;}
      w.sw-=dt;
      if(w.sw<=0){w.sw=WORKER.swing/f;hitTree(t,w);if(!t.alive){w.tree=null;w.st='collect';w.wait=WORKER.collect;}}
      break;}
    case 'collect':{
      w.wait-=dt;
      if(w.wait<=0){
        if(w.carry+w.res>=w.cap)w.st='home';else w.st='seek';
      }
      break;}
    case 'home':{
      const dn=moveToward(w,POS.WH[0]+(w.home[0]<0?-26:26),POS.WH[1]-30,spd,dt);
      if(Math.hypot(w.x-POS.WH[0],w.y-POS.WH[1])<WORKER.unload)tryUnload(w,dt);
      if(w.carry===0&&w.res===0&&Math.hypot(w.x-POS.WH[0],w.y-POS.WH[1])<WORKER.unload)w.st='seek';
      break;}
  }
}

/* ========= 主更新 ========= */
function update(dt){
  if(motionQuery.matches){stopLeft=0;shakeLeft=0;}
  shakeLeft=remainingTime(shakeLeft,dt);
  if(stopLeft>0){stopLeft=remainingTime(stopLeft,dt);return;}
  time+=dt;
  updateGolden();
  if(fog&&time-fog.start>=MILESTONE.reveal)fog=null;
  if(milestone&&time-milestone.start>=MILESTONE.banner)milestone=null;
  bagPulse=remainingTime(bagPulse,dt);
  if(rejectedButton){
    rejectTimer=remainingTime(rejectTimer,dt);
    if(rejectTimer===0){rejectedButton.classList.remove('rejected');rejectedButton=null;}
  }
  OBS=obstacles();
  // 輸入
  let ix=testInput.x,iy=testInput.y;
  if(keys.KeyA||keys.ArrowLeft)ix-=1;
  if(keys.KeyD||keys.ArrowRight)ix+=1;
  if(keys.KeyW||keys.ArrowUp)iy-=1;
  if(keys.KeyS||keys.ArrowDown)iy+=1;
  if(js.on){
    let dx=js.x-js.bx,dy=js.y-js.by;const d=Math.hypot(dx,dy),R=INPUT.touchRadius;
    if(d>R){js.bx=js.x-dx/d*R;js.by=js.y-dy/d*R;dx=js.x-js.bx;dy=js.y-js.by;}
    if(d>INPUT.touchDeadZone){ix+=dx/R;iy+=dy/R;}
  }
  let mag=Math.hypot(ix,iy);
  if(mag>1){ix/=mag;iy/=mag;mag=1;}
  P.moving=mag>INPUT.moveDeadZone;
  if(P.axe>0)P.axe-=dt;
  if(P.moving){
    const sp=swingSpeed(moveSpd(),P.axe);
    const oldX=P.x,oldY=P.y;
    moveEntity(P,ix*sp*dt,iy*sp*dt,PLAYER.radius);
    if(Math.abs(ix)>.1)P.face=ix>0?1:-1;
    if(P.x!==oldX||P.y!==oldY){
      footTimer-=dt;
      if(footTimer<=0){audio.play('step');footTimer=FX.footsteps;}
    }
  }
  if(D.saw&&!motionQuery.matches)sawBladeAngle+=dt*SAW_SPIN_SPEED;
  sawOutputTimer=remainingTime(sawOutputTimer,dt);
  if (Math.hypot(P.x-footX, P.y-footY) >= VIEW.footprintStep) {
    const angle=Math.atan2(P.y-footY,P.x-footX);
    if (footprints.length >= VIEW.footprintMax) footprints.shift();
    if (!motionQuery.matches) footprints.push({ x:P.x-Math.sin(angle)*footSide*4,
      y:P.y+Math.cos(angle)*footSide*4, angle, start:time });
    footX=P.x;footY=P.y;footSide*=-1;
  }
  while(footprints.length&&time-footprints[0].start>=VIEW.footprintLife) footprints.shift();
  const enemy=S.prefs.enemies?nearestInReach(P,S.threatState?.bears??[],bear=>bear.r):null;
  const target = enemy ?? nearestInReach(P, trees);
  const swing = tickSwing(P.swingT, dt, swingInt(), P.moving, target);
  P.swingT = swing.cooldown;
  if (swing.hit) {
    const facing = attackFacing(P, target);
    P.face = facing.face;
    P.axeFace = facing.axe;
    if(enemy){P.axe=TIMING.swingFx;audio.play('chop');hitBear(enemy,'axe');}
    else hitTree(target,P);
  }
  // 交付
  if(Math.hypot(P.x-POS.WH[0],P.y-POS.WH[1])<PLAYER.unload)tryUnload(P,dt);
  // 建造
  const st=curStep;
  if(st&&Math.hypot(P.x-st.pos[0],P.y-st.pos[1])<BUILD.radius){
    buildT-=dt;
    if(buildT<=0){
      buildT=BUILD.paymentInterval;
      const rate=Math.max(1,Math.ceil(st.cost/BUILD.paymentDivisor));
      const pay=Math.min(rate,st.cost-paidFor(st),Math.floor(S.stock));
      if(pay>0){
        S.stock-=pay;S.partialPay[st.key]=paidFor(st)+pay;record('payment', { amount: pay });
        const hud = el.box.getBoundingClientRect();
        const origin = { x: cam.x + (hud.x + hud.width / 2 - W / 2) / SC,
          y: cam.y + (hud.y + hud.height / 2 - H / 2) / SC };
        flies.push({sx:origin.x,sy:origin.y,tx:st.pos[0],ty:st.pos[1]-6,t:0,dur:BUILD.paymentFlight,v:0});
        if (!texts.some(label => label.s.startsWith('−') && label.t < BUILD.paymentFlight)) {
          addText(st.pos[0], st.pos[1] - 14, '−' + fmt(pay), '#ffd2a0', BUILD.paymentFlight * 2);
        }
        audio.play("pay");
      }
      if(paidFor(st)>=st.cost)completeStep();
    }
  }
  updateThreat(dt);
  // 工人
  for(const w of workers)updWorker(w,dt);
  updDrops(dt);updFlies(dt);
  const full=P.carry>=bagCap();
  if(full&&!wasFull){
    record('bag_full');
    audio.play('full');feedback('full');bagPulse=FX.bagPulse;
  }
  wasFull=full;
  // 樹木重生/動畫
  for(const t of trees){
    if(t.shake>0)t.shake-=dt;
    if(!t.alive){
      if(t.fall>0)t.fall-=dt;
      t.rt-=dt;
      if(t.rt<=0){
        const near=carriers().some(c=>Math.hypot(c.x-t.x,c.y-t.y)<t.r*FOREST.treeCollisionScale+FOREST.respawnGap);
        if(near)t.rt=FOREST.respawnDelay;
        else{t.alive=true;t.hp=t.max;t.fall=0;t.shake=.25;}
      }
    }
  }
  for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=160*dt;if(p.t>p.life)parts.splice(i,1);}
  for(let i=texts.length-1;i>=0;i--){const t=texts[i];t.t+=dt;t.y-=26*dt;if(t.t>t.life)texts.splice(i,1);}
  if(hudPulse>0)hudPulse-=dt;
  const blend=cameraBlend(), focus=milestone??P;
  cam.x+=(P.x+(focus.x-P.x)*blend-cam.x)*Math.min(1,dt*VIEW.follow);
  cam.y+=(P.y+(focus.y-P.y)*blend-cam.y)*Math.min(1,dt*VIEW.follow);
  saveT+=dt;if(saveT>TIMING.autosave){saveT=0;save();}
}

/* ========= 繪圖 ========= */
function circ(x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,6.2832);}
function rrect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function shadow(x,y,rx,ry){ctx.fillStyle='rgba(30,60,90,.16)';ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,6.2832);ctx.fill();}
function label(s,x,y,size,col){
  ctx.font='800 '+size+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.lineWidth=3.5;ctx.strokeStyle='rgba(20,50,80,.75)';ctx.strokeText(s,x,y);
  ctx.fillStyle=col||'#fff';ctx.fillText(s,x,y);
}
function fence(x1,y1,x2,y2){
  const hz=y1===y2;
  ctx.strokeStyle='#8a5a32';ctx.fillStyle='#a06a3a';ctx.lineWidth=2.5;
  for(const off of [-6,-12]){ctx.beginPath();if(hz){ctx.moveTo(x1,y1+off);ctx.lineTo(x2,y2+off);}else{ctx.moveTo(x1+off*0,y1+off);ctx.lineTo(x2+off*0,y2+off);}ctx.stroke();}
  const len=hz?Math.abs(x2-x1):Math.abs(y2-y1),n=Math.round(len/40);
  for(let i=0;i<=n;i++){
    const px=hz?Math.min(x1,x2)+i*len/n:x1,py=hz?y1:Math.min(y1,y2)+i*len/n;
    ctx.fillRect(px-2.5,py-16,5,18);
    ctx.fillStyle='#fff';ctx.fillRect(px-2.5,py-16,5,3);ctx.fillStyle='#a06a3a';
  }
}
function surfaceNoise(x,y) {
  const mixed = Math.imul(x,374761393) + Math.imul(y,668265263);
  return Math.imul(mixed^(mixed>>>13),1274126177) >>> 0;
}
function cameraBlend(){
  if(!milestone||motionQuery.matches)return 0;
  const elapsed=time-milestone.start;
  return elapsed<MILESTONE.camera ? Math.sin(Math.PI*elapsed/MILESTONE.camera)*MILESTONE.cameraBlend : 0;
}
function drawGround(vx0,vy0,vx1,vy1){
  const c0=Math.floor((vx0+CELL/2)/CELL),c1=Math.floor((vx1+CELL/2)/CELL);
  const r0=Math.floor((vy0+CELL/2)/CELL),r1=Math.floor((vy1+CELL/2)/CELL);
  for(let cy=r0;cy<=r1;cy++)for(let cx=c0;cx<=c1;cx++){
    const un=D.cells.has(key(cx,cy));
    const x=cx*CELL-CELL/2,y=cy*CELL-CELL/2;
    if(un){
      const tones=['#f0f7fb','#f3f8fc','#edf5fa'], n=CELL/VIEW.tile;
      for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        const tx=x+i*VIEW.tile, ty=y+j*VIEW.tile, hash=surfaceNoise(cx*n+i,cy*n+j);
        ctx.fillStyle=tones[hash%tones.length];ctx.fillRect(tx,ty,VIEW.tile,VIEW.tile);
        ctx.fillStyle='rgba(145,180,206,.19)';
        for(let bit=0;bit<3;bit++){
          const grain=surfaceNoise(hash,bit+1);
          ctx.fillRect(tx+grain%VIEW.tile,ty+(grain>>>12)%VIEW.tile,2,1);
        }
        ctx.fillStyle='#fff';ctx.fillRect(tx+hash%VIEW.tile,ty+(hash>>>10)%VIEW.tile,2,2);
      }
    }else{
      const adj=D.cells.has(key(cx+1,cy))||D.cells.has(key(cx-1,cy))||D.cells.has(key(cx,cy+1))||D.cells.has(key(cx,cy-1));
      if(adj){ctx.fillStyle='#cfdeea';ctx.fillRect(x,y,CELL,CELL);ctx.fillStyle='rgba(255,255,255,.35)';ctx.font='700 60px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('？',x+CELL/2,y+CELL/2);
        const reward=STEPS.find(step=>step.cell?.[0]===cx&&step.cell?.[1]===cy);
        if(reward&&Math.abs(P.x-x-CELL/2)<=CELL/2+GUIDE.nearTree&&Math.abs(P.y-y-CELL/2)<=CELL/2+GUIDE.nearTree){
          label(reward.name+'｜'+reward.previewText,x+CELL/2,y+CELL/2+37,15,'#fff');
        }
      }
    }
  }
  for(let cy=r0;cy<=r1;cy++)for(let cx=c0;cx<=c1;cx++){
    if(!D.cells.has(key(cx,cy)))continue;
    const x=cx*CELL-CELL/2,y=cy*CELL-CELL/2;
    if(!D.cells.has(key(cx,cy-1)))fence(x,y,x+CELL,y);
    if(!D.cells.has(key(cx,cy+1)))fence(x,y+CELL,x+CELL,y+CELL);
    if(!D.cells.has(key(cx-1,cy)))fence(x,y,x,y+CELL);
    if(!D.cells.has(key(cx+1,cy)))fence(x+CELL,y,x+CELL,y+CELL);
  }
}
function drawFootprints() {
  if (motionQuery.matches) return;
  ctx.fillStyle='#799eb7';
  for (const foot of footprints) {
    ctx.globalAlpha=.30*(1-(time-foot.start)/VIEW.footprintLife);
    ctx.beginPath();ctx.ellipse(foot.x,foot.y,4,2,foot.angle,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
}
function drawSnow() {
  const count=touchQuery.matches||navigator.maxTouchPoints>0 ? VIEW.touchFlakes : VIEW.flakes;
  const seconds=motionTime();
  for(let i=0;i<count;i++){
    const far=i%2, hash=surfaceNoise(i,11);
    const x=((hash%W+seconds*(far?4:9))%W+W)%W;
    const y=((hash>>>12)+seconds*VIEW.flakeSpeeds[far])%H;
    ctx.fillStyle=far?'rgba(255,255,255,.49)':'rgba(255,255,255,.72)';
    circ(x,y,far?1.1:1.7);ctx.fill();
  }
}
function drawTree(t){
  const s=t.r*t.sz;
  if(!t.alive&&(t.fall<=0||motionQuery.matches)){
    shadow(t.x,t.y+2,s*.5,s*.22);
    ctx.fillStyle='#805231';ctx.beginPath();ctx.ellipse(t.x,t.y,s*.34,s*.2,0,0,6.2832);ctx.fill();
    ctx.fillStyle='#c28c55';ctx.beginPath();ctx.ellipse(t.x,t.y-2,s*.28,s*.15,0,0,6.2832);ctx.fill();
    ctx.fillStyle='#e8d1ad';ctx.beginPath();ctx.ellipse(t.x,t.y-2,s*.22,s*.11,0,0,6.2832);ctx.fill();
    ctx.strokeStyle='#9a6d43';ctx.lineWidth=Math.max(.7,1/SC);ctx.beginPath();ctx.ellipse(t.x,t.y-2,s*.12,s*.055,0,0,6.2832);ctx.stroke();
    ctx.strokeStyle='#73a1ba';ctx.lineWidth=1.7;
    ctx.beginPath();ctx.arc(t.x,t.y-3,s*.63,-Math.PI/2,-Math.PI/2+Math.PI*2*(1-clamp(t.rt/t.resp,0,1)));ctx.stroke();
    return;
  }
  let k=1;if(!t.alive)k=Math.max(0,t.fall/TIMING.fall);
  const sh=t.shake>0?Math.sin(motionTime()*70)*t.shake*14:0;
  ctx.save();ctx.translate(t.x+sh,t.y);ctx.scale(k,k);
  shadow(0,2,s*.9,s*.32);
  ctx.fillStyle='#7a4e2a';ctx.fillRect(-s*.17,-s*.5,s*.34,s*.55);
  const palettes=[['#285d52','#347768','#438c76'],['#315f70','#3d7580','#548d91'],['#3e684d','#527c55','#6d945f']];
  const profile=surfaceNoise(Math.floor(t.x),Math.floor(t.y));
  const cols=t.golden?['#b97920','#dc9d24','#f5c747']:palettes[profile%palettes.length];
  ctx.rotate(((profile%9)-4)*.012);
  for(let i=0;i<3;i++){
    const w=s*(2.0-0.42*i),y0=-s*.35-i*s*.85,h=s*1.25;
    const snow=.38+(profile%7)*.023;
    ctx.fillStyle=cols[i];
    ctx.beginPath();ctx.moveTo(-w/2,y0);ctx.quadraticCurveTo(-w*.22,y0+1,w*.05,y0-1);ctx.lineTo(0,y0-h);ctx.closePath();ctx.fill();
    ctx.fillStyle='#fdfeff';
    ctx.beginPath();ctx.moveTo(-w*.27,y0-h*snow);ctx.quadraticCurveTo(-w*.08,y0-h*snow+2,w*.28,y0-h*snow-1);ctx.lineTo(0,y0-h);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(255,255,255,.4)';ctx.beginPath();ctx.moveTo(-w*.08,y0-1);ctx.lineTo(0,y0-h*.72);ctx.lineTo(w*.05,y0-1);ctx.closePath();ctx.fill();
  }
  ctx.restore();
  if(t.alive&&t.shake>TIMING.swingFx*.55&&!motionQuery.matches){
    ctx.fillStyle='#fff0ba';
    ctx.fillRect(t.x-2,t.y-s*.8,4,4);
  }
  if(t.golden){
    ctx.strokeStyle='#ffe184';ctx.lineWidth=2;circ(t.x,t.y,GUIDE.ring);ctx.stroke();
  }
  if(t.alive&&(t.hp<t.max||t.golden)){
    ctx.fillStyle='rgba(20,50,80,.55)';rrect(t.x-14,t.y+8,28,5,2.5);ctx.fill();
    ctx.fillStyle='#ffd25a';rrect(t.x-14,t.y+8,28*t.hp/t.max,5,2.5);ctx.fill();
  }
}
function drawLog(x,y,w,h,ground=false){
  ctx.fillStyle='#a8723e';ctx.fillRect(x,y,w,h);
  if (ground) {
    ctx.strokeStyle='#4e351e';ctx.lineWidth=1/SC;ctx.strokeRect(x,y,w,h);
    ctx.fillStyle='#edc48d';ctx.fillRect(x+1,y,w-2,1/SC);
  }
  ctx.fillStyle='#d9a56b';ctx.fillRect(x,y,2.2,h);
  ctx.fillStyle='#7a4e2a';ctx.fillRect(x,y+h-1,w,1);
  ctx.fillStyle='#f1d7ad';ctx.beginPath();ctx.ellipse(x+w-1,y+h/2,Math.max(.8,Math.min(h*.42,2.1)),h*.42,0,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#9c6a3e';ctx.lineWidth=Math.max(.45,.65/SC);ctx.beginPath();ctx.ellipse(x+w-1,y+h/2,Math.max(.5,Math.min(h*.24,1.1)),h*.22,0,0,Math.PI*2);ctx.stroke();
}
function drawStack(e){
  const n=Math.min(e.carry,VIEW.bagVisualMax),mv=e.moving||e.st==='go'||e.st==='home';
  for(let i=0;i<n;i++){
    const row=Math.floor(i/2),col=i%2;
    const sw=motionQuery.matches?0:Math.sin(time*9+row*.45)*row*(mv?.32:.08);
    drawLog(e.x-9+col*9+sw,e.y-14-row*VIEW.bagLayerHeight,9,VIEW.bagLayerHeight);
  }
  const top=e.y-14-Math.ceil(n/2)*VIEW.bagLayerHeight;
  if(e.carry>0)label('×'+e.carry,e.x,Math.min(top,e.y-37)-5,VIEW.bagLabel,'#fff');
  const cap=bagOf(e);
  if(e.carry>=cap&&(e===P||e.st==='home')){
    const bounce=e===P&&!motionQuery.matches ? Math.sin(Math.PI*bagPulse/FX.bagPulse)*5 : 0;
    label('已滿',e.x,Math.min(top,e.y-40)-19-bounce,VIEW.bagLabel,'#f06357');
  }
}
function charMotion(e){
  let pose=charPoses.get(e);
  if(!pose){pose={x:e.x,y:e.y,phase:0,heading:0};charPoses.set(e,pose);}
  const dx=e.x-pose.x,dy=e.y-pose.y,distance=Math.hypot(dx,dy);
  if(distance>.001){pose.phase+=distance*.42;pose.heading=Math.atan2(dy,dx);}
  pose.x=e.x;pose.y=e.y;
  return {pose,distance};
}
function drawChar(e,col){
  const {pose,distance}=charMotion(e), moving=distance>0.015&&!motionQuery.matches;
  const front=!moving&&e.axe<=0?pose.heading>-.45&&pose.heading<.45:false;
  const back=!front&&pose.heading<-.45&&pose.heading>-2.7;
  const bob=moving?Math.abs(Math.sin(pose.phase*2))*.7:0;
  shadow(e.x,e.y+3,10,4);
  drawStack(e);
  const f=e.axeFace??e.face??1,stepA=moving?Math.sin(pose.phase)*1.25:0,stepB=moving?Math.sin(pose.phase+Math.PI)*1.25:0;
  ctx.save();ctx.translate(e.x,e.y-bob);
  // The existing 36 px character silhouette stays the same size; the new
  // color blocks and straps add definition without scaling the actor.
  ctx.fillStyle='#263d50';rrect(-6.5,-6+stepA,5,9,2);ctx.fill();rrect(1.5,-6+stepB,5,9,2);ctx.fill();
  ctx.fillStyle='#a9c5d2';ctx.fillRect(-6,-2+stepA,4,1);ctx.fillRect(2,-2+stepB,4,1);
  ctx.fillStyle=col;rrect(-8,-21,16,16,4);ctx.fill();
  ctx.fillStyle='#21466b';ctx.fillRect(-8,-10,16,3);
  ctx.fillStyle='#e0ad74';ctx.fillRect(-5,-19,2,13);ctx.fillRect(3,-19,2,13);
  ctx.fillStyle='#d8b778';ctx.fillRect(-5,-14,10,2);
  if(back){ctx.fillStyle='#9a683f';rrect(-6,-18,12,10,2);ctx.fill();ctx.strokeStyle='#e1bd80';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-5,-17);ctx.lineTo(5,-9);ctx.moveTo(5,-17);ctx.lineTo(-5,-9);ctx.stroke();}
  else {
    ctx.fillStyle='#c6d9e4';ctx.fillRect(-8,-8,2,5);ctx.fillRect(6,-8,2,5);
    ctx.fillStyle='#f0c99d';circ(0,-25,5.8);ctx.fill();
    ctx.fillStyle='#183448';ctx.beginPath();ctx.arc(0,-27,6.8,Math.PI,0);ctx.lineTo(6.4,-22);ctx.quadraticCurveTo(0,-19,-6.4,-22);ctx.closePath();ctx.fill();
    ctx.fillStyle='#426d86';ctx.beginPath();ctx.arc(0,-26,5.8,Math.PI,0);ctx.lineTo(5.4,-24);ctx.lineTo(-5.4,-24);ctx.closePath();ctx.fill();
    if(front){ctx.fillStyle='#31495a';circ(-2,-25,0.7);ctx.fill();circ(2,-25,0.7);ctx.fill();ctx.fillRect(-1,-22,2,.6);}
    else {ctx.fillStyle='#f3c9a0';circ(f*3,-25,0.8);ctx.fill();}
  }
  ctx.restore();
  // 斧頭
  const toolLevel=e===P?(S.tools?.logging??0):0;
  let ang=-.5;if(e.axe>0&&!motionQuery.matches)ang=-1.6+(TIMING.swingFx-e.axe)/TIMING.swingFx*2.6;
  if(e===P&&e.axe>0&&!motionQuery.matches&&toolLevel===3)ang=-.35+Math.sin((TIMING.swingFx-e.axe)/TIMING.swingFx*Math.PI*4)*.38;
  if(e===P&&e.axe>0&&!motionQuery.matches&&toolLevel===4)ang=-.8+Math.sin((TIMING.swingFx-e.axe)/TIMING.swingFx*Math.PI)*.18;
  const axeFace = e.axe > 0 ? e.axeFace ?? f : f;
  ctx.save();ctx.translate(e.x+axeFace*9,e.y-9);ctx.scale(axeFace,1);ctx.rotate(ang);
  if (e === P && S.upgrades.swing > 0) ctx.scale(VIEW.axeUpgradeScale, VIEW.axeUpgradeScale);
  ctx.strokeStyle='#795332';ctx.lineWidth=2.4;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-14);ctx.stroke();
  if(toolLevel<=2){ctx.fillStyle=['#c9d6e2','#d7e3e9','#b9ccd9'][toolLevel];ctx.beginPath();if(toolLevel===0){ctx.moveTo(-1,-16);ctx.lineTo(6,-16);ctx.lineTo(5,-9);ctx.lineTo(-1,-10);}else if(toolLevel===1){ctx.moveTo(-5,-16);ctx.lineTo(7,-16);ctx.lineTo(9,-9);ctx.lineTo(-3,-9);}else{ctx.moveTo(-8,-15);ctx.lineTo(-3,-17);ctx.lineTo(1,-13);ctx.lineTo(5,-17);ctx.lineTo(9,-15);ctx.lineTo(7,-8);ctx.lineTo(2,-10);ctx.lineTo(0,-8);ctx.lineTo(-2,-10);ctx.lineTo(-7,-8);}ctx.closePath();ctx.fill();ctx.strokeStyle='#344a5e';ctx.lineWidth=1;ctx.stroke();}else if(toolLevel===3){ctx.strokeStyle='#334b60';ctx.lineWidth=2.2;ctx.beginPath();ctx.moveTo(-5,-7);ctx.quadraticCurveTo(-8,-17,0,-18);ctx.quadraticCurveTo(8,-17,5,-7);ctx.stroke();ctx.strokeStyle='#e5f0f4';ctx.lineWidth=1;ctx.beginPath();for(let i=0;i<5;i++){ctx.moveTo(-4+i*2,-8);ctx.lineTo(-3.3+i*2,-10);}ctx.stroke();circ(-4,-5,2);ctx.fillStyle='#7b5336';ctx.fill();circ(4,-5,2);ctx.fill();}else{ctx.fillStyle='#d69a42';rrect(-5,-15,11,9,2);ctx.fill();ctx.strokeStyle='#374e61';ctx.lineWidth=1;ctx.stroke();ctx.fillStyle='#344b5f';ctx.fillRect(-3,-18,5,3);ctx.fillRect(-3,-5,5,3);ctx.fillStyle='#c7d8e1';ctx.fillRect(5,-13,10,3);ctx.fillStyle='#50687b';ctx.fillRect(14,-14,2,5);}
  if(toolLevel>=3){ctx.fillStyle='#f3c9a0';circ(-2,-1,2.2);ctx.fill();circ(2,-12,2.2);ctx.fill();}
  ctx.restore();
}
function drawHouse(p){
  const x=p[0],y=p[1];
  shadow(x,y+2,26,8);
  ctx.fillStyle='#704b34';ctx.fillRect(x-18,y-22,36,24);
  ctx.fillStyle='#9a704f';ctx.fillRect(x-17,y-21,34,22);
  ctx.fillStyle='#7d573d';for(let row=0;row<4;row++)ctx.fillRect(x-17,y-18+row*5,34,1);
  ctx.fillStyle='#4a3020';rrect(x-4,y-14,8,16,1);ctx.fill();
  ctx.fillStyle='#ffcf79';ctx.fillRect(x-14,y-14,6,6);ctx.fillStyle='#fff0b4';ctx.fillRect(x-13,y-13,4,4);
  ctx.fillStyle='#6b8496';ctx.beginPath();ctx.moveTo(x-25,y-21);ctx.lineTo(x+25,y-21);ctx.lineTo(x,y-46);ctx.closePath();ctx.fill();
  ctx.fillStyle='#dce8ee';ctx.beginPath();ctx.moveTo(x-21,y-25);ctx.lineTo(x+21,y-25);ctx.lineTo(x,y-45);ctx.closePath();ctx.fill();
  ctx.fillStyle='#f9fdff';ctx.beginPath();ctx.moveTo(x-16,y-31);ctx.lineTo(x+16,y-31);ctx.lineTo(x,y-45);ctx.closePath();ctx.fill();
  ctx.fillStyle='#654632';ctx.fillRect(x+10,y-40,5,12);ctx.fillStyle='#e8f0f4';ctx.fillRect(x+9,y-40,7,2);
}
function drawWH(){
  const x=POS.WH[0],y=POS.WH[1];
  shadow(x,y+4,40,10);
  ctx.fillStyle='#79543b';ctx.fillRect(x-34,y-30,68,34);
  ctx.fillStyle='#b48454';ctx.fillRect(x-32,y-28,64,30);
  ctx.fillStyle='#8a5a32';for(let i=0;i<4;i++)ctx.fillRect(x-32,y-24+i*7,64,1.5);
  ctx.fillStyle='#dce8ef';ctx.beginPath();ctx.moveTo(x-39,y-32);ctx.lineTo(x-30,y-41);ctx.lineTo(x+31,y-41);ctx.lineTo(x+39,y-32);ctx.closePath();ctx.fill();
  ctx.fillStyle='#667f94';ctx.fillRect(x-38,y-32,76,5);ctx.fillStyle='#f7fbfd';ctx.fillRect(x-29,y-39,58,2);
  ctx.fillStyle='#573d2d';ctx.fillRect(x-11,y-16,22,20);ctx.fillStyle='#79573e';ctx.fillRect(x-9,y-14,18,17);
  ctx.fillStyle='#ffd17d';circ(x-23,y-17,2.4);ctx.fill();ctx.fillStyle='#fff0b8';circ(x-23,y-17,1);ctx.fill();
  const n=Math.min(10,Math.floor(Math.sqrt(S.stock)/2));
  for(let i=0;i<n;i++)drawLog(x+38-(i%3)*10+(i>=6?4:0),y-2-Math.floor(i/3)*4,9,4);
  if(sawOutputTimer>0&&D.saw){ctx.save();ctx.globalAlpha=Math.min(1,sawOutputTimer*2);label('×2',x+27,y-48,14,'#ffc94c');ctx.restore();}
}
function drawUp(){
  const x=POS.UP[0],y=POS.UP[1];
  shadow(x,y+3,22,7);
  ctx.fillStyle='#a06a3a';ctx.fillRect(x-18,y-14,36,6);
  ctx.fillRect(x-15,y-8,5,10);ctx.fillRect(x+10,y-8,5,10);
  ctx.fillStyle='#d7dfe6';ctx.fillRect(x-9,y-22,18,8);
  ctx.fillStyle='#6fe0a0';ctx.beginPath();ctx.moveTo(x,y-38);ctx.lineTo(x+7,y-28);ctx.lineTo(x-7,y-28);ctx.closePath();ctx.fill();
}
function drawSaw(){
  const x=POS.SAW[0],y=POS.SAW[1];
  shadow(x,y+3,26,8);
  ctx.fillStyle='#a06a3a';ctx.fillRect(x-22,y-16,44,16);
  ctx.fillStyle='#8a5a32';ctx.fillRect(x-22,y-16,44,3);
  ctx.fillStyle='#a97342';ctx.fillRect(x-14,y-25,28,5);
  ctx.save();ctx.translate(x,y-23);ctx.rotate(motionQuery.matches?0:sawBladeAngle);
  ctx.fillStyle='#b8c9d3';circ(0,0,11.5);ctx.fill();
  ctx.strokeStyle='#526c7d';ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(0,0,9.2,0,Math.PI*2);ctx.stroke();
  for(let i=0;i<12;i++){ctx.save();ctx.rotate(i*Math.PI/6);ctx.fillStyle=i%2?'#e7eef1':'#849aaa';ctx.beginPath();ctx.moveTo(8,-1.5);ctx.lineTo(14,-2.4);ctx.lineTo(12,0);ctx.lineTo(14,2.4);ctx.lineTo(8,1.5);ctx.closePath();ctx.fill();ctx.restore();}
  ctx.fillStyle='#6a7d90';circ(0,0,3.4);ctx.fill();ctx.fillStyle='#dce7ed';circ(0,0,1.3);ctx.fill();ctx.restore();
  drawLog(x-34,y-6,12,4);drawLog(x-34,y-2,12,4);
}
function drawCamp(){
  const x=POS.CAMP[0],y=POS.CAMP[1];
  const g=ctx.createRadialGradient(x,y-6,4,x,y-6,70);
  g.addColorStop(0,'rgba(255,190,90,.38)');g.addColorStop(1,'rgba(255,190,90,0)');
  ctx.fillStyle=g;circ(x,y-6,70);ctx.fill();
  shadow(x,y+3,22,7);
  ctx.fillStyle='#9aa8b4';for(let i=0;i<8;i++){const a=i/8*6.2832;circ(x+Math.cos(a)*16,y+Math.sin(a)*6,4.5);ctx.fill();}
  const fl=Math.sin(motionTime()*12)*2;
  ctx.fillStyle='#ff8a30';ctx.beginPath();ctx.moveTo(x-11,y-2);ctx.quadraticCurveTo(x-6,y-26+fl,x,y-34+fl);ctx.quadraticCurveTo(x+7,y-22,x+11,y-2);ctx.closePath();ctx.fill();
  ctx.fillStyle='#ffd25a';ctx.beginPath();ctx.moveTo(x-6,y-2);ctx.quadraticCurveTo(x-3,y-16,x,y-22-fl);ctx.quadraticCurveTo(x+4,y-14,x+6,y-2);ctx.closePath();ctx.fill();
}
function drawTent(p,i){
  const x=p[0],y=p[1],cols=['#d9a05b','#6fa0cf','#cf6f6f','#8cc08a'];
  shadow(x,y+2,18,6);
  ctx.fillStyle=cols[i%4];ctx.beginPath();ctx.moveTo(x-18,y);ctx.lineTo(x+18,y);ctx.lineTo(x,y-30);ctx.closePath();ctx.fill();
  ctx.fillStyle='rgba(0,0,0,.22)';ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.lineTo(x,y-14);ctx.closePath();ctx.fill();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(x-6,y-20);ctx.lineTo(x+6,y-20);ctx.lineTo(x,y-30);ctx.closePath();ctx.fill();
}
function drawBear(bear){
  const {x,y}=bear;
  shadow(x,y+4,20,6);
  ctx.save();ctx.translate(x,y);ctx.scale(bear.face,1);
  ctx.fillStyle=bear.flash>0?'#fff1e1':'#f3f8ff';ctx.strokeStyle='#7894aa';ctx.lineWidth=1.6;
  const phase=motionQuery.matches||!bear.moving?0:(bear.gaitDistance/BEAR_GAIT.stride)*Math.PI*2;
  const bob=motionQuery.matches?0:bear.moving?Math.abs(Math.sin(phase*2))*BEAR_GAIT.bob:0;
  const bodyY=-9-bob;
  ctx.beginPath();ctx.ellipse(-2,bodyY,19,11,0,0,Math.PI*2);ctx.fill();ctx.stroke();
  const legs=[[-12,phase],[-4,phase+Math.PI],[5,phase+Math.PI],[12,phase]];
  for(let i=0;i<legs.length;i++){
    const [lx,legPhase]=legs[i];
    let lift=motionQuery.matches?0:Math.max(0,Math.sin(legPhase))*BEAR_GAIT.lift;
    if(bear.attacking&&i>=2)lift=Math.max(lift,3);
    const stride=motionQuery.matches||!bear.moving?0:Math.cos(legPhase)*2.8;
    rrect(lx-3.5+stride,bodyY+4-lift,7,12+lift,3);ctx.fill();ctx.stroke();
    ctx.fillStyle='#d9e5ec';rrect(lx-3.5+stride,bodyY+12,7,3,1.5);ctx.fill();
    ctx.fillStyle=bear.flash>0?'#fff1e1':'#f3f8ff';
  }
  ctx.beginPath();ctx.ellipse(14,bodyY-7,9,8,0,0,Math.PI*2);ctx.fill();ctx.stroke();
  circ(12,bodyY-15,3.5);ctx.fill();ctx.stroke();
  ctx.fillStyle='#304559';circ(20,-15,2.2);ctx.fill();circ(15,-18,1.2);ctx.fill();
  ctx.restore();
  ctx.fillStyle='#5e3441';rrect(x-15,y-34,30,5,2);ctx.fill();
  ctx.fillStyle='#f36d68';rrect(x-15,y-34,30*bear.hp/THREAT.hp,5,2);ctx.fill();
}
function drawTower(pos){
  const [x,y]=pos;
  shadow(x,y+3,19,6);
  ctx.fillStyle='#7c8e9d';rrect(x-16,y-16,32,18,4);ctx.fill();
  ctx.fillStyle='#506b88';circ(x,y-19,11);ctx.fill();
  ctx.save();ctx.translate(x,y-19);ctx.rotate(turretAngle);
  ctx.fillStyle='#2f485f';rrect(-2,-5,22,8,3);ctx.fill();ctx.restore();
  ctx.fillStyle='#eff5fb';ctx.fillRect(x-16,y-3,32,3);
}
function drawPreview(step,locked){
  const [x,y]=step.pos;
  ctx.save();
  ctx.globalAlpha=locked?.47:.60;
  if(locked)ctx.filter='grayscale(1)';
  switch(step.silhouette){
    case 'house':drawHouse(step.pos);break;
    case 'upgrade':drawUp();break;
    case 'turret':drawTower(step.pos);break;
    case 'saw':drawSaw();break;
    case 'campfire':drawCamp();break;
    case 'tent':drawTent(step.pos,0);break;
    default:
      ctx.fillStyle='#3c8e73';ctx.beginPath();ctx.moveTo(x,y-38);
      ctx.lineTo(x-19,y);ctx.lineTo(x+19,y);ctx.closePath();ctx.fill();
  }
  ctx.restore();
  if(locked)label('🔒',x,y-31,16,'#fff');
  const remaining=locked?'':'｜剩餘 '+fmt(Math.max(0,step.cost-paidFor(step)));
  label(step.name+'｜'+step.previewText+remaining,x,y+18,12,locked?'#d5dfeb':'#fff3bd');
}
function drawCompleted(pos,draw){
  const [x,y]=pos;
  const elapsed=milestone?time-milestone.start:Infinity;
  if(motionQuery.matches||elapsed>=MILESTONE.bounce||milestone.x!==x||milestone.y!==y){draw();return;}
  const progress=elapsed/MILESTONE.bounce;
  const scale=1+Math.sin(progress*Math.PI*2)*.19*(1-progress);
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.translate(-x,-y);
  draw();ctx.restore();
  if(progress<.55){
    ctx.globalAlpha=1-progress/.55;
    label('⌜',x-6-progress*25,y-22-progress*12,14,'#ffe27a');
    label('⌝',x+6+progress*25,y-22-progress*12,14,'#ffe27a');
    ctx.globalAlpha=1;
  }
}
function drawFog(){
  if(!fog||motionQuery.matches)return;
  const [cx,cy]=fog.cell, x=cx*CELL, y=cy*CELL;
  const progress=easeOut((time-fog.start)/MILESTONE.reveal);
  ctx.save();ctx.beginPath();ctx.rect(x-CELL/2,y-CELL/2,CELL,CELL);ctx.clip();
  ctx.beginPath();ctx.rect(x-CELL/2,y-CELL/2,CELL,CELL);ctx.moveTo(x+CELL*progress,y);
  ctx.arc(x,y,CELL*progress,0,Math.PI*2);
  ctx.globalAlpha=1-progress;ctx.fillStyle='#cfdeea';ctx.fill('evenodd');ctx.restore();
}
function currentGuide() {
  return pickGuideTarget({
    player:P, balance:S.stock, remaining:curStep.cost-paidFor(), capacity:bagCap(),
    build:{ x:curStep.pos[0], y:curStep.pos[1] }, warehouse:{ x:POS.WH[0], y:POS.WH[1] },
    trees, idle:time-lastPickup
  });
}
function screenPoint(point) {
  return { x: W / 2 + (point.x - cam.x) * SC, y: H / 2 + (point.y - cam.y) * SC };
}
function onScreen(point) {
  return point.x >= GUIDE.arrowMargin && point.x <= W-GUIDE.arrowMargin &&
    point.y >= GUIDE.arrowMargin && point.y <= H-GUIDE.arrowMargin;
}
function drawGuideArrow(guide, point) {
  const dx=point.x-W/2, dy=point.y-H/2, angle=Math.atan2(dy,dx);
  const scale=Math.min((W/2-GUIDE.arrowMargin)/Math.max(1,Math.abs(dx)),
    (H/2-GUIDE.arrowMargin)/Math.max(1,Math.abs(dy)));
  ctx.save();ctx.translate(W/2+dx*scale,H/2+dy*scale);ctx.rotate(angle);
  ctx.fillStyle=GUIDE_COLOR[guide.kind];ctx.strokeStyle='rgba(20,50,80,.7)';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(-6,-8);ctx.lineTo(-2,0);ctx.lineTo(-6,8);ctx.closePath();
  ctx.fill();ctx.stroke();
  if(guide.kind==='golden'&&goldenTree){
    ctx.strokeStyle='#ffc044';ctx.beginPath();
    ctx.arc(0,0,14,-Math.PI/2,-Math.PI/2+2*Math.PI*clamp((goldenTree.expires-time)/GOLDEN.life,0,1));ctx.stroke();
  }
  ctx.restore();
}
function drawRings(guide){
  const pulse=1+Math.sin(motionTime()*3)*.04;
  ctx.setLineDash([8,6]);ctx.lineWidth=2.5;
  // 倉庫交付圈
  ctx.fillStyle='rgba(120,200,255,.16)';ctx.strokeStyle='rgba(255,255,255,.85)';
  circ(POS.WH[0],POS.WH[1],VIEW.warehouseRing*pulse);ctx.fill();ctx.stroke();
  if (guide?.kind === 'warehouse') {
    ctx.strokeStyle=GUIDE_COLOR.warehouse;
    circ(POS.WH[0],POS.WH[1],VIEW.warehouseRing*pulse*pulse);ctx.stroke();
  }
  if(D.upBuilt){ctx.fillStyle='rgba(111,224,160,.18)';ctx.strokeStyle='rgba(111,224,160,.95)';circ(POS.UP[0],POS.UP[1],46*pulse);ctx.fill();ctx.stroke();}
  ctx.setLineDash([]);
  // 目前建造圈
  if(curStep){
    const p=curStep.pos,r=44*pulse;
    ctx.fillStyle='rgba(255,226,120,.22)';circ(p[0],p[1],r);ctx.fill();
    ctx.setLineDash([9,7]);ctx.strokeStyle='#ffd25a';ctx.lineWidth=3;ctx.lineDashOffset=-motionTime()*14;circ(p[0],p[1],r);ctx.stroke();
    ctx.setLineDash([]);ctx.lineDashOffset=0;
    const pr=paidFor()/curStep.cost;
    if(pr>0){ctx.strokeStyle='#6fe0a0';ctx.lineWidth=6;ctx.beginPath();ctx.arc(p[0],p[1],r-6,-1.5708,-1.5708+6.2832*pr);ctx.stroke();}
    drawPreview(curStep,false);
  }
  if(nextPreview)drawPreview(nextPreview,true);
}
function render(){
  const guide = currentGuide();
  const point = guide && screenPoint(guide);
  ctx.setTransform(DPR,0,0,DPR,0,0);
  ctx.fillStyle='#bcd4e6';ctx.fillRect(0,0,W,H);
  ctx.save();
  const shake=shakeAmplitude(shakeStrength,shakeLeft,motionQuery.matches);
  const angle=shakeLeft*140;
  ctx.translate(W/2+Math.cos(angle)*shake,H/2+Math.sin(angle)*shake);
  ctx.scale(SC,SC);ctx.translate(-cam.x,-cam.y);
  const hw=W/2/SC+80,hh=H/2/SC+120;
  const vx0=cam.x-hw,vx1=cam.x+hw,vy0=cam.y-hh,vy1=cam.y+hh;
  drawGround(vx0,vy0,vx1,vy1);
  drawFootprints();
  drawRings(guide);
  if (guide && onScreen(point) && (guide.kind === 'tree' || guide.kind === 'golden')) {
    ctx.strokeStyle=GUIDE_COLOR[guide.kind];ctx.lineWidth=2;
    circ(guide.x,guide.y,GUIDE.ring);ctx.stroke();
  }
  // 地上木材
  for(const d of drops){
    if(d.x<vx0||d.x>vx1||d.y<vy0||d.y>vy1)continue;
    if(d.st==='g'){shadow(d.x,d.y+2,5,2);drawLog(d.x-LOG.width/2,d.y-d.h-LOG.heightOnGround/2,LOG.width,LOG.heightOnGround,true);}
  }
  // 依 y 排序繪製
  const list=[];
  for(const t of trees){if(t.x>vx0&&t.x<vx1&&t.y>vy0&&t.y<vy1+60)list.push({y:t.y,f:()=>drawTree(t)});}
  list.push({y:POS.WH[1],f:drawWH});
  for(const h of D.houses)list.push({y:h[1],f:()=>drawCompleted(h,()=>drawHouse(h))});
  if(D.upBuilt)list.push({y:POS.UP[1],f:()=>drawCompleted(POS.UP,drawUp)});
  if(D.turret)list.push({y:POS.TURRET[1],f:()=>drawCompleted(POS.TURRET,()=>drawTower(POS.TURRET))});
  if(D.saw)list.push({y:POS.SAW[1],f:()=>drawCompleted(POS.SAW,drawSaw)});
  if(D.campfire)list.push({y:POS.CAMP[1],f:()=>drawCompleted(POS.CAMP,drawCamp)});
  for(let i=0;i<D.tents;i++){const t=POS.TENTS[i];if(t)list.push({y:t[1],f:()=>drawTent(t,i)});}
  for(const bear of S.threatState?.bears??[])if(bear.alive)list.push({y:bear.y,f:()=>drawBear(bear)});
  for(const w of workers)list.push({y:w.y,f:()=>{
    drawChar(w,w.col);
    if(w.stunnedUntil>time)label('✦',w.x,w.y-48,15,'#ffd883');
  }});
  list.push({y:P.y,f:()=>drawChar(P,'#2f7fd0')});
  list.sort((a,b)=>a.y-b.y);
  for(const o of list)o.f();
  drawFog();
  for(const shot of projectiles){
    const progress=(time-shot.at)/THREAT.trail;
    ctx.strokeStyle='#ffd378';ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(shot.x+(shot.tx-shot.x)*Math.max(0,progress-.28),shot.y+(shot.ty-shot.y)*Math.max(0,progress-.28));
    ctx.lineTo(shot.x+(shot.tx-shot.x)*progress,shot.y+(shot.ty-shot.y)*progress);ctx.stroke();
  }
  // 飛行木材
  for(const d of drops){if(d.st==='f')drawLog(d.x-LOG.width/2,d.y-LOG.heightOnGround/2,LOG.width,LOG.heightOnGround);}
  for(const f of flies){
    const p=Math.min(1,f.t/f.dur),x=f.sx+(f.tx-f.sx)*p,y=f.sy+(f.ty-f.sy)*p-Math.sin(p*Math.PI)*22;
    drawLog(x-4.5,y-2,9,4);
    if(f.sawPowered)label('×2',x+7,y-5,11,'#ffc94c');
  }
  for(const p of parts){
    ctx.globalAlpha=Math.max(0,1-p.t/p.life);ctx.fillStyle=p.c;
    if(p.coin){circ(p.x,p.y,p.s);ctx.fill();ctx.strokeStyle='#ad7128';ctx.lineWidth=1;ctx.stroke();}
    else ctx.fillRect(p.x-p.s/2,p.y-p.s/2,p.s,p.s);
  }
  ctx.globalAlpha=1;
  for(const t of texts){ctx.globalAlpha=Math.max(0,1-t.t/t.life);label(t.s,t.x,t.y,18,t.c);}
  ctx.globalAlpha=1;
  ctx.restore();
  drawSnow();
  // 指向目標的箭頭
  if (guide && !onScreen(point)) drawGuideArrow(guide, point);
  if(goldenTree&&goldenTree.alive&&guide?.kind!=='golden'){
    const goldPoint=screenPoint(goldenTree);
    if(!onScreen(goldPoint))drawGuideArrow({kind:'golden'},goldPoint);
  }
  const threats=S.prefs.enemies&&S.threatState;
  if(threats){
    const bear=nearestTarget(P,threats.bears);
    const danger=threats.warned?bearEntry():bear;
    if(danger){
      const marker=screenPoint(danger);
      if(threats.warned||!onScreen(marker))drawGuideArrow({kind:'bear'},marker);
    }
  }
  // 虛擬搖桿
  if(js.on){
    ctx.fillStyle='rgba(255,255,255,.18)';ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=3;
    circ(js.bx,js.by,54);ctx.fill();ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.7)';circ(js.x,js.y,22);ctx.fill();
  }
}

/* ========= 介面 ========= */
const el={stock:$('stock'),box:$('stockBox'),bag:$('bag'),objT:$('objT'),objB:$('objB'),
  upg:$('upg'),menu:$('menu'),toast:$('toast'),preview:$('objPreview'),next:$('nextPreview'),milestone:$('milestone')};
let toastT=null;
function toast(s){el.toast.textContent=s;el.toast.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>el.toast.classList.remove('on'),TIMING.toastMs);}
function toggleMenu(open){
  const gear=$('gear');
  el.menu.classList.toggle('on',open);
  document.body.classList.toggle('menu-open',open);
  gear.setAttribute('aria-expanded',String(open));
  if(open){for(const key in keys)keys[key]=false;el.menu.querySelector('button').focus();}
  else gear.focus();
}
function closeMenu(){if(el.menu.classList.contains('on'))toggleMenu(false);}
$('gear').addEventListener('click',e=>{e.stopPropagation();initAudio(e);toggleMenu(!el.menu.classList.contains('on'));});
for (const button of document.querySelectorAll('[data-pref]')) {
  button.addEventListener('click',event=>{
    initAudio(event);
    const name=button.dataset.pref;
    S.prefs[name]=!S.prefs[name];
    if(!testMode)persistPrefs(storage,S.prefs);
    refreshPreferences();
  });
}
$('bHelp').addEventListener('click',()=>{closeMenu();toast('拖曳畫面（或 WASD／方向鍵）移動；靠近樹木會自動砍；走進藍圈交付木材，站上黃圈建造');});
document.querySelector('#menu .lobby-link').addEventListener('click',event=>{
  if(testMode||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  try{sessionStorage.setItem(LOBBY_FOCUS_KEY,'chop');}catch{ /* Navigation still works without storage. */ }
});
$('bReset').addEventListener('click',()=>{if(!testMode&&confirm('確定要清除進度並重新開始嗎？')){persistSave(storage,freshSave(S.prefs));location.reload();}});
['pointerdown','pointerup'].forEach(ev=>{el.menu.addEventListener(ev,e=>e.stopPropagation());el.upg.addEventListener(ev,e=>e.stopPropagation());});

// 升級面板
const upBtns={};
for(const k in UPGRADES){
  const b=document.createElement('button');b.dataset.k=k;
  b.innerHTML='<b></b><span></span><i></i>';
  b.addEventListener('click',()=>buyUp(k));
  el.upg.appendChild(b);upBtns[k]=b;
}
const toolSection=document.createElement('section');
toolSection.id='toolUpgrade';
toolSection.innerHTML='<b class="tool-title">伐木工具</b><div class="tool-current"></div><div class="tool-next"></div><div class="tool-silhouettes" aria-label="伐木工具階級"></div><button class="tool-buy" type="button"></button>';
el.upg.appendChild(toolSection);
const toolCurrent=toolSection.querySelector('.tool-current'),toolNext=toolSection.querySelector('.tool-next'),toolSilhouettes=toolSection.querySelector('.tool-silhouettes'),toolBuy=toolSection.querySelector('.tool-buy');
const toolUnlock=key=>key===null||key==='turret'&&D.turret||key==='north'&&D.cells.has('0,-1')||key==='saw'&&D.saw||key==='campfire'&&D.campfire;
function toolMark(stage){
  const marks=[['M-5 0 L0 -14 L5 0 Z',''],['M-8 0 L-5 -13 L0 -16 L6 -13 L9 0 Z',''],['M-10 -2 L-6 -12 L0 -9 L6 -12 L10 -2 L5 0 L0 -4 L-5 0 Z',''],['M-10 -10 Q0 -19 10 -10 L8 8 L5 11 L-5 11 L-8 8 Z','M-5 -13 L5 -13 M-6 -6 L6 -6'],['M-13 -4 L9 -4 L13 0 L9 4 L-13 4 Z','M-10 -7 L-10 7 M-13 0 L12 0']][stage];
  return `<svg viewBox="-16 -20 32 36" aria-hidden="true"><path d="M0 10 L0 -10" stroke="#9b673b" stroke-width="3" stroke-linecap="round"/><path d="${marks[0]}" fill="${stage<3?'#d5e1e8':'#8fb8c9'}" stroke="#263d51" stroke-width="1.5" stroke-linejoin="round"/>${marks[1]?`<path d="${marks[1]}" fill="none" stroke="#e7f4fa" stroke-width="1.4"/>`:''}</svg>`;
}
function refreshTool(){
  const level=S.tools?.logging??0,current=LOGGING_TOOLS[level],next=LOGGING_TOOLS[level+1];
  toolCurrent.textContent=`目前：${current.name}｜小／中／大樹每擊 ${current.damage} 點`;
  toolSilhouettes.innerHTML=LOGGING_TOOLS.map((item,index)=>`<span class="${index===level?'selected':''} ${index>level?'future':''}">${toolMark(index)}<small>${index+1}</small></span>`).join('');
  if(!next){toolNext.textContent='已達上限';toolBuy.textContent='已達上限';toolBuy.disabled=true;toolBuy.classList.add('no');return;}
  const conditions={turret:'砲台完工且升級台可用',north:'解鎖北側林地',saw:'鋸木台完工',campfire:'營火廣場完工'};
  const unlocked=toolUnlock(next.unlock),short='中樹 '+Math.ceil(treeStats('mid').hp/current.damage)+' → '+Math.ceil(treeStats('mid').hp/next.damage)+' 下';
  toolNext.textContent=unlocked?`${next.name}｜${short}｜${next.cost} 木材`:`${next.name}｜${conditions[next.unlock]}`;
  toolBuy.textContent=unlocked?(S.stock>=next.cost?`裝備 ${next.name} · 🪵 ${next.cost}`:`木材不足，還差 ${fmt(next.cost-S.stock)}`):conditions[next.unlock];
  toolBuy.disabled=!unlocked||S.stock<next.cost;toolBuy.classList.toggle('no',toolBuy.disabled);
}
toolBuy.addEventListener('click',()=>{
  const level=S.tools?.logging??0,next=LOGGING_TOOLS[level+1];
  const purchase=purchaseLoggingTool(S,{turret:D.turret,north:D.cells.has('0,-1'),saw:D.saw,campfire:D.campfire});
  if(!purchase.ok){audio.play('reject');return;}
  S=purchase.save;
  record('upgrade_purchased',{id:'logging_tool',level:S.tools.logging});
  audio.play(next.sound);addText(P.x,P.y-44,next.name+'｜中樹 '+Math.ceil(treeStats('mid').hp/LOGGING_TOOLS[level].damage)+' → '+Math.ceil(treeStats('mid').hp/next.damage)+' 下','#9ff0c0',1.4);
  save();refreshUp();
});
function upDesc(k){
  const lv=S.upgrades[k];
  if(k==='bag')return bagCap()+' → '+(bagCap()+PLAYER.bagPerLevel);
  if(k==='swing'){const n=swingInterval(lv+1);return swingInt().toFixed(2)+'s → '+n.toFixed(2)+'s';}
  if(k==='move')return movementSpeed(lv).toFixed(0)+' → '+movementSpeed(lv+1).toFixed(0)+' 世界 px/s';
  return workerEfficiency(lv).toFixed(2)+'x → '+workerEfficiency(lv+1).toFixed(2)+'x 效率';
}
function buyUp(k){
  const c=upCost(k);
  if(S.upgrades[k]>=upMax()||S.stock<c){
    audio.play('reject');
    if(rejectedButton)rejectedButton.classList.remove('rejected');
    rejectedButton=upBtns[k];rejectTimer=FX.rejectPulse;
    if(!motionQuery.matches)rejectedButton.classList.add('rejected');
    return;
  }
  S.stock-=c;S.upgrades[k]++;record('upgrade_purchased', { id: k, level: S.upgrades[k] });audio.play("buy");hudPulse=TIMING.pulse;
  if (Object.values(S.upgrades).reduce((total, level) => total + level, 0) === 1) {
    markMilestone('首次強化！'+UPGRADES[k].name,P.x,P.y-14);
  }
  addText(P.x,P.y-44,UPGRADES[k].name+' Lv.'+S.upgrades[k],'#9ff0c0',1.1);
  save();refreshUp();
}
function refreshUp(){
  for(const k in UPGRADES){
    const b=upBtns[k],lv=S.upgrades[k],c=upCost(k),maxed=lv>=upMax();
    b.children[0].textContent=UPGRADES[k].name+' Lv.'+lv;
    b.children[1].textContent=maxed?'已達上限（點亮營火後解鎖）':upDesc(k);
    b.children[2].textContent=maxed?'—':'🪵 '+fmt(c);
    b.classList.toggle('no',maxed||S.stock<c);
  }
  refreshTool();
}
let uiT=0,lastStock=-1,lastTxt='';
function updateUI(dt){
  const s=Math.floor(S.stock);
  if(s!==lastStock){el.stock.textContent=fmt(s);lastStock=s;}
  el.box.classList.toggle('pulse',hudPulse>0);
  el.bag.textContent='背包 '+P.carry+'/'+bagCap();
  if(curStep){
    const t=(D.campfire?'∞ ':'')+(ICON[curStep.id]||'')+' '+curStep.name+'　'+Math.floor(paidFor())+' / '+curStep.cost;
    if(t!==lastTxt){el.objT.textContent=t;lastTxt=t;}
    el.objB.style.width=(paidFor()/curStep.cost*100).toFixed(1)+'%';
    if(el.preview.textContent!==curStep.previewText)el.preview.textContent=curStep.previewText;
  }
  const nextPoint=nextPreview&&screenPoint({x:nextPreview.pos[0],y:nextPreview.pos[1]});
  el.next.hidden=!nextPoint||onScreen(nextPoint);
  const nextText=nextPreview?'之後：'+nextPreview.name+'（'+nextPreview.previewText+'）':'';
  if(el.next.textContent!==nextText)el.next.textContent=nextText;
  const banner=milestone?.message??'';
  if(el.milestone.textContent!==banner)el.milestone.textContent=banner;
  el.milestone.classList.toggle('on',!!banner);
  const near=D.upBuilt&&Math.hypot(P.x-POS.UP[0],P.y-POS.UP[1])<UPGRADE.panelRadius;
  el.upg.classList.toggle('on',near);
  uiT-=dt;
  if(near&&uiT<=0){uiT=UPGRADE.refresh;refreshUp();}
}

/* ========= 啟動與主迴圈 ========= */
function boot(state = readSave(storage)){
  S=state;D=newDerived();time=S.simTime;
  sawBladeAngle=0;sawOutputTimer=0;
  lastPickup=time;deliveryAmount=0;firstDeliveryShown=S.seenHints.delivery;
  refreshPreferences();
  P={x:PLAYER_START[0],y:PLAYER_START[1],carry:S.carry,res:0,swingT:0,axe:0,face:1,moving:false,unT:0};
  footprints.length=0;footX=P.x;footY=P.y;footSide=1;
  cam.x=P.x;cam.y=P.y;
  spawnTrees(0,0);
  replay();
  projectiles=[];turretAngle=0;
  if(S.threatState)S.threatState.bears=S.threatState.bears.filter(bear=>inUnlocked(bear.x,bear.y,THREAT.radius));
  for(const point of S.spilledLogs)if(inCell(point.x,point.y))drops.push({...point,t:LOG.bounce,st:'g',h:0,spilled:true});
  goldenTree=null;milestone=null;fog=null;
  if(S.goldenState?.active?.expires>time&& inUnlocked(S.goldenState.active.x,S.goldenState.active.y,GOLDEN.radius)){
    addGolden(S.goldenState.active);
  }else if(S.seenHints.delivery){
    if(S.goldenState)S.goldenState.active=null;
    else markGoldenSchedule();
  }
  activateStep();
  OBS=obstacles();
  if(!S.seenHints.intro){S.seenHints.intro=true;toast('拖曳畫面移動，靠近樹木會自動砍樹，扛滿後走進藍圈交付');}
}
let last=0;
function frame(ts){
  if(!last)last=ts;
  const dt=Math.min(TIMING.frameMax,(ts-last)/1000);last=ts;
  update(dt);audio.update();render();updateUI(dt);
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange',()=>{
  audio.setHidden(document.hidden);
  if(document.hidden){save();js.on=false;}else last=0;
});
window.addEventListener('beforeunload',save);
boot();
if(!testMode)save();
if (testMode) {
  function drawFrame() {
    render();
    updateUI(0);
  }
  window.__chopTest = Object.freeze({
    seed(n) { rng = createRng(n).float; },
    reset({ save: fixture } = {}) {
      let state = freshSave();
      if (fixture) {
        try { state = fixture.ver === 2 ? validateSave(fixture) : migrateLegacy(fixture); } catch { /* Invalid fixture starts empty. */ }
      }
      time = buildT = saveT = hudPulse = uiT = last = 0;
      stopLeft = shakeLeft = footTimer = bagPulse = rejectTimer = 0;
      wasFull = false; pickPitch = null;
      if (rejectedButton) rejectedButton.classList.remove('rejected');
      rejectedButton = null;
      lastStock = -1;
      lastTxt = '';
      trees = []; drops = []; flies = []; parts = []; texts = []; workers = [];
      testInput = { x: 0, y: 0 };
      js.on = false;
      for (const code of Object.keys(keys)) delete keys[code];
      testEvents.length = 0;
      clearTimeout(toastT);
      el.toast.classList.remove('on');
      closeMenu();
      boot(state);
      drawFrame();
    },
    step(dt, n = 1) {
      if (!Number.isFinite(dt) || dt <= 0 || dt > TIMING.frameMax || !Number.isSafeInteger(n) || n < 1) {
        throw new RangeError('Invalid simulation step');
      }
      for (let i = 0; i < n; i++) update(dt);
      drawFrame();
    },
    state() {
      return structuredClone({ time, S, D, P, cam, trees, drops, flies, parts, texts, workers,
        curStep: { ...curStep, paid: paidFor() },
        view: { width: W, height: H, scale: SC, playerHeight: VIEW.playerHeight*SC,
          logWidth: LOG.width*SC, worldWidth: W/SC },
        effects:{ reducedMotion:motionQuery.matches, snowTime:motionTime(), footprints:footprints.length,
          hitStop:stopLeft, shake:shakeAmplitude(shakeStrength,shakeLeft,motionQuery.matches), cameraOffset:cameraBlend(),
          fogReveal:fog&&!motionQuery.matches?1-easeOut((time-fog.start)/MILESTONE.reveal):0 },
        nextPreview,golden:goldenTree,milestone,bears:S.threatState?.bears??[],projectiles,
        warehouse: { x: POS.WH[0], y: POS.WH[1] },
        workbench: { x: POS.UP[0], y: POS.UP[1] },
        bagCapacity: bagCap(), upgradeCosts: Object.fromEntries(Object.keys(UPGRADES).map(key => [key, upCost(key)])) });
    },
    events() { return structuredClone(testEvents); },
    setInput({ x, y }) {
      testInput = { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    },
    teleportPlayer(x, y) {
      if (Number.isFinite(x) && Number.isFinite(y)) { P.x = footX = x; P.y = footY = y; }
    },
    forceSpawn(kind) {
      if(kind==='bear'){
        if(!S.prefs.enemies||!D.cells.has('1,0'))return false;
        spawnBears(1);drawFrame();return true;
      }
      if(kind!=='golden'||goldenTree)return false;
      if(!S.goldenState)markGoldenSchedule();
      S.goldenState.next=time;
      updateGolden();
      drawFrame();
      return !!goldenTree;
    },
    setPrefs(prefs) {
      S.prefs=normalizePrefs(prefs,S.prefs);
      refreshPreferences();
    }
  });
  drawFrame();
}
if (!testMode || params.get('live') === '1') requestAnimationFrame(frame);

import { THREAT } from './config.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const interpolate=(fraction,min,max)=>min+(max-min)*fraction;
export const newThreat = eastTime => ({ eastTime, next:eastTime+THREAT.firstDelay,
  wave:0, warned:false, bears:[], turretReady:0 });
export const waveSize = index => THREAT.waveCounts[Math.min(index,THREAT.waveCounts.length-1)];

export function scheduleWave(state,time,enabled,rng){
  if(!state||!enabled)return null;
  if(time>=state.next){
    const size=waveSize(state.wave++);
    state.next=time+interpolate(rng(),...THREAT.waveInterval);
    state.warned=false;
    return { size };
  }
  if(!state.warned&&time>=state.next-THREAT.warning){
    state.warned=true;
    return { warning:true };
  }
  return null;
}

export function nearestTarget(origin,targets,limit=Infinity){
  let selected=null;
  for(const target of targets){
    if(target.alive===false)continue;
    const gap=distance(origin,target);
    if(gap<limit){limit=gap;selected=target;}
  }
  return selected;
}

export const spillCount = carry => Math.min(THREAT.spillMax,Math.ceil(Math.max(0,carry)*THREAT.spillRatio));
export const timedOut = (bear,time) => time-bear.spawn>=THREAT.life;
export const nextStun = time => time+THREAT.stun;

export function newBear(x,y,time){
  return {x,y,spawn:time,hp:THREAT.hp,alive:true,r:THREAT.radius,nextAttack:time,face:-1,flash:0,gaitDistance:0,moveX:0,moveY:0,moving:false,attacking:false};
}

export function stepBear(bear,prey,time,dt,allowed){
  bear.moveX=0;bear.moveY=0;bear.moving=false;bear.attacking=false;
  if(!prey)return false;
  const gap=distance(bear,prey);
  bear.face=Math.sign(prey.x-bear.x)||bear.face;
  if(gap>THREAT.reach){
    const fraction=Math.min(gap-THREAT.reach,THREAT.speed*dt)/gap;
    const x=interpolate(fraction,bear.x,prey.x);
    const y=interpolate(fraction,bear.y,prey.y);
    const oldX=bear.x,oldY=bear.y;
    if(allowed(x,y))Object.assign(bear,{x,y});
    else if(allowed(x,bear.y))bear.x=x;
    else if(allowed(bear.x,y))bear.y=y;
    bear.moveX=bear.x-oldX;bear.moveY=bear.y-oldY;
    const walked=Math.hypot(bear.moveX,bear.moveY);
    bear.moving=walked>1e-6;
    if(bear.moving)bear.gaitDistance=(bear.gaitDistance??0)+walked;
    return false;
  }
  if(time<bear.nextAttack)return false;
  bear.attacking=true;
  bear.nextAttack=time+THREAT.attackInterval;
  return true;
}

export function turretShot(state,position,bears,time){
  if(time<state.turretReady)return null;
  const bear=nearestTarget(position,bears,THREAT.turretRange);
  if(!bear)return null;
  state.turretReady=time+THREAT.turretInterval;
  return bear;
}

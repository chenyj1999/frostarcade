export function trimDrops(drops, cap) {
  let excess=drops.length-cap;
  for(let i=0;excess>0&&i<drops.length;){
    const drop=drops[i];
    if(drop.spilled){i++;continue;}
    if(drop.st==='f'&&drop.to)drop.to.res=Math.max(0,drop.to.res-1);
    drops.splice(i,1);
    excess--;
  }
}

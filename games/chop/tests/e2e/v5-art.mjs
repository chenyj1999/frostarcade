import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { withChrome } from './chrome.mjs';

const output=process.env.CHOP_ARTIFACT;
if(!output)throw new Error('Set CHOP_ARTIFACT to the requested local video path.');
await mkdir(dirname(resolve(output)),{recursive:true});

await withChrome(async open=>{
  const page=await open(1280,800,false,{path:'/games/chop/index.html?test=1'});
  try{
    const capture=await page.evaluate(`(async()=>{
      const test=window.__chopTest;
      const fixture={ver:2,simTime:50,stock:100,carry:5,
        steps:['cabin1','workbench','east_forest','turret1','cabin2','north_forest','sawmill'],
        partialPay:{},upgrades:{bag:0,swing:0,move:0,wk:0},tools:{logging:1},
        seenHints:{intro:true,delivery:true},goldenState:{delivered:1,next:500,active:null},
        threatState:{eastTime:25,next:100,wave:1,warned:false,turretReady:100,
          bears:[{x:260,y:30,hp:6,spawn:45,nextAttack:50}]},prefs:{sound:false,music:false,haptics:false,enemies:true}};
      test.seed(38);test.reset({save:fixture});test.teleportPlayer(40,60);test.setInput({x:0,y:0});
      const canvas=document.querySelector('canvas');
      if(!canvas.captureStream||!window.MediaRecorder||!MediaRecorder.isTypeSupported('video/webm;codecs=vp8'))
        throw new Error('Canvas WebM recording unavailable in this Chrome.');
      const stream=canvas.captureStream(24),recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
      const stopped=new Promise(resolve=>recorder.addEventListener('stop',resolve,{once:true}));
      recorder.start();
      for(let frame=0;frame<120;frame++){
        if(frame===35)test.setInput({x:1,y:0});
        if(frame===95)test.setInput({x:0,y:0});
        test.step(1/30);await new Promise(resolve=>setTimeout(resolve,25));
      }
      recorder.stop();await stopped;stream.getTracks().forEach(track=>track.stop());
      const blob=new Blob(chunks,{type:'video/webm'}),bytes=new Uint8Array(await blob.arrayBuffer());
      let binary='';for(let start=0;start<bytes.length;start+=0x8000)binary+=String.fromCharCode(...bytes.subarray(start,start+0x8000));
      const state=test.state();
      return {data:btoa(binary),state:{saw:state.D.saw,playerX:state.P.x,bearX:state.bears[0]?.x,bearDistance:state.bears[0]?.gaitDistance},mime:blob.type,size:blob.size};
    })()`);
    assert.ok(capture.size>20000,`Video too small: ${capture.size}`);
    assert.ok(capture.state.saw,'Sawmill should be completed in the clip fixture.');
    assert.ok(capture.state.playerX>100,'The player should walk across the scene in the clip.');
    assert.ok(capture.state.bearDistance>10,'The bear should walk and turn toward the player.');
    assert.deepEqual(page.errors,[]);
    await writeFile(output,Buffer.from(capture.data,'base64'));
    const screenshot=await page.call('Page.captureScreenshot',{format:'png'});
    await writeFile(resolve(output).replace(/\.webm$/i,'.png'),Buffer.from(screenshot.data,'base64'));
    console.log(`E15 recorded rendered game canvas: ${resolve(output)} (${capture.size} bytes, player x=${capture.state.playerX.toFixed(1)}, bear x=${capture.state.bearX.toFixed(1)})`);
  }finally{await page.close();}
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createAudio } from '../src/audio.js';
import { AUDIO } from '../src/logic/config.js';

function fixture(){
  const gains=[], starts=[];
  let contexts=0;
  const number=()=>({value:0,values:[],setValueAtTime(value){ this.value=value;this.values.push(value); },
    linearRampToValueAtTime(value){ this.values.push(value); },
    exponentialRampToValueAtTime(value){ this.values.push(value); },cancelScheduledValues(){}});
  const node=()=>({frequency:number(),connect(target){return target;},disconnect(){},stop(){},start(){starts.push(this);}});
  const context={currentTime:0,sampleRate:10,state:'running',destination:node(),createOscillator:node,
    createBufferSource:node,createBiquadFilter:node,createGain(){
      const gain={...node(),gain:number()};gains.push(gain.gain);return gain;
    },createBuffer(){return {getChannelData:()=>new Float32Array(20)};},
    suspend(){this.state='suspended';return Promise.resolve();},resume(){this.state='running';return Promise.resolve();}};
  const prefs={sound:true,music:true};
  const audio=createAudio({prefs:()=>prefs,createContext(){contexts++;return context;}});
  return {gains,starts,prefs,audio,context,count:()=>contexts};
}
test('AU1 creating the audio controller does not create a context',()=>{
  const {audio,count}=fixture();
  audio.play('chop');audio.update();
  assert.equal(count(),0);
});
test('AU2 gestures unlock a single context and background track',()=>{
  const {audio,count,starts}=fixture();
  audio.unlock();audio.unlock();
  assert.equal(count(),1);
  assert.equal(starts.filter(source=>source.loop).length,1);
});
test('AU3 each preference independently silences its path',()=>{
  const {audio,prefs,starts,gains,context}=fixture();
  audio.unlock();
  prefs.sound=false;audio.refresh();
  const before=starts.length;
  audio.play('chop');assert.equal(starts.length,before);
  audio.update();assert.equal(starts.length,before+1);
  prefs.music=false;audio.refresh();context.currentTime+=2;
  audio.update();assert.equal(starts.length,before+1);
  assert.ok(gains.slice(0,3).every(gain=>gain.value===0));
});
test('AU4 background track gain limits and hidden playback',()=>{
  const {audio,gains,context}=fixture();
  audio.unlock();
  assert.equal(Math.max(...gains[0].values),AUDIO.musicGain);
  assert.equal(Math.max(...gains[1].values),AUDIO.windGain);
  audio.setHidden(true);assert.equal(context.state,'suspended');
  audio.setHidden(false);assert.equal(context.state,'running');
});

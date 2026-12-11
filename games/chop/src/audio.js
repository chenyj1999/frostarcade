import { AUDIO } from './logic/config.js';
import { createRng } from './logic/rng.js';
import { semitones } from './logic/fx.js';

export function createAudio({ createContext, prefs }) {
  let context, music, wind, sound, noise, nextNote = 0, note = 0, hidden = false;

  function tone(frequency, duration, type, volume, slide = 0, delay = 0, destination) {
    if (!context || hidden) return;
    const at = context.currentTime + delay;
    const source = context.createOscillator(), gain = context.createGain();
    source.type = type;
    source.frequency.setValueAtTime(frequency, at);
    if (slide) source.frequency.linearRampToValueAtTime(Math.max(30, frequency + slide), at + duration);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(gain).connect(destination ?? sound);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(at);
    source.stop(at + duration + .02);
  }

  function noiseSource(filterFrequency, gain) {
    const source = context.createBufferSource(), filter = context.createBiquadFilter();
    source.buffer = noise;
    filter.type = 'lowpass';
    filter.frequency.value = filterFrequency;
    source.connect(filter).connect(gain);
    source.onended = () => { source.disconnect(); filter.disconnect(); };
    return source;
  }

  function refresh() {
    if (!context) return;
    const enabled = prefs().music && !hidden;
    const now = context.currentTime;
    sound.gain.setValueAtTime(prefs().sound && !hidden ? 1 : 0, now);
    for (const [gain, limit] of [[music.gain, AUDIO.musicGain], [wind.gain, AUDIO.windGain]]) {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(enabled ? gain.value : 0, now);
      if (enabled) gain.linearRampToValueAtTime(limit, now + AUDIO.fade);
    }
  }

  function unlock() {
    if (!context) {
      try {
        const next = createContext();
        if (!next) return;
        context = next;
        music = context.createGain();
        wind = context.createGain();
        sound = context.createGain();
        music.gain.value = wind.gain.value = 0;
        music.connect(context.destination);
        wind.connect(context.destination);
        sound.connect(context.destination);
        noise = context.createBuffer(1, context.sampleRate*AUDIO.noiseSeconds, context.sampleRate);
        const rng = createRng(64);
        const samples = noise.getChannelData(0);
        for (let i=0;i<samples.length;i++) samples[i] = rng.float()*2-1;
        const breeze = noiseSource(AUDIO.windFilter, wind);
        breeze.loop = true;
        breeze.start();
        refresh();
      } catch { context = null; return; }
    }
    if (context.state === 'suspended' && !hidden) void context.resume().catch(() => {});
  }

  function update() {
    if (!context || hidden || !prefs().music || context.currentTime < nextNote) return;
    const beat = 60 / AUDIO.bpm;
    tone(AUDIO.base * semitones(AUDIO.notes[note++%AUDIO.notes.length]), beat, 'sine', .64, 0, 0, music);
    nextNote = context.currentTime + beat;
  }

  function play(event, pitch = 0) {
    if (!context || hidden || !prefs().sound) return;
    if (event === 'step') {
      const gain = context.createGain(), now = context.currentTime;
      gain.gain.setValueAtTime(AUDIO.footGain, now);
      gain.gain.exponentialRampToValueAtTime(.0001, now+.09);
      gain.connect(sound);
      const source = noiseSource(AUDIO.footFilter, gain);
      const disconnect = source.onended;
      source.onended = () => { disconnect(); gain.disconnect(); };
      source.start(now);
      source.stop(now+.10);
    } else if (event === 'build' || event === 'buy') {
      const notes = event === 'build' ? AUDIO.chord : AUDIO.chord.slice(1);
      notes.forEach((frequency, index) => tone(frequency,.19,'triangle',.07,0,index*AUDIO.chordSpacing));
    } else if (AUDIO.voices[event]) {
      const [frequency, duration, type, gain, slide] = AUDIO.voices[event];
      tone(frequency * semitones(pitch), duration, type, gain, slide);
    }
  }

  function setHidden(value) {
    hidden = value;
    if (!context) return;
    refresh();
    if (hidden) void context.suspend().catch(() => {});
    else if (context.state === 'suspended') void context.resume().catch(() => {});
  }

  return { unlock, update, play, refresh, setHidden };
}

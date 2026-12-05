// Suono tutto sintetizzato (Web Audio): fruscio della sabbia che scorre sul verme (sale con velocità e carica),
// rombo basso sotto terra, vento (forte in tempesta), boato dell'emersione, crunch metallico, battitori, sirene.
let ctx: AudioContext | null = null;
let master: GainNode;
let noiseBuf: AudioBuffer, brownBuf: AudioBuffer;
let sandGain: GainNode, sandFilter: BiquadFilterNode, rumbleGain: GainNode, windGain: GainNode, windFilter: BiquadFilterNode;
let engineGain: GainNode, engineOsc: OscillatorNode;
let muted = false;

function makeNoise(c: AudioContext, brown: boolean) {
  const len = c.sampleRate * 3;
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return b;
}

function loop(buf: AudioBuffer) {
  const s = ctx!.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.loopStart = Math.random();
  s.start(0, Math.random() * 2);
  return s;
}

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    try {
      (navigator as unknown as { audioSession?: { type: string } }).audioSession!.type = 'playback';
    } catch { /* non iOS */ }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = makeNoise(ctx, false);
    brownBuf = makeNoise(ctx, true);
    // fruscio di sabbia: rumore bianco in passa-banda + leggera modulazione
    sandFilter = ctx.createBiquadFilter();
    sandFilter.type = 'bandpass';
    sandFilter.frequency.value = 900;
    sandFilter.Q.value = 0.7;
    sandGain = ctx.createGain();
    sandGain.gain.value = 0;
    loop(noiseBuf).connect(sandFilter).connect(sandGain).connect(master);
    // rombo: rumore marrone filtrato basso
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    loop(brownBuf).connect(lp).connect(rumbleGain).connect(master);
    // vento
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 1.8;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    loop(noiseBuf).connect(windFilter).connect(windGain).connect(master);
    // motori della mietitrice più vicina
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 48;
    const elp = ctx.createBiquadFilter();
    elp.type = 'lowpass';
    elp.frequency.value = 260;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(elp).connect(engineGain).connect(master);
    engineOsc.start();
    // buffer muto dentro il gesto (iOS)
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050);
    s.connect(ctx.destination);
    s.start();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

export function setMuted(m: boolean) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05);
}

/** Ogni frame: speed 0..1, charge 0..1, under = sotto la sabbia, storm 0..1, engine = vicinanza mietitrice 0..1. */
export function ambience(speed: number, charge: number, under: boolean, air: boolean, storm: number, engine: number, t: number) {
  if (!ctx) return;
  const n = ctx.currentTime;
  const sand = under ? 0.1 + speed * 0.18 + charge * 0.35 : 0.02;
  sandGain.gain.setTargetAtTime(sand * (0.85 + 0.15 * Math.sin(t * 7)), n, 0.08);
  sandFilter.frequency.setTargetAtTime(600 + speed * 900 + charge * 1600, n, 0.1);
  rumbleGain.gain.setTargetAtTime(under ? 0.35 + charge * 0.9 : air ? 0.1 : 0.2, n, 0.1);
  windGain.gain.setTargetAtTime(0.04 + storm * 0.4 + (air ? 0.1 : 0), n, 0.3);
  windFilter.frequency.setTargetAtTime(380 + storm * 500 + Math.sin(t * 0.7) * 120, n, 0.4);
  engineGain.gain.setTargetAtTime(engine * 0.12, n, 0.2);
  engineOsc.frequency.setTargetAtTime(44 + engine * 10 + Math.sin(t * 3) * 1.5, n, 0.2);
}

function burst(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', sweep = 0, brown = false, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const s = ctx.createBufferSource();
  s.buffer = brown ? brownBuf : noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * sweep), t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 2);
  s.stop(t + dur + 0.05);
}

function tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slide = 1, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Il verme esce dalla sabbia: getto di sabbia + boato + ruggito. */
export function sBreach(power: number) {
  burst(1.6, 1800, 0.6, 0.5 * power, 'bandpass', 0.25);
  burst(1.2, 120, 0.7, 0.9 * power, 'lowpass', 0.5, true);
  tone(55, 1.2, 0.5 * power, 'sine', 0.5);
  // ruggito: due seghe stonate in un formante basso
  if (!ctx) return;
  const t = ctx.currentTime;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(420, t);
  f.frequency.linearRampToValueAtTime(260, t + 1.3);
  f.Q.value = 3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.18 * power, t + 0.15);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
  f.connect(g).connect(master);
  for (const d of [0, 7, -5]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70 + d, t);
    o.frequency.linearRampToValueAtTime(52 + d, t + 1.4);
    o.connect(f);
    o.start(t);
    o.stop(t + 1.6);
  }
}
export function sDive(power: number) {
  burst(1.3, 1200, 0.5, 0.45 * power, 'bandpass', 0.3);
  burst(0.9, 90, 0.8, 0.8 * power, 'lowpass', 0.6, true);
}
/** Crunch: metallo che si accartoccia (risonanze) + tonfo. big = mietitrice. */
export function sCrunch(big: boolean) {
  burst(big ? 0.9 : 0.4, big ? 700 : 1400, 6, big ? 0.6 : 0.35, 'bandpass', 0.4);
  burst(big ? 0.7 : 0.3, 2600, 9, 0.2, 'bandpass', 0.6, false, 0.05);
  tone(big ? 90 : 160, big ? 0.6 : 0.25, big ? 0.5 : 0.3, 'triangle', 0.4);
  if (big) for (let i = 0; i < 5; i++) burst(0.25, 900 + Math.random() * 2000, 12, 0.18, 'bandpass', 0.7, false, 0.1 + i * 0.09);
}
export function sGulp() {
  tone(220, 0.12, 0.25, 'sine', 0.5);
  burst(0.15, 500, 2, 0.15, 'lowpass');
}
export function sBoom() {
  burst(1.6, 300, 0.7, 0.9, 'lowpass', 0.2, true);
  burst(0.6, 2000, 0.5, 0.4, 'bandpass', 0.3);
}
export function sRock() {
  burst(0.5, 220, 1, 0.9, 'lowpass', 0.4, true);
  tone(70, 0.4, 0.5, 'square', 0.5);
  burst(0.3, 3000, 3, 0.25, 'bandpass', 0.5);
}
export function sThump(vol: number) {
  if (vol < 0.02) return;
  tone(62, 0.22, 0.6 * vol, 'sine', 0.6);
  burst(0.08, 900, 2, 0.15 * vol, 'bandpass');
}
export function sSiren(vol: number) {
  if (vol < 0.02 || !ctx) return;
  tone(620, 0.35, 0.08 * vol, 'square', 1.35);
  tone(840, 0.35, 0.08 * vol, 'square', 0.75, 0.37);
}
export function sCombo(n: number) {
  const base = 330 * Math.pow(2, Math.min(n, 12) / 12 * 1.5);
  tone(base, 0.18, 0.15, 'triangle');
  tone(base * 1.5, 0.22, 0.1, 'triangle', 1, 0.06);
}
export function sStorm() {
  burst(4, 200, 0.5, 0.5, 'lowpass', 3, true);
  burst(5, 600, 1, 0.3, 'bandpass', 1.5);
}
export function sWarn() {
  tone(220, 0.2, 0.2, 'square');
  tone(180, 0.25, 0.2, 'square', 1, 0.22);
}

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
    loadSamples();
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
  sample('impact-rumble', 0.7 * power);
  if (power > 0.6) sample('explosion', 0.5 * power, 0.85);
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
  sample('quake', 0.45 * power, 1.1);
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
  sample('stomps', 0.6, 1.1);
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

// ---------- colpi pesanti ----------
// Ricetta: un sinusoide sub che crolla di tono in pochi centesimi (il "tum"), un click di rumore per l'attacco
// (il "cl"), una saturazione che lo rende grasso e un'armonica filtrata sopra i 110 Hz, così il basso si sente
// anche dagli altoparlanti dei telefoni. Sotto, la terra che trema: rumore marrone basso e lungo.
let shaper: WaveShaperNode | null = null;
function drive(): WaveShaperNode {
  if (!shaper) {
    shaper = ctx!.createWaveShaper();
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * 3.2) / Math.tanh(3.2); }
    shaper.curve = c;
    shaper.oversample = '4x';
    shaper.connect(master);
  }
  return shaper;
}
/** Un colpo pesante. power ~0..1.5, pitch < 1 = più grave (stadio gigante). */
export function sHeavy(power: number, when = 0, pitch = 1) {
  if (!ctx || power < 0.02) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(150 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(44 * pitch, t + 0.07);
  o.frequency.exponentialRampToValueAtTime(30 * pitch, t + 1.1);
  const g = ctx.createGain();
  const tail = 0.7 + power * 0.6;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(Math.min(1.2, power * 0.95), t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.001, t + tail);
  o.connect(g).connect(drive());
  o.start(t);
  o.stop(t + tail + 0.05);
  // armonica per i piccoli altoparlanti
  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  o2.frequency.setValueAtTime(120 * pitch, t);
  o2.frequency.exponentialRampToValueAtTime(72 * pitch, t + 0.25);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 110;
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0, t);
  g2.gain.linearRampToValueAtTime(power * 0.22, t + 0.006);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  o2.connect(hp).connect(g2).connect(drive());
  o2.start(t);
  o2.stop(t + 0.45);
  burst(0.08, 1100 * pitch, 1.1, 0.45 * power, 'lowpass', 0.4, false, when);
  burst(1.2 + power * 0.8, 170, 0.7, 0.55 * power, 'lowpass', 0.5, true, when);
}
/** "Cl-tum": due colpi ravvicinati, il secondo più grave. */
export function sCltum(power: number, pitch = 1) {
  sHeavy(power, 0, pitch * 1.12);
  sHeavy(power * 0.9, 0.17, pitch * 0.82);
  sample('heavy-impact', 0.35 * power, pitch * 1.05);
  sample('heavy-impact', 0.3 * power, pitch * 0.85, 0.17);
}
// sabbie mobili: bordone sub e sabbia che scivola
let quickGain: GainNode | null = null, quickSand: GainNode | null = null;
export function quicksand(k: number) {
  if (!ctx) return;
  if (!quickGain) {
    quickGain = ctx.createGain();
    quickGain.gain.value = 0;
    for (const f of [31, 46.5]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(quickGain);
      o.start();
    }
    quickGain.connect(drive());
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 380;
    bp.Q.value = 0.6;
    quickSand = ctx.createGain();
    quickSand.gain.value = 0;
    loop(noiseBuf).connect(bp).connect(quickSand).connect(master);
  }
  quickGain.gain.setTargetAtTime(k * 0.55, ctx.currentTime, 0.25);
  quickSand!.gain.setTargetAtTime(k * 0.3, ctx.currentTime, 0.25);
}

// ---------- musica: tamburi tribali generati, che salgono con la carica, la tempesta e le abbuffate ----------
// Re frigio, 92 BPM: drone basso continuo, tamburo grave, tom, sonaglio, battito di mani e un ostinato pizzicato.
const BPM = 92;
const STEP = 60 / BPM / 4; // sedicesimi
const SCALE = [0, 1, 3, 5, 7, 8, 10]; // frigio
const ROOT = 146.83; // Re3
let musicOn = false;
let musGain: GainNode;
let nextT = 0, stepN = 0;
let intensity = 0.2, targetI = 0.2;
let droneF: BiquadFilterNode;
const RIFF = [0, -1, 2, -1, 1, -1, 0, 3, -1, 2, -1, 4, 3, -1, 1, -1];

function drum(t: number, f0: number, f1: number, dur: number, g: number) {
  const o = ctx!.createOscillator();
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
  const gg = ctx!.createGain();
  gg.gain.setValueAtTime(g, t);
  gg.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(gg).connect(musGain);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function hiss(t: number, freq: number, dur: number, g: number, type: BiquadFilterType = 'highpass') {
  const s = ctx!.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx!.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const gg = ctx!.createGain();
  gg.gain.setValueAtTime(g, t);
  gg.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(gg).connect(musGain);
  s.start(t, Math.random() * 2);
  s.stop(t + dur + 0.02);
}
function pluck(t: number, deg: number, g: number) {
  const oct = Math.floor(deg / 7), d = ((deg % 7) + 7) % 7;
  const f = ROOT * Math.pow(2, (SCALE[d] + oct * 12) / 12);
  const o = ctx!.createOscillator();
  o.type = 'triangle';
  o.frequency.value = f;
  const o2 = ctx!.createOscillator();
  o2.type = 'sawtooth';
  o2.frequency.value = f * 1.003;
  const lp = ctx!.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2400, t);
  lp.frequency.exponentialRampToValueAtTime(400, t + 0.3);
  const gg = ctx!.createGain();
  gg.gain.setValueAtTime(g, t);
  gg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  o.connect(lp);
  o2.connect(lp);
  lp.connect(gg).connect(musGain);
  o.start(t); o2.start(t);
  o.stop(t + 0.5); o2.stop(t + 0.5);
}

function schedule() {
  if (!ctx || !musicOn) return;
  intensity += (targetI - intensity) * 0.08;
  const I = intensity;
  while (nextT < ctx.currentTime + 0.12) {
    const t = nextT, s = stepN % 16, bar = Math.floor(stepN / 16);
    // tamburo grave: 1, 3 e una sincope
    if (s === 0 || s === 8 || (s === 11 && I > 0.35)) drum(t, 95, 42, 0.45, 0.55);
    // tom medi che si infittiscono
    if (I > 0.25 && (s === 6 || s === 14)) drum(t, 190, 120, 0.22, 0.22);
    if (I > 0.5 && (s === 3 || s === 10 || s === 13)) drum(t, 260, 170, 0.16, 0.16);
    if (I > 0.75 && s % 2 === 1) drum(t, 330, 220, 0.1, 0.08);
    // sonaglio sugli ottavi (sedicesimi quando sale)
    if (I > 0.3 && (s % 2 === 0 || I > 0.65)) hiss(t, 6000, 0.06, (s % 4 === 2 ? 0.07 : 0.04) * Math.min(1, I * 1.5));
    // battito sul 2 e sul 4
    if (I > 0.55 && (s === 4 || s === 12)) hiss(t, 1400, 0.14, 0.12, 'bandpass');
    // ostinato
    if (I > 0.42 && RIFF[s] >= 0) pluck(t, RIFF[s] + (bar % 4 === 3 ? 2 : 0), 0.05 + 0.04 * I);
    nextT += STEP;
    stepN++;
  }
  droneF.frequency.setTargetAtTime(220 + I * 700, ctx.currentTime, 0.5);
}

export function startMusic() {
  if (!ctx || musicOn) return;
  musicOn = true;
  musGain = ctx.createGain();
  musGain.gain.value = 0.55;
  musGain.connect(master);
  // drone: Re e La gravi, stonati, nel passa-basso che respira
  droneF = ctx.createBiquadFilter();
  droneF.type = 'lowpass';
  droneF.frequency.value = 260;
  droneF.Q.value = 2;
  const dg = ctx.createGain();
  dg.gain.value = 0.05;
  for (const [f, d] of [[73.42, 0], [73.42, 4], [110, -3], [36.71, 0]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = d;
    o.connect(droneF);
    o.start();
  }
  droneF.connect(dg).connect(musGain);
  nextT = ctx.currentTime + 0.1;
  setInterval(schedule, 30);
}

/** 0..1: quanto spinge la musica. */
export function musicIntensity(i: number) {
  targetI = Math.max(0, Math.min(1, i));
}

// campioni registrati (sfx/, licenze in sfx/CREDITS.md), sopra la sintesi
const SAMPLES = ['explosion', 'impact-rumble', 'quake', 'stomps', 'heavy-impact'] as const;
type Sample = (typeof SAMPLES)[number];
const buffers: Partial<Record<Sample, AudioBuffer>> = {};
function loadSamples() {
  for (const n of SAMPLES)
    fetch(`./sfx/${n}.mp3`)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx!.decodeAudioData(b))
      .then((buf) => { buffers[n] = buf; })
      .catch(() => { /* resta la sintesi */ });
}
/** Suona un campione: rate < 1 = più grave e più lento (stadio gigante). */
export function sample(n: Sample, vol: number, rate = 1, when = 0) {
  const buf = buffers[n];
  if (!ctx || !buf || vol < 0.01) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g).connect(master);
  src.start(ctx.currentTime + when);
}

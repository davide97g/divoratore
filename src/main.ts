// Il Divoratore — Giorno 17. Il verme gigante del deserto: nuoti sotto le dune, ti immergi, risali, divori.
// Mondo infinito (riquadri attorno al verme), giorno e notte, tempeste di sabbia, roccia dove non si passa,
// campi di spezia, mietitrici col trasportatore che arriva a salvarle.
// Test: ?bot (gioca da solo), ?touch (comandi del telefono), ?t=0..1 (ora del giorno), ?storm, ?shot, ?seconds=N.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createTerrain, sandUniforms, CHUNK } from './terrain';
import { createFx } from './fx';
import { createWorm } from './worm';
import { createPrey, INFO, type Ent } from './prey';
import { findStart, heightAt, rockAt, setCave } from './world';
import * as A from './audio';
import * as S from './scores';
import { createMissions, levelFor, perksFor, LEVELS, type Perks } from './fun';

const q = new URLSearchParams(location.search);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const hasPad = q.has('touch') || matchMedia('(pointer: coarse)').matches;
const low = hasPad || q.has('low');
const BOT = q.has('bot');
if (hasPad) document.body.classList.add('touch');
const fmt = (n: number) => Math.round(n).toLocaleString('it-IT');

// ---------- render ----------
THREE.ColorManagement.enabled = true;
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = q.has('soft') ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.5, 4000);
const RADIUS = low ? 4 : 5;
const FAR = (RADIUS + 0.3) * CHUNK;
scene.fog = new THREE.Fog(0xe9c49a, 200, FAR);
const fog = scene.fog as THREE.Fog;

const skyU = {
  top: { value: new THREE.Color(0x5d9fd8) },
  hor: { value: new THREE.Color(0xf0d2a8) },
  sunDir: { value: new THREE.Vector3(0.5, 0.5, 0.3) },
  sunCol: { value: new THREE.Color(1, 0.9, 0.7) },
  stars: { value: 0 },
};
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize((modelMatrix * vec4(position, 0.)).xyz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }',
      fragmentShader: /* glsl */ `uniform vec3 top, hor, sunDir, sunCol; uniform float stars; varying vec3 vD;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        void main(){ vec3 d = normalize(vD); float e = clamp(d.y, 0., 1.);
          vec3 c = mix(hor, top, pow(e, .5));
          float s = max(0., dot(d, normalize(sunDir)));
          c += sunCol * (pow(s, 900.) * 6. + pow(s, 60.) * .35 + pow(s, 6.) * .18);
          // due lune
          vec3 m1 = normalize(vec3(-.5, .45, -.6)), m2 = normalize(vec3(-.3, .3, -.75));
          c += vec3(.9, .92, 1.) * (smoothstep(.9994, .9997, dot(d, m1)) * .9 + smoothstep(.9997, .99985, dot(d, m2)) * .6) * stars;
          vec3 g = floor(d * 400.); float st = step(.9985, h(g)) * smoothstep(.0, .25, d.y);
          c += vec3(st) * stars * .9;
          c = mix(c, hor, smoothstep(.06, -.02, d.y));
          gl_FragColor = vec4(c, 1.); }`,
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  camera.add(sky);
  scene.add(camera);
}
const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x9a5e34, 1.0);
const sun = new THREE.DirectionalLight(0xfff0d8, 3.4);
sun.castShadow = true;
const SM = Number(q.get('sm') || (low ? 1024 : 1536));
sun.shadow.mapSize.set(SM, SM);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.6;
{
  const c = sun.shadow.camera;
  c.left = -150; c.right = 150; c.top = 150; c.bottom = -150; c.near = 10; c.far = 700;
}
scene.add(hemi, sun, sun.target);

// ---------- caverna (stadio I) ----------
// Arena rotonda nella roccia, lontana dal deserto di partenza. La volta è un anello a cupola con un'apertura in
// mezzo: da lì scende l'unica luce (un faro dall'alto) e un fascio di pulviscolo.
const CAVE = { x: -9000, z: 7000, r: 230, floor: 0 };
const CEIL = 64, HOLE = 34;
const sm01 = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** Altezza della volta a distanza d dal centro. */
const ceilY = (d: number) => CAVE.floor + CEIL + 8 - 34 * Math.pow(sm01((d - HOLE) / (CAVE.r - HOLE)), 1.4);
const caveGroup = new THREE.Group();
scene.add(caveGroup);
{
  const g = new THREE.RingGeometry(HOLE, CAVE.r + 90, 128, 24);
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z), a = Math.atan2(z, x);
    // bordo dell'apertura frastagliato, pancia della volta irregolare
    const rough = Math.sin(a * 7 + d * 0.05) * 3 + Math.sin(a * 17 - d * 0.11) * 1.6 + Math.sin(d * 0.21) * 1.2;
    const k = d < HOLE + 6 ? (HOLE + 6 - d) / 6 : 0;
    p.setY(i, ceilY(d) + rough - k * 5);
  }
  g.computeVertexNormals();
  const ceil = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a6c55, roughness: 1, side: THREE.DoubleSide }));
  ceil.position.set(CAVE.x, 0, CAVE.z);
  ceil.receiveShadow = true;
  caveGroup.add(ceil);
}
// fascio di luce: cono additivo con strisce lente
const shaftMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `uniform float uTime; varying vec2 vUv;
    void main(){ float st = .55 + .45 * sin(vUv.x * 62.8 + uTime * .35) * sin(vUv.x * 23. - uTime * .2);
      float a = pow(vUv.y, 1.3) * .16 * st + .025 * vUv.y;
      gl_FragColor = vec4(vec3(1., .93, .78) * a, 1.); }`,
});
{
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(HOLE * 0.92, HOLE * 1.55, CEIL + 14, 48, 1, true), shaftMat);
  shaft.position.set(CAVE.x, CAVE.floor + (CEIL + 14) / 2 - 3, CAVE.z);
  caveGroup.add(shaft);
}
const spot = new THREE.SpotLight(0xfff1dc, 9, 0, Math.atan((HOLE * 1.7) / (CEIL + 60)), 0.55, 0);
spot.position.set(CAVE.x, CAVE.floor + CEIL + 60, CAVE.z);
spot.target.position.set(CAVE.x, CAVE.floor, CAVE.z);
spot.castShadow = true;
spot.shadow.mapSize.set(1024, 1024);
spot.shadow.camera.near = 20;
spot.shadow.camera.far = 260;
spot.shadow.bias = -0.0008;
scene.add(spot, spot.target);
// luce rimbalzata dalla sabbia illuminata: scalda pareti e volta
const bounce = new THREE.PointLight(0xffcf98, 70, 0, 1);
bounce.position.set(CAVE.x, CAVE.floor + 10, CAVE.z);
scene.add(bounce);
bounce.visible = false;
caveGroup.visible = false;
spot.visible = false;
// riflessi per i metalli dei mezzi (senza, il metallo viene nero)
const envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.55, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// grading da epica del deserto: il sole toglie il colore (alte luci sbiancate verso l'osso), ombre neutre e fredde,
// poca saturazione, vignetta e grana da pellicola
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.045 }, uVig: { value: 0.75 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVig; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.299, .587, .114));
      c = mix(c, vec3(l) * vec3(1.04, 1., .92), smoothstep(.5, 1., l) * .5);
      c = mix(vec3(l), c, .8);
      c = mix(c, c * vec3(.9, .94, 1.02), (1. - smoothstep(0., .35, l)) * .55);
      c = (c - .5) * 1.07 + .5;
      vec2 d = vUv - .5; c *= 1. - dot(d, d) * uVig;
      float g = fract(sin(dot(floor(gl_FragCoord.xy) + fract(uTime) * 517., vec2(12.9898, 78.233))) * 43758.5453);
      c += (g - .5) * uGrain;
      gl_FragColor = vec4(c, 1.);
    }`,
});
composer.addPass(grade);

let quality = 1;
function resize() {
  const pad = hasPad ? Math.min(180, Math.max(132, innerHeight * 0.18)) : 0;
  document.documentElement.style.setProperty('--pad', pad + 'px');
  const w = innerWidth, h = innerHeight - pad;
  const dpr = Math.min(devicePixelRatio || 1, Math.sqrt(2.1e6 / (w * h)), 2) * quality;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  bloom.resolution.set((w * dpr) / 2, (h * dpr) / 2);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 72 : 58;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// qualità adattiva (come Trash-Me): se i frame rallentano cala la risoluzione
const frameMs: number[] = [];
let qualityAt = 0, calm = 0;
function adaptQuality(ms: number, t: number) {
  if (document.hidden || ms > 250) return;
  frameMs.push(ms);
  if (t - qualityAt < 2000) return;
  qualityAt = t;
  if (frameMs.length < 30) { frameMs.length = 0; return; }
  const sorted = [...frameMs].sort((a, b) => a - b);
  const base = sorted[Math.floor(sorted.length * 0.1)];
  const slow = frameMs.filter((x) => x > base * 1.4 && x > 12).length / frameMs.length;
  frameMs.length = 0;
  if (slow > 0.16 && quality > 0.71) { quality = Math.max(0.7, quality * 0.9); calm = 0; resize(); }
  else if (slow < 0.015 && quality < 1 && ++calm >= 3) { quality = Math.min(1, quality * 1.08); calm = 0; resize(); }
}

// ---------- mondo ----------
const terrain = createTerrain(scene, RADIUS);
const fx = createFx(scene);
const worm = createWorm(scene);
const prey = createPrey(scene, fx, envTex);
const W = worm.s;

// mirino: cerchio sulla sabbia dove uscirà il balzo (arancio mentre scendi, chiaro quando sta risalendo)
const AIM_N = 72;
const aimPos = new Float32Array((AIM_N + 1) * 2 * 3);
const aimGeo = new THREE.BufferGeometry();
aimGeo.setAttribute('position', new THREE.BufferAttribute(aimPos, 3));
{
  const ai: number[] = [];
  for (let i = 0; i < AIM_N; i++) { const a = i * 2; ai.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  aimGeo.setIndex(ai);
}
const aimMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
const aimRing = new THREE.Mesh(aimGeo, aimMat);
aimRing.frustumCulled = false;
aimRing.renderOrder = 5;
scene.add(aimRing);
let aimK = 0;
function updateAim(dt: number, t: number) {
  const want = mode === 'play' && W.aimOn ? 1 : 0;
  aimK += (want - aimK) * Math.min(1, dt * 8);
  aimRing.visible = aimK > 0.02;
  if (!aimRing.visible) return;
  const r = W.R * 1.3 * perks.reach * (1 + 0.05 * Math.sin(t * (W.rising ? 14 : 7)));
  const w = 1 + W.R * 0.1;
  for (let i = 0; i <= AIM_N; i++) {
    const a = (i / AIM_N) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    for (let k = 0; k < 2; k++) {
      const rr = r + (k ? w : -w);
      const x = W.aim.x + c * rr, z = W.aim.z + sn * rr;
      const o = (i * 2 + k) * 3;
      aimPos[o] = x; aimPos[o + 1] = heightAt(x, z) + 1.5; aimPos[o + 2] = z;
    }
  }
  aimGeo.attributes.position.needsUpdate = true;
  aimMat.color.setHex(W.rising ? 0xfff0c8 : 0xff7a2a);
  aimMat.opacity = 0.85 * aimK;
}

// ---------- stato ----------
type Mode = 'title' | 'play' | 'dying' | 'over';
let mode: Mode = 'title';
let score = 0, best = Number(localStorage.getItem('divoratore-best') || 0);
let hunger = 100, elapsed = 0, bestCombo = 0, eatenTotal = 0, harvesters = 0;
let combo = 0, breachPts = 0;
let dayT = q.has('t') ? Number(q.get('t')) : 0.3; // 0 = mezzanotte, 0.25 alba, 0.5 mezzogiorno, 0.75 tramonto
const DAY_LEN = 240;
let storm = 0, stormPhase: 'calm' | 'rise' | 'full' | 'fall' = 'calm', stormT = q.has('storm') ? 0 : 75 + Math.random() * 30;
const wind = new THREE.Vector2(0.8, 0.6).normalize();
let shake = 0, fovKick = 0, deadT = 0;
let cause = '';
const missions = createMissions();
let xp = 0, level = 1, perks: Perks = perksFor(1);
let timeScale = 1, slowT = 0, goldenT = 80;
let tut = localStorage.getItem('divoratore-tut') === '1' || BOT ? -1 : 0; // passo del tutorial, -1 = fatto
let headK = 0;
// stadi: 1 caverna (cucciolo), 2 deserto libero, 3 gigante delle sabbie mobili
let stage = 2;
const START_STAGE = Math.min(3, Math.max(1, Number(q.get('stage') || 1)));
const CAVE_GOAL = 18, STAGE3_XP = 40;
let caveEaten = 0, cltT = 0, quickWasOn = false;
const sinkMap = new Map<Ent, number>();
const STAGE_K = [0.4, 0.75, 1.15], STAGE_PITCH = [1.45, 1, 0.7];
function applyPerks() {
  perks = perksFor(level);
  W.jumpK = perks.jump;
  W.speedK = perks.speed;
  W.chargeK = perks.charge;
}
function vibrate(ms: number | number[]) {
  try { navigator.vibrate?.(ms); } catch { /* niente */ }
}

/** Accende la caverna o il deserto (mondo, prede, luci) per lo stadio corrente. */
function setupWorld() {
  const inCave = stage === 1;
  setCave(inCave ? CAVE : null);
  prey.setArena(inCave ? CAVE : null);
  prey.setDense(stage === 3 ? 1 : 0);
  caveGroup.visible = spot.visible = bounce.visible = inCave;
  sun.castShadow = !inCave;
  terrain.reset();
  W.quick.k = 0;
  sinkMap.clear();
}
function resetGame(startStage = 1) {
  prey.clear();
  stage = startStage;
  caveEaten = q.has('grown') ? CAVE_GOAL : 0;
  setupWorld();
  worm.setStage(stage, true);
  W.growK = stage === 1 ? Math.min(1, caveEaten / CAVE_GOAL) : 1;
  const st = stage === 1 ? { x: CAVE.x + 70, z: CAVE.z + 20 } : findStart();
  worm.reset(st.x, st.z, Math.random() * 6.28);
  if (stage === 1) dayT = 0.45;
  score = 0; hunger = 100; elapsed = 0; bestCombo = 0; eatenTotal = 0; harvesters = 0; combo = 0; breachPts = 0;
  xp = 0; level = 1; applyPerks(); missions.reset(); goldenT = q.has('golden') ? 3 : 80; timeScale = 1; slowT = 0;
  stormPhase = 'calm'; storm = 0; stormT = q.has('storm') ? 0 : 75 + Math.random() * 30;
  terrain.update(W.pos.x, W.pos.z, 0);
  camPos.set(W.pos.x - Math.sin(W.yaw) * 60, W.pos.y + 50, W.pos.z - Math.cos(W.yaw) * 60);
  // qualche preda vicina per cominciare subito
  if (stage > 1) startPrey();
}
function startPrey() {
  prey.spawnHarvester(W.pos.x, W.pos.z, 120, 260);
  prey.spawnConvoy(W.pos.x, W.pos.z, 90, 180);
  prey.spawnWalkers(W.pos.x, W.pos.z, 70, 140);
}
function flash() {
  const f = $('flash');
  f.classList.remove('on');
  void f.offsetWidth;
  f.classList.add('on');
}
/** Stadio I -> II: il cucciolo esce dall'apertura della volta e si ritrova nel deserto. */
function exitCave() {
  flash();
  A.sCltum(1.3, 1.1);
  A.sample('explosion', 0.7);
  vibrate([80, 40, 200]);
  stage = 2;
  prey.clear();
  setupWorld();
  worm.setStage(2, true);
  W.growK = 1;
  const st = findStart();
  const yaw = W.yaw;
  worm.reset(st.x, st.z, yaw);
  terrain.update(W.pos.x, W.pos.z, 0);
  // esce dalla sabbia ancora in volo
  W.pos.y = heightAt(W.pos.x, W.pos.z) + 2;
  W.air = true;
  W.vy = 26;
  W.peak = W.pos.y;
  camPos.set(W.pos.x - Math.sin(yaw) * 120, W.pos.y + 60, W.pos.z - Math.cos(yaw) * 120);
  hunger = 100;
  missions.reset();
  goldenT = 80;
  stormT = 75 + Math.random() * 30;
  dayT = 0.36;
  startPrey();
  banner('Il deserto', 'sei libero · caccia le mietitrici');
}
/** Stadio II -> III: il Divoratore diventa gigante. */
function becomeGiant() {
  stage = 3;
  worm.setStage(3);
  prey.setDense(1);
  flash();
  A.sCltum(1.6, 0.6);
  A.sample('explosion', 0.9, 0.6);
  A.sample('stomps', 0.8, 0.7, 0.3);
  A.sHeavy(1.2, 0.5, 0.55);
  shake = Math.max(shake, 2.2);
  vibrate([100, 50, 100, 50, 260]);
  slow(1.2);
  banner('Il Divoratore gigante', 'tieni giù a lungo: sabbie mobili');
}

// ---------- input ----------
const keys = new Set<string>();
let steerTouch = 0, holdTouch = false;
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if ((e.code === 'Enter' || e.code === 'Space') && (mode === 'title' || (mode === 'over' && deadT > 1.6))) start();
  if (e.code === 'KeyM') toggleMute();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

if (hasPad) {
  $('pad').hidden = false;
  const steer = $('steer'), knob = $('knob'), btn = $('emergi');
  let sid = -1;
  const setSteer = (cx: number) => {
    const r = steer.getBoundingClientRect();
    let v = ((cx - r.left) / r.width) * 2 - 1;
    v = Math.max(-1, Math.min(1, v * 1.25));
    steerTouch = Math.abs(v) < 0.12 ? 0 : v;
    knob.style.transform = `translateX(${v * (r.width / 2 - 36)}px)`;
  };
  steer.addEventListener('pointerdown', (e) => { sid = e.pointerId; steer.setPointerCapture(sid); setSteer(e.clientX); A.unlockAudio(); });
  steer.addEventListener('pointermove', (e) => { if (e.pointerId === sid) setSteer(e.clientX); });
  const endS = (e: PointerEvent) => { if (e.pointerId !== sid) return; sid = -1; steerTouch = 0; knob.style.transform = ''; };
  steer.addEventListener('pointerup', endS);
  steer.addEventListener('pointercancel', endS);
  btn.addEventListener('pointerdown', (e) => { btn.setPointerCapture(e.pointerId); holdTouch = true; btn.classList.add('on'); A.unlockAudio(); e.preventDefault(); });
  const endB = () => { holdTouch = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerup', endB);
  btn.addEventListener('pointercancel', endB);
  $('keys').innerHTML = '<b>Cursore</b><span>trascina a sinistra e a destra per girare</span><b>IMMERGI</b><span>tieni per scendere, lascia per risalire: esci nel cerchio</span>';
}
addEventListener('pointerdown', () => A.unlockAudio(), { capture: true });

let muted = localStorage.getItem('divoratore-mute') === '1';
function toggleMute() {
  muted = !muted;
  localStorage.setItem('divoratore-mute', muted ? '1' : '0');
  A.setMuted(muted);
  $('mute').textContent = muted ? '🔇' : '🔊';
}
A.setMuted(muted);
$('mute').textContent = muted ? '🔇' : '🔊';
$('mute').addEventListener('click', toggleMute);

// ---------- UI ----------
function pop(text: string, cls = '') {
  const el = document.createElement('div');
  el.className = 'pop ' + cls;
  el.textContent = text;
  const box = $('pops');
  box.appendChild(el);
  while (box.children.length > 4) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), 1450);
}
function banner(t: string, s: string) {
  const b = $('banner');
  $('bt').textContent = t;
  $('bs').textContent = s;
  $('bs').hidden = !s;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
}

function boardHtml(b: S.Board | null, small: boolean): string {
  if (!b || !b.rows.length) return small ? '' : '<div class="rules">Classifica non raggiungibile.</div>';
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const nm = (r: { tag: string; name: string | null }) => esc(S.displayName(r));
  const r = b.rows;
  const step = (row: S.Row | undefined, cls: string, n: number) =>
    row ? `<div class="st ${cls}${row.me ? ' me' : ''}">${n === 1 ? '<div class="crown">👑</div>' : ''}<div class="nm">${nm(row)}</div><div class="pt">${fmt(row.score)}</div><div class="blk">${n}</div></div>` : '<div class="st"></div>';
  let h = `<h3>Classifica</h3><div class="podium">${step(r[1], 'p2', 2)}${step(r[0], 'p1', 1)}${step(r[2], 'p3', 3)}</div>`;
  const rest = r.slice(3, small ? 5 : 8);
  if (rest.length || (!small && b.me)) {
    h += '<div class="rows">';
    for (const row of rest) h += `<div class="r${row.me ? ' me' : ''}"><span>${row.rank}°</span><span class="n">${nm(row)}</span><span>${fmt(row.score)}</span></div>`;
    if (!small && b.me && b.me.rank && !r.slice(0, 8).some((x) => x.me))
      h += `<div class="gap">···</div><div class="r me"><span>${b.me.rank}°</span><span class="n">${nm(b.me)}</span><span>${fmt(b.me.score)}</span></div>`;
    h += '</div>';
  }
  if (!small && b.me) {
    if (b.me.rank === 1) h += '<div class="nextup">Sei in testa!</div>';
    else if (b.next) h += `<div class="nextup">+${fmt(b.next.score - b.me.score + 1)} punti e superi "${nm(b.next)}" (${b.next.rank}°)</div>`;
  }
  return h;
}

const nickIn = $<HTMLInputElement>('nick');
nickIn.value = S.player().nick || '';
nickIn.addEventListener('change', () => S.setNick(nickIn.value));
nickIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { S.setNick(nickIn.value); nickIn.blur(); } });
S.board(10).then((b) => ($('tboard').innerHTML = boardHtml(b, true)));

function start() {
  A.unlockAudio();
  A.startMusic();
  if (nickIn.value.trim() !== (S.player().nick || '')) S.setNick(nickIn.value);
  $('title').hidden = true;
  $('over').hidden = true;
  $('hud').hidden = false;
  $('radar').hidden = false;
  $('help').hidden = hasPad;
  resetGame(START_STAGE);
  mode = 'play';
  canvas.focus();
  if (stage === 1) banner('Il Divoratore', 'si sveglia nella caverna · mangia, cresci, esci nella luce');
  else banner('Il Divoratore', 'si sveglia');
  if (tut === 0) setTimeout(() => tutorial(0), 1800);
}
$('play').addEventListener('click', start);
$('again').addEventListener('click', start);

function slow(sec: number) {
  timeScale = 0.25;
  slowT = sec;
  fovKick = 14;
}
function win(reward: number, text: string) {
  score += reward;
  hunger = Math.min(100, hunger + 15);
  pop(`✔ ${text}  +${fmt(reward)}`, 'spice');
  A.sCombo(10);
}
// tutorial: tre passi, una volta sola (poi localStorage)
const TUT = [
  { t: 'Tieni premuto', s: (hasPad ? 'IMMERGI' : 'Spazio') + ': il Divoratore scende in profondità' },
  { t: 'Lascia e mira!', s: 'risale con calma ed esce nel cerchio: più giù, più alto' },
  { t: 'Le prede sono sul radar', s: 'mangiale per crescere' },
];
function tutorial(stepN: number) {
  if (tut < 0 || mode !== 'play') return;
  tut = stepN;
  if (stepN >= TUT.length) {
    tut = -1;
    localStorage.setItem('divoratore-tut', '1');
    $('tut').hidden = true;
    return;
  }
  $('tutt').textContent = TUT[stepN].t;
  $('tuts').textContent = TUT[stepN].s;
  $('tut').hidden = false;
}

function gameOver(why: string) {
  if (mode !== 'play') return;
  mode = 'dying';
  deadT = 0;
  cause = why;
  A.sWarn();
}
async function showOver() {
  mode = 'over';
  const rec = score > best;
  if (rec) { best = score; localStorage.setItem('divoratore-best', String(best)); }
  $('ocause').textContent = cause;
  $('ofinal').textContent = fmt(score);
  $('orec').textContent = rec && score > 0 ? 'Nuovo record!' : `Record: ${fmt(best)}`;
  $('ostats').innerHTML = `<span>Divorati <b>${eatenTotal}</b></span><span>Mietitrici <b>${harvesters}</b></span><span>Boccone max <b>×${bestCombo}</b></span><span>Livello <b>${level}</b></span><span>Tempo <b>${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}</b></span>`;
  $('oboard').innerHTML = '<div class="rules">Classifica…</div>';
  $('over').hidden = false;
  $('hud').hidden = true;
  $('radar').hidden = true;
  $('help').hidden = true;
  if (score > 0 && !BOT) await S.submit(Math.round(score), Math.round(elapsed), bestCombo);
  const b = await S.board(10);
  $('oboard').innerHTML = boardHtml(b, false);
  S.board(10).then((bb) => ($('tboard').innerHTML = boardHtml(bb, true)));
}

// ---------- giorno, notte, tempesta ----------
const C = (h: number) => new THREE.Color(h);
const KEYS = [
  // t, cielo alto, orizzonte, sole, intensità sole, emisfero, nebbia
  { t: 0.0, top: C(0x0a0e16), hor: C(0x2a2c33), sun: C(0xaab8d0), si: 0.55, hi: 0.35, fog: C(0x25272d) },
  { t: 0.22, top: C(0x262c3e), hor: C(0x8a6e62), sun: C(0xffaa78), si: 0.8, hi: 0.45, fog: C(0x6a5a52) },
  { t: 0.28, top: C(0x7d8ea2), hor: C(0xf0c49a), sun: C(0xffc896), si: 2.6, hi: 0.8, fog: C(0xe2bd94) },
  { t: 0.42, top: C(0x93a3b2), hor: C(0xeadcc4), sun: C(0xfff6e8), si: 3.2, hi: 0.85, fog: C(0xdcc8a6) },
  { t: 0.6, top: C(0x96a4b0), hor: C(0xe8d8bc), sun: C(0xfff4e4), si: 3.2, hi: 0.85, fog: C(0xdac39e) },
  { t: 0.72, top: C(0x6a7286), hor: C(0xe8945a), sun: C(0xffa060), si: 2.4, hi: 0.75, fog: C(0xd8905e) },
  { t: 0.79, top: C(0x2a2c40), hor: C(0x8a4e40), sun: C(0xff7a48), si: 0.9, hi: 0.5, fog: C(0x5a3e38) },
  { t: 1.0, top: C(0x0a0e16), hor: C(0x2a2c33), sun: C(0xaab8d0), si: 0.55, hi: 0.35, fog: C(0x25272d) },
];
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color(), stormCol = new THREE.Color(0xb57a48), stormSky = new THREE.Color(0xa8703f);
const sunDir = new THREE.Vector3();
let nightK = 0;
function applyDay() {
  let i = 0;
  while (i < KEYS.length - 2 && dayT > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const k = THREE.MathUtils.smoothstep(dayT, a.t, b.t);
  const lerp = (x: number, y: number) => x + (y - x) * k;
  // il sole gira; di notte la luce viene dalle lune (dall'altra parte)
  const ang = (dayT - 0.25) * Math.PI * 2;
  const el = Math.sin(ang);
  if (el > -0.05) sunDir.set(Math.cos(ang) * 0.8, Math.max(0.12, el), 0.45).normalize();
  else sunDir.set(-0.5, 0.55, -0.6).normalize();
  nightK = THREE.MathUtils.clamp(1 - (el + 0.1) / 0.3, 0, 1);
  skyU.top.value.copy(a.top).lerp(b.top, k).lerp(stormSky, storm * 0.85);
  skyU.hor.value.copy(a.hor).lerp(b.hor, k).lerp(stormCol, storm * 0.9);
  skyU.sunCol.value.copy(a.sun).lerp(b.sun, k).multiplyScalar((1 - storm * 0.9) * (1 - nightK * 0.85));
  skyU.sunDir.value.copy(sunDir);
  skyU.stars.value = nightK * (1 - storm);
  sun.color.copy(a.sun).lerp(b.sun, k);
  sun.intensity = lerp(a.si, b.si) * (1 - storm * 0.65);
  hemi.intensity = lerp(a.hi, b.hi) * 0.7 * (1 + storm * 0.3);
  tmpC.copy(a.fog).lerp(b.fog, k);
  tmpC2.copy(stormCol).multiplyScalar(0.5 + 0.5 * (1 - nightK));
  fog.color.copy(tmpC).lerp(tmpC2, storm);
  fog.near = THREE.MathUtils.lerp(340, 10, storm);
  fog.far = THREE.MathUtils.lerp(FAR, 230, storm);
  sandUniforms.uSunDir.value.copy(sunDir);
  sandUniforms.uStorm.value = storm;
  renderer.toneMappingExposure = 0.92 + nightK * 0.35;
  prey.setNight(nightK);
  // HUD orologio
  const names: [number, string][] = [[0.2, 'Notte'], [0.3, 'Alba'], [0.45, 'Mattina'], [0.56, 'Sole a picco'], [0.7, 'Pomeriggio'], [0.8, 'Tramonto'], [1.01, 'Notte']];
  const nm = names.find(([t]) => dayT < t)![1];
  $('clock').textContent = nm;
  $('sunic').className = 'ic' + (nightK > 0.5 ? ' moon' : '');
  $('clockb').textContent = nightK > 0.5 ? 'punti ×1,5' : nm === 'Sole a picco' ? 'prede più lente' : '';
  if (stage === 1) {
    // dentro la roccia: buio caldo, l'unica luce scende dall'apertura
    sun.intensity = 0.05;
    hemi.intensity = 0.75;
    fog.color.setHex(0x2e2016);
    fog.near = 90;
    fog.far = 900;
    renderer.toneMappingExposure = 1.2;
    $('clock').textContent = 'Caverna';
    $('clockb').textContent = '';
    $('sunic').className = 'ic moon';
  }
}

function multiplier() {
  return (nightK > 0.5 ? 1.5 : 1) * (storm > 0.6 ? 2 : 1);
}

function updateStorm(dt: number) {
  stormT -= dt;
  if (stormPhase === 'calm' && stormT <= 0) {
    stormPhase = 'rise';
    stormT = 7;
    const a = Math.random() * Math.PI * 2;
    wind.set(Math.cos(a), Math.sin(a));
    banner('Tempesta di sabbia!', 'le prede si fermano · punti ×2');
    A.sStorm();
  } else if (stormPhase === 'rise') {
    storm = Math.min(1, storm + dt / 7);
    if (stormT <= 0) { stormPhase = 'full'; stormT = 28; }
  } else if (stormPhase === 'full') {
    storm = 1;
    if (stormT <= 0) { stormPhase = 'fall'; stormT = 7; }
  } else if (stormPhase === 'fall') {
    storm = Math.max(0, storm - dt / 7);
    if (stormT <= 0) { stormPhase = 'calm'; storm = 0; stormT = 80 + Math.random() * 40; }
  }
  const ev = $('event');
  if (stormPhase !== 'calm') {
    ev.hidden = false;
    ev.className = 'chip event storm';
    ev.textContent = stormPhase === 'fall' ? 'La tempesta passa' : `Tempesta ${Math.ceil(stormPhase === 'full' ? stormT : stormT + 28)} s`;
  } else if (stormT < 10 && mode === 'play') {
    ev.hidden = false;
    ev.className = 'chip event';
    ev.textContent = `Tempesta tra ${Math.ceil(stormT)} s`;
  } else ev.hidden = true;
}

// ---------- mangiare ----------
const hv = new THREE.Vector3();
function tryEat() {
  if (!W.air || W.mouth < 0.45) return;
  const reach = W.R * (stage === 1 ? 1.9 : 1.3) * perks.reach;
  for (const e of [...prey.ents]) {
    if (e.state === 'gone' || e.state === 'eaten') continue;
    const inf = INFO[e.kind];
    // centro della preda: a metà altezza
    const cy = e.y + (e.kind === 'harvester' ? 7 : e.kind === 'truck' ? 2.5 : e.kind === 'carrier' ? 0 : e.kind === 'drone' ? 0 : 1);
    hv.set(e.x - W.pos.x, cy - W.pos.y, e.z - W.pos.z);
    // un po' davanti alla bocca
    const fwd = hv.dot(W.dir);
    if (fwd < -W.R * 1.2) continue;
    if (hv.length() < reach + inf.radius) eat(e, cy);
  }
}

function eat(e: Ent, cy: number) {
  const inf = INFO[e.kind];
  e.state = 'eaten';
  if (e.kind === 'mine') {
    // carica sonica in bocca: esplode
    fx.explosion(e.x, cy, e.z, 1.6);
    fx.sandBurst(e.x, e.z, 1);
    A.sBoom();
    A.sRock();
    hunger += inf.food;
    W.stun = 1.2;
    shake = Math.max(shake, 1.8);
    vibrate([80, 40, 120]);
    pop('CARICA SONICA! −22', 'bad');
    prey.remove(e);
    return;
  }
  combo++;
  eatenTotal++;
  const mult = (1 + 0.5 * (combo - 1)) * multiplier();
  const pts = inf.pts * mult * (e.golden ? 3 : 1);
  score += pts;
  breachPts += pts;
  hunger = Math.min(100, hunger + inf.food);
  worm.grow(inf.mass);
  bestCombo = Math.max(bestCombo, combo);
  if (e.kind === 'harvester') {
    harvesters++;
    fx.spiceCloud(e.x, cy, e.z, 1.6);
    fx.explosion(e.x, cy, e.z, 1.4);
    A.sCrunch(true);
    A.sBoom();
    shake = Math.max(shake, 1.4);
    pop(e.golden ? 'MIETITRICE D\'ORO!' : 'MIETITRICE DIVORATA!', 'spice');
    slow(0.85);
    // se era appesa, il trasportatore se ne va da solo
  } else if (e.kind === 'carrier') {
    fx.explosion(e.x, cy, e.z, 2);
    A.sCrunch(true);
    A.sBoom();
    shake = Math.max(shake, 1.6);
    pop('TRASPORTATORE IN BOCCA!', 'spice');
    slow(0.85);
    if (e.target && e.target.state === 'lift') e.target.carrier = e;
  } else if (e.kind === 'truck' || e.kind === 'drone') {
    fx.explosion(e.x, cy, e.z, 0.7);
    A.sCrunch(false);
    shake = Math.max(shake, 0.6);
  } else {
    A.sGulp();
  }
  if (combo >= 2) A.sCombo(combo);
  pop(`+${fmt(pts)}${combo >= 2 ? `  ×${(1 + 0.5 * (combo - 1)).toLocaleString('it-IT')}` : ''}`, 'small');
  vibrate(e.kind === 'harvester' || e.kind === 'carrier' ? [60, 30, 140] : 30);
  if (stage === 1) {
    caveEaten++;
    W.growK = Math.min(1, caveEaten / CAVE_GOAL);
    if (caveEaten === CAVE_GOAL) banner('Sei cresciuto', 'emergi nel fascio di luce al centro');
  }
  // livelli
  xp += inf.mass + (e.kind === 'walker' ? 0.25 : 0);
  if (stage === 2 && xp >= STAGE3_XP) becomeGiant();
  const nl = levelFor(xp);
  if (nl > level) {
    level = nl;
    applyPerks();
    banner(`Livello ${level}`, LEVELS[level - 1].perk);
    A.sCombo(8);
  }
  // obiettivi
  if (stage > 1) for (const m of missions.eat({ kind: e.kind, combo, night: nightK > 0.5, storm: storm > 0.6, golden: !!e.golden }, { peak: W.peak - heightAt(W.pos.x, W.pos.z), airCombo: combo })) win(m.def.reward, m.def.text(m.def.n));
  if (tut === 2) tutorial(3);
  prey.remove(e);
}

// ---------- stadi: caverna, gigante ----------
function stageStep(dt: number) {
  if (stage === 1) {
    shaftMat.uniforms.uTime.value = simT;
    // pulviscolo nel fascio
    if (Math.random() < 0.5) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * HOLE * 1.2;
      fx.mote(CAVE.x + Math.cos(a) * r, CAVE.floor + 4 + Math.random() * CEIL, CAVE.z + Math.sin(a) * r);
    }
    // le prede restano dentro l'arena
    for (const e of prey.ents) {
      const dx = e.x - CAVE.x, dz = e.z - CAVE.z, d = Math.hypot(dx, dz), lim = CAVE.r - 50;
      if (d > lim) { e.x = CAVE.x + (dx / d) * lim; e.z = CAVE.z + (dz / d) * lim; e.yaw = Math.atan2(-dx, -dz); }
    }
    // la volta: il cucciolo ci sbatte contro, tranne sotto l'apertura
    const dC = Math.hypot(W.pos.x - CAVE.x, W.pos.z - CAVE.z);
    if (W.air && mode === 'play') {
      if (dC < HOLE - W.R * 0.3 && W.pos.y > CAVE.floor + CEIL - 2) exitCave();
      else if (dC >= HOLE - W.R * 0.3 && W.pos.y > ceilY(dC) - W.R * 1.1 && W.vy > 0) {
        W.vy = -Math.abs(W.vy) * 0.25;
        W.pos.y = ceilY(dC) - W.R * 1.1;
        shake = Math.max(shake, 1);
        A.sRock();
        A.sHeavy(0.5, 0, 1.3);
        vibrate(60);
        for (let i = 0; i < 10; i++) fx.dust(W.pos.x + (Math.random() - 0.5) * 20, W.pos.y + W.R, W.pos.z + (Math.random() - 0.5) * 20, 1.4, 0x7a5d46);
        pop('LA VOLTA!', 'bad');
      }
    }
  }
  // stadio III: tieni giù a lungo e la sabbia sopra di te diventa un imbuto che inghiotte tutto
  const Q = W.quick;
  const want = stage === 3 && (mode === 'play' || mode === 'title') && !W.air && !W.rising && W.charge > 0.3 ? Math.min(1, 0.35 + (W.charge - 0.3) * 1.4) : 0;
  Q.k += (want - Q.k) * Math.min(1, dt * (want > Q.k ? 0.7 : 1.4));
  if (Q.k < 0.01) {
    Q.k = 0;
    Q.x = W.pos.x; Q.z = W.pos.z;
    if (quickWasOn) { quickWasOn = false; combo = 0; sinkMap.clear(); }
    A.quicksand(0);
    return;
  }
  if (!quickWasOn) A.sample('quake', 0.8, 0.6);
  quickWasOn = true;
  Q.x += (W.pos.x - Q.x) * Math.min(1, dt * 1.2);
  Q.z += (W.pos.z - Q.z) * Math.min(1, dt * 1.2);
  Q.r = 70 + 70 * W.charge;
  fx.vortex(Q.x, Q.z, Q.r, Q.k);
  A.quicksand(Q.k);
  shake = Math.max(shake, Q.k * 0.3);
  for (const e of [...prey.ents]) {
    if (e.kind === 'carrier' || e.kind === 'drone' || e.state === 'lift' || e.state === 'gone' || e.state === 'eaten') continue;
    const dx = Q.x - e.x, dz = Q.z - e.z, d = Math.hypot(dx, dz);
    if (d > Q.r * 1.05 || d < 1e-3) continue;
    if (e.state === 'idle') prey.alert(e);
    const near = 1 - d / Q.r;
    const pull = (5 + 26 * Q.k * near) * dt;
    // scivola verso il centro girando
    e.x += (dx / d) * pull + (-dz / d) * pull * 0.6;
    e.z += (dz / d) * pull + (dx / d) * pull * 0.6;
    const sink = (sinkMap.get(e) ?? 0) + dt * Q.k * (0.4 + near * 3);
    sinkMap.set(e, sink);
    e.y = heightAt(e.x, e.z) - 22 * Q.k * Math.exp(-(d * d) / (Q.r * Q.r * 0.18)) - sink;
    e.g.position.set(e.x, e.y, e.z);
    if (d < Q.r * 0.16 || sink > 7) {
      sinkMap.delete(e);
      if (mode === 'play') {
        fx.sandBurst(e.x, e.z, 0.6);
        A.sHeavy(0.35, 0, 0.8);
        eat(e, e.y);
        if (combo === 1) pop('INGHIOTTITO DAL BASSO!', 'spice');
      } else prey.remove(e);
    }
  }
}

// ---------- camera ----------
let camSide = 0.25;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmpV = new THREE.Vector3();
function updateCamera(dt: number, t: number) {
  const fx_ = Math.sin(W.yaw), fz_ = Math.cos(W.yaw);
  // camera un po' di lato (tre quarti): si vede il corpo, non solo la nuca
  camSide += ((W.air ? 0.5 : 0.25) - camSide) * Math.min(1, dt * 1.5);
  const bx_ = Math.sin(W.yaw - camSide), bz_ = Math.cos(W.yaw - camSide);
  const g = heightAt(W.pos.x, W.pos.z);
  const portrait = camera.aspect < 0.8;
  const big = Math.pow(W.R / 9, 0.72);
  let dist = (portrait ? 150 : 124) * big, height = (portrait ? 70 : 52) * big;
  const up_ = Math.max(0, W.pos.y - g);
  if (W.air) { dist += 20 + up_ * 0.45; height += up_ * 0.35; }
  // giù in profondità la camera si alza un po': si vede dove andrai a uscire
  else if (W.aimOn) { dist += 18 * W.charge; height += 22 * W.charge; }
  if (mode === 'title') { dist = 140; height = 55; }
  const cm = Number(q.get('camd') || 1);
  dist *= cm; height *= cm;
  const baseY = Math.max(g, W.pos.y);
  tmpV.set(W.pos.x - bx_ * dist, baseY + height, W.pos.z - bz_ * dist);
  // mai sotto il terreno
  const gc = heightAt(tmpV.x, tmpV.z);
  tmpV.y = Math.max(tmpV.y, gc + 6);
  if (stage === 1 && mode !== 'title') {
    const dx = tmpV.x - CAVE.x, dz = tmpV.z - CAVE.z, d = Math.hypot(dx, dz), lim = CAVE.r - 55;
    if (d > lim) { tmpV.x = CAVE.x + (dx / d) * lim; tmpV.z = CAVE.z + (dz / d) * lim; }
    tmpV.y = Math.min(Math.max(tmpV.y, heightAt(tmpV.x, tmpV.z) + 6), ceilY(Math.min(d, lim)) - 7);
  }
  if (mode === 'title') {
    const a = t * 0.08;
    tmpV.set(W.pos.x + Math.sin(a) * 170, g + 70, W.pos.z + Math.cos(a) * 170);
    tmpV.y = Math.max(tmpV.y, heightAt(tmpV.x, tmpV.z) + 10);
  }
  const k = 1 - Math.exp(-dt * (W.air ? 3.5 : 5));
  camPos.lerp(tmpV, k);
  // mai dentro il corpo: se un anello fuori dalla sabbia è troppo vicino, la camera si sposta via
  worm.exposed(2, (x, y, z, r) => {
    const dx = camPos.x - x, dy = camPos.y - y, dz = camPos.z - z, d = Math.hypot(dx, dy, dz), need = r * 1.8 + 10;
    if (d < need && d > 1e-3) { const f = (need - d) / d; camPos.x += dx * f; camPos.y += dy * f; camPos.z += dz * f; }
  });
  const lookY = W.air ? W.pos.y * 0.6 + g * 0.4 + 6 : g + 6;
  const ahead = W.aimOn ? 16 + Math.hypot(W.aim.x - W.pos.x, W.aim.z - W.pos.z) * 0.4 : 24;
  tmpV.set(W.pos.x + fx_ * ahead, lookY, W.pos.z + fz_ * ahead);
  camLook.lerp(tmpV, 1 - Math.exp(-dt * 8));
  camera.position.copy(camPos);
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake * 1.6;
    camera.position.y += (Math.random() - 0.5) * shake * 1.6;
    shake = Math.max(0, shake - dt * 2.2);
  }
  camera.lookAt(camLook);
  const baseFov = portrait ? 72 : 58;
  fovKick = Math.max(0, fovKick - dt * 10);
  camera.fov += (baseFov + W.charge * 6 + fovKick - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();
}

// ---------- radar ----------
const rc = $<HTMLCanvasElement>('radar');
const rx = rc.getContext('2d')!;
function drawRadar(t: number) {
  const S_ = 300, R = 140, RANGE = 600;
  rx.clearRect(0, 0, S_, S_);
  rx.save();
  rx.translate(S_ / 2, S_ / 2);
  rx.strokeStyle = 'rgba(236,226,207,.25)';
  rx.lineWidth = 3;
  for (const r of [R / 3, (2 * R) / 3]) { rx.beginPath(); rx.arc(0, 0, r, 0, Math.PI * 2); rx.stroke(); }
  // rumore: quanto lontano ti sentono
  const nr = (noiseRadius() / RANGE) * R;
  rx.fillStyle = 'rgba(224,122,50,.14)';
  rx.beginPath(); rx.arc(0, 0, Math.min(R, nr), 0, Math.PI * 2); rx.fill();
  const c = Math.cos(-W.yaw), s = Math.sin(-W.yaw);
  for (const e of prey.ents) {
    const dx = e.x - W.pos.x, dz = e.z - W.pos.z;
    let x = -(dx * c + dz * s), y = -(-dx * s + dz * c);
    // in avanti = su
    let d = Math.hypot(x, y);
    const edge = d > RANGE;
    if (edge) { x *= RANGE / d; y *= RANGE / d; d = RANGE; }
    const px = (x / RANGE) * R, py = (y / RANGE) * R;
    rx.globalAlpha = edge ? 0.5 : 1;
    switch (e.kind) {
      case 'harvester':
        rx.fillStyle = e.state === 'alert' || e.state === 'lift' ? (Math.sin(t * 12) > 0 ? '#e5432f' : '#e07a32') : '#e07a32';
        if (e.golden) rx.fillStyle = Math.sin(t * 8) > 0 ? '#ffc23a' : '#fff0a0';
        rx.fillRect(px - 9, py - 9, 18, 18);
        rx.strokeStyle = '#ece2cf'; rx.lineWidth = 3; rx.strokeRect(px - 9, py - 9, 18, 18);
        break;
      case 'carrier':
        rx.fillStyle = '#9fb0b8'; rx.beginPath(); rx.arc(px, py, 8, 0, Math.PI * 2); rx.fill();
        break;
      case 'truck':
        rx.fillStyle = '#0d0a07'; rx.strokeStyle = '#ece2cf'; rx.lineWidth = 2.5;
        rx.beginPath(); rx.arc(px, py, 6, 0, Math.PI * 2); rx.fill(); rx.stroke();
        break;
      case 'walker':
        rx.fillStyle = e.state === 'safe' ? 'rgba(236,226,207,.35)' : '#ece2cf'; rx.fillRect(px - 2.5, py - 2.5, 5, 5);
        break;
      case 'thumper': {
        const ph = (e.t * 1.1) % 1;
        rx.strokeStyle = `rgba(236,226,207,${1 - ph})`; rx.lineWidth = 3;
        rx.beginPath(); rx.arc(px, py, 4 + ph * 14, 0, Math.PI * 2); rx.stroke();
        break;
      }
      case 'hunter':
        rx.fillStyle = '#b8321e'; rx.beginPath(); rx.moveTo(px, py - 7); rx.lineTo(px + 7, py); rx.lineTo(px, py + 7); rx.lineTo(px - 7, py); rx.fill();
        break;
      case 'mine':
        rx.strokeStyle = '#b8321e'; rx.lineWidth = 3; rx.beginPath(); rx.moveTo(px - 5, py - 5); rx.lineTo(px + 5, py + 5); rx.moveTo(px + 5, py - 5); rx.lineTo(px - 5, py + 5); rx.stroke();
        break;
      case 'drone':
        rx.fillStyle = '#8f9aa0'; rx.beginPath(); rx.moveTo(px, py - 8); rx.lineTo(px + 7, py + 6); rx.lineTo(px - 7, py + 6); rx.fill();
        break;
    }
  }
  rx.globalAlpha = 1;
  // il verme al centro
  rx.fillStyle = '#ece2cf';
  rx.beginPath(); rx.moveTo(0, -12); rx.lineTo(9, 9); rx.lineTo(0, 4); rx.lineTo(-9, 9); rx.closePath(); rx.fill();
  rx.restore();
}

function noiseRadius() {
  if (W.air) return 360;
  // giù in profondità è silenzioso; la risalita rimbomba
  if (W.rising) return 120 + W.power * 220;
  return Math.max(40, 50 + W.speed * 1.5 - W.charge * 50);
}

// ---------- bot (test e titolo) ----------
let botHold = false;
const dbgLog: unknown[] = [];
const profMax: Record<string, number> = {}, profSum: Record<string, number> = {};
function prof(name: string, t0: number) {
  const d = performance.now() - t0;
  profMax[name] = Math.max(profMax[name] ?? 0, d);
  profSum[name] = (profSum[name] ?? 0) + d;
}
function botInput(): { steer: number; hold: boolean } {
  if (stage === 1 && W.growK >= 1) {
    // cresciuto: punta al centro della caverna, scende fino in fondo e rilascia quando il balzo cade sotto l'apertura
    const ang = Math.atan2(CAVE.x - W.pos.x, CAVE.z - W.pos.z);
    let d = ang - W.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const dist = Math.hypot(CAVE.x - W.pos.x, CAVE.z - W.pos.z);
    if (!W.air && !W.rising) {
      // rincorsa: allontanati, poi gira verso il centro e scendi in fondo
      if (!botHold && dist < 150) return { steer: THREE.MathUtils.clamp(-(Math.atan2(Math.sin(ang + Math.PI - W.yaw), Math.cos(ang + Math.PI - W.yaw))) * 2.5, -1, 1), hold: false };
      if (dist >= 150 && Math.abs(d) < 0.3) botHold = true;
      if (botHold && W.aimOn && W.charge > 0.9 && Math.hypot(W.aim.x - CAVE.x, W.aim.z - CAVE.z) < 14) botHold = false;
      if (dist < 25) botHold = false;
    } else botHold = false;
    return { steer: THREE.MathUtils.clamp(-d * 2.5, -1, 1), hold: botHold };
  }
  let best: Ent | null = null, bd = 1e9;
  for (const e of prey.ents) {
    if (e.kind === 'carrier' || e.kind === 'thumper' || e.state === 'safe') continue;
    const d = Math.hypot(e.x - W.pos.x, e.z - W.pos.z) - (e.kind === 'harvester' ? 200 : e.kind === 'truck' ? 60 : 0);
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) return { steer: Math.sin(elapsed * 0.3) * 0.5, hold: false };
  const ang = Math.atan2(best.x - W.pos.x, best.z - W.pos.z);
  let d = ang - W.yaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const dist = Math.hypot(best.x - W.pos.x, best.z - W.pos.z);
  // evita la roccia davanti
  const ax = W.pos.x + Math.sin(W.yaw) * 40, az = W.pos.z + Math.cos(W.yaw) * 40;
  const steer = rockAt(ax, az) > 0.2 ? 1 : THREE.MathUtils.clamp(-d * 2.5, -1, 1);
  if (!W.air && !W.rising) {
    if (dist < 220 && Math.abs(d) < 0.5) botHold = true;
    // rilascia quando il punto d'uscita previsto arriva sulla preda
    if (botHold && W.aimOn) {
      const lead = Math.hypot(W.aim.x - W.pos.x, W.aim.z - W.pos.z);
      if (lead >= dist - 6 || W.charge > 0.97 || Math.abs(d) > 0.9) botHold = false;
    }
  } else botHold = false;
  return { steer, hold: botHold };
}

// ---------- loop ----------
let last = performance.now(), simT = 0;
let sirenT = 0;
const thumpPh = new Map<number, number>();
const fixedSeconds = q.has('seconds') ? Number(q.get('seconds')) : 0;

function frame(now: number) {
  const ms = now - last;
  last = now;
  adaptQuality(ms, now);
  const dt = Math.max(0, Math.min(1 / 20, ms / 1000));
  if (slowT > 0) { slowT -= dt; if (slowT <= 0) timeScale = 1; }
  else timeScale += (1 - timeScale) * Math.min(1, dt * 4);
  { const _t = performance.now();
  step(dt * timeScale);
  prof('step', _t); }
  { const _t = performance.now();
  grade.uniforms.uTime.value = now / 1000;
  composer.render();
  prof('render', _t); }
  requestAnimationFrame(frame);
}

function step(dt: number) {
  simT += dt;
  sandUniforms.uTime.value = simT;
  if (stage > 1 || mode !== 'play') dayT = (dayT + dt / DAY_LEN) % 1;
  if (mode === 'play') {
    elapsed += dt;
    if (stage > 1) updateStorm(dt);
  }
  { const _t = performance.now();
  applyDay();
  prof('day', _t); }

  let steer = 0, hold = false;
  if (mode === 'play') {
    if (BOT) ({ steer, hold } = botInput());
    else {
      steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? -1 : 0) + (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) + steerTouch;
      hold = keys.has('Space') || keys.has('KeyW') || keys.has('ArrowUp') || holdTouch;
    }
  } else if (mode === 'title') ({ steer, hold } = botInput());
  else if (mode === 'dying') { steer = 0; hold = false; }
  steer = THREE.MathUtils.clamp(steer, -1, 1);

  const wasAir = W.air;
  const dbgVy = W.vy, dbgP = W.pos.clone();
  const ev = worm.update(dt, mode === 'dying' ? 0 : steer, mode === 'dying' ? false : hold, 0);
  if (ev.breach !== undefined) {
    combo = 0;
    breachPts = 0;
    const p = (0.8 + ev.breach * 1.3) * (W.R / 9);
    fx.sandBurst(W.pos.x, W.pos.z, p, W.inSpice);
    A.sBreach(p);
    A.sCltum((0.55 + ev.breach * 0.8) * STAGE_K[stage - 1], STAGE_PITCH[stage - 1]);
    shake = Math.max(shake, 0.5 + ev.breach);
    fovKick = 6 + ev.breach * 8;
    worm.crater(W.pos.x, W.pos.z, p);
    vibrate([50 + Math.round(ev.breach * 60), 40, 80 + Math.round(ev.breach * 140)]);
    if (tut === 0 || tut === 1) tutorial(2);
  }
  if (ev.dive !== undefined) {
    fx.sandBurst(W.pos.x, W.pos.z, ev.dive * 0.9 * (W.R / 9), W.inSpice);
    A.sDive(ev.dive);
    A.sHeavy(ev.dive * 0.75 * STAGE_K[stage - 1], 0, STAGE_PITCH[stage - 1]);
    vibrate(Math.round(40 + ev.dive * 60));
    worm.crater(W.pos.x, W.pos.z, ev.dive * 0.8);
    if (mode === 'play' && stage > 1) for (const m of missions.value({ peak: W.peak - heightAt(W.pos.x, W.pos.z), airCombo: combo })) win(m.def.reward, m.def.text(m.def.n));
    shake = Math.max(shake, 0.4 * ev.dive);
    if (combo >= 2 && mode === 'play') {
      const words = ['', '', 'BOCCONE DOPPIO', 'BOCCONE TRIPLO', 'ABBUFFATA', 'BANCHETTO', 'CARESTIA PER LORO'];
      pop(`${words[Math.min(combo, words.length - 1)]}!`);
    }
    combo = 0;
  }
  if (ev.rock || ev.landRock) {
    A.sRock();
    A.sHeavy(0.7 * STAGE_K[stage - 1], 0, STAGE_PITCH[stage - 1]);
    shake = Math.max(shake, 1.2);
    if (mode === 'play') {
      hunger -= 8;
      pop('ROCCIA!', 'bad');
    }
    fx.sandBurst(W.pos.x, W.pos.z, 0.5);
  }
  void wasAir;
  if (q.has('debug') && (Math.abs(W.vy - dbgVy) > 5 || dbgP.distanceTo(W.pos) > 8)) dbgLog.push({ dt, vy0: dbgVy, vy: W.vy, d: dbgP.distanceTo(W.pos), ev, air: W.air, mode });
  if (!W.air) fx.spray(W.pos.x, W.pos.z, W.dir.x * W.speed, W.dir.z * W.speed, (0.3 + (W.rising ? W.power : 0)) * headK);
  // sabbia che cola dal corpo fuori dalla duna
  worm.exposed(4, (x, y, z, r) => { if (Math.random() < 0.7) fx.pour(x, y, z, r); });

  if (mode === 'play') {
    tryEat();
    if (tut === 0 && W.charge > 0.35) tutorial(1);
    if (stage > 1) missions.tick(dt);
    // cariche soniche: passarci vicino sotto la sabbia le fa scoppiare
    for (const e of [...prey.ents]) {
      if (e.kind !== 'mine' || W.air) continue;
      if (Math.hypot(e.x - W.pos.x, e.z - W.pos.z) < W.R + 5) {
        fx.explosion(e.x, e.y + 1, e.z, 1.2);
        fx.sandBurst(e.x, e.z, 0.9);
        A.sBoom();
        hunger -= 15;
        W.stun = 1;
        W.rising = false;
        W.dive = 0;
        shake = Math.max(shake, 1.5);
        vibrate([80, 40, 120]);
        pop('CARICA SONICA! −15', 'bad');
        prey.remove(e);
      }
    }
    // mietitrice d'oro
    if (stage > 1) goldenT -= dt;
    if (goldenT <= 0) {
      goldenT = 100 + Math.random() * 40;
      if (prey.spawnGolden(W.pos.x, W.pos.z)) { banner("Mietitrice d'oro!", 'punti ×3 · scortata dai cacciatori'); A.sSiren(1); }
    }
    const decay = (stage === 1 ? 0.7 : 1) * Math.min(3, 1.15 + elapsed * 0.005) * (1 - W.inSpice * 0.6) * perks.hunger * (q.has('starve') ? 20 : 1);
    hunger -= decay * dt;
    if (W.inSpice > 0.5 && !W.air) hunger = Math.min(100, hunger + dt * 0.6);
    if (hunger <= 0) { hunger = 0; gameOver('Il Divoratore muore di fame e torna a dormire'); }
  }
  if (mode === 'dying') {
    deadT += dt;
    W.speed *= 1 - dt;
    if (deadT > 1.8) showOver();
  }
  if (mode === 'over') deadT += dt;

  { const _t = performance.now();
  prey.update(dt, W.pos.x, W.pos.z, mode === 'play' || mode === 'title' ? noiseRadius() : 0, storm, simT, mode === 'play' ? elapsed : 30);
  prof('prey', _t); }
  stageStep(dt);

  // suoni del mondo: mietitrice più vicina, sirene, battitori
  let nearH = 1e9;
  sirenT -= dt;
  for (const e of prey.ents) {
    const d = Math.hypot(e.x - W.pos.x, e.z - W.pos.z);
    if (e.kind === 'harvester') {
      nearH = Math.min(nearH, d);
      if (e.state === 'alert' && sirenT <= 0 && d < 400) { A.sSiren(1 - d / 400); sirenT = 0.8; }
    }
    if (e.kind === 'thumper') {
      const ph = (e.t * 1.1) % 1, old = thumpPh.get(e.id) ?? ph;
      if (ph < old) A.sThump(Math.max(0, 1 - d / 350));
      thumpPh.set(e.id, ph);
    }
  }
  if (mode === 'play' || mode === 'title') A.ambience(W.speed / 40, W.charge, !W.air, W.air, storm, Math.max(0, 1 - nearH / 300), simT);
  else A.ambience(0, 0, false, false, storm, 0, simT);

  if (storm > 0.05) fx.storm(camera.position.x + wind.x * -40, camera.position.y, camera.position.z + wind.y * -40, storm, wind.x, wind.y);
  { const _t = performance.now();
  fx.update(dt);
  prof('fx', _t); }
  headK = worm.updateBumps(dt, W.speed * dt);
  // il passo del leviatano: un "cl-tum" pesante, più fitto quando corre, più grave quando è grande
  if (!W.air && (mode === 'play' || mode === 'title') && headK > 0.3) {
    cltT -= dt * (0.6 + W.speed / 40);
    if (cltT <= 0) {
      cltT = 1.5;
      const k = STAGE_K[stage - 1] * headK * (mode === 'title' ? 0.5 : 1);
      A.sCltum(0.32 * k, STAGE_PITCH[stage - 1]);
      shake = Math.max(shake, 0.18 * k);
      if (stage === 3 && mode === 'play') vibrate([25, 150, 35]);
    }
  }
  worm.fillTrail(sandUniforms.uTrail.value, headK);
  if (!W.air && (mode === 'play' || mode === 'title')) shake = Math.max(shake, W.charge * 0.35 * headK);
  A.musicIntensity(mode === 'play' ? 0.3 + W.charge * 0.35 + storm * 0.25 + Math.min(0.3, combo * 0.1) + (hunger < 25 ? 0.2 : 0) : 0.15);
  { const _t = performance.now();
  terrain.update(W.pos.x, W.pos.z, 3);
  prof('terrain', _t); }

  // ombre attorno al verme
  sun.position.set(W.pos.x + sunDir.x * 300, Math.max(W.pos.y, heightAt(W.pos.x, W.pos.z)) + sunDir.y * 300, W.pos.z + sunDir.z * 300);
  sun.target.position.set(W.pos.x, heightAt(W.pos.x, W.pos.z), W.pos.z);

  updateAim(dt, simT);
  updateCamera(dt, simT);
  // test: ?mouthcam=0..1 inquadra la bocca da davanti con l'apertura bloccata
  if (q.has('mouthcam')) {
    W.mouthLock = Number(q.get('mouthcam') || 1);
    const ang = q.has('mcang') ? Number(q.get('mcang')) : 0.5;
    tmpV.set(W.dir.x, 0, W.dir.z).normalize();
    camera.position.set(W.pos.x + (tmpV.x * Math.cos(ang) - tmpV.z * Math.sin(ang)) * W.R * 4.5, W.pos.y + W.R * 1.2, W.pos.z + (tmpV.z * Math.cos(ang) + tmpV.x * Math.sin(ang)) * W.R * 4.5);
    camera.lookAt(W.pos);
  }

  // HUD
  if (mode === 'play' || mode === 'dying') {
    $('pts').textContent = fmt(score);
    $('lvl').textContent = `Lv ${level} · ${['I', 'II', 'III'][stage - 1]}`;
    const nx = LEVELS[level]?.xp, cur = LEVELS[level - 1].xp;
    $('xpbar').style.width = nx ? `${((xp - cur) / (nx - cur)) * 100}%` : '100%';
    const mh = stage === 1
      ? `<div class="mis${W.growK >= 1 ? ' done' : ''}"><div class="mt">${W.growK >= 1 ? 'Emergi nel fascio di luce' : 'Mangia per crescere'}</div><div class="mr">${W.growK >= 1 ? 'salta dal profondo, al centro' : `${caveEaten} / ${CAVE_GOAL}`}</div></div>`
      : missions.active.map((m) => `<div class="mis${m.done ? ' done' : ''}"><div class="mt">${m.def.text(m.def.n)}</div><div class="mr">${m.done ? 'fatto! +' + fmt(m.def.reward) : `${Math.min(m.got, m.def.n)} / ${m.def.n}`}</div></div>`).join('');
    if ($('missions').innerHTML !== mh) $('missions').innerHTML = mh;
    $('best').textContent = `record ${fmt(Math.max(best, score))}`;
    $('hbar').style.width = `${hunger}%`;
    const hu = $('hunger');
    hu.classList.toggle('low', hunger < 25);
    hu.classList.toggle('mid', hunger >= 25 && hunger < 55);
    $('cbar').style.width = `${W.charge * 100}%`;
    const m = multiplier();
    $('mult').textContent = W.inSpice > 0.5 ? 'nella spezia' : m > 1 ? `punti ×${m.toLocaleString('it-IT')}` : '';
    if (hasPad) $('echarge').style.height = `${W.charge * 100}%`;
    $('vign').style.opacity = hunger < 25 ? String(0.4 + 0.3 * Math.sin(simT * 6)) : '0';
    drawRadar(simT);
  }
}

// ---------- avvio ----------
// prepara gli shader di tutto quello che può comparire (altrimenti la prima mietitrice d'oro o carica costa 50-90 ms)
{
  const st = findStart();
  worm.reset(st.x, st.z, 0);
  W.mouth = 1;
  prey.spawnGolden(st.x, st.z);
  prey.spawnConvoy(st.x, st.z, 50, 80);
  prey.spawnWalkers(st.x, st.z, 50, 80);
  prey.spawnHunter(st.x, st.z);
  prey.prewarm(st.x, st.z);
  terrain.update(st.x, st.z, 0);
  camera.position.set(st.x, heightAt(st.x, st.z) + 300, st.z);
  camera.lookAt(st.x, heightAt(st.x, st.z), st.z);
  fx.explosion(st.x, 0, st.z);
  renderer.compile(scene, camera);
  W.mouth = 0;
}
resetGame(2);
applyDay();
// costruisce tutto il terreno visibile prima del primo frame
terrain.update(W.pos.x, W.pos.z, 0);
if (BOT) start();
if (fixedSeconds > 0) {
  // test: simula N secondi a passo fisso, poi disegna
  const n = Math.round(fixedSeconds * 30);
  for (let i = 0; i < n; i++) step(1 / 30);
}
requestAnimationFrame(frame);

// accesso per i test headless
(window as unknown as { dv: unknown }).dv = {
  get state() { return { cam: [camera.position.x, camera.position.y, camera.position.z, camLook.x, camLook.y, camLook.z].map(Math.round), g: Math.round(heightAt(W.pos.x, W.pos.z)), vy: W.vy, mode, score, hunger, elapsed, eaten: eatenTotal, harvesters, combo: bestCombo, worm: { mouth: W.mouth, above: W.pos.y - heightAt(W.pos.x, W.pos.z), x: W.pos.x, y: W.pos.y, z: W.pos.z, air: W.air, R: W.R, seg: W.segCount }, prey: prey.ents.length, storm, dayT, stage, caveEaten, xp, quick: W.quick.k }; },
  setTime(t: number) { dayT = t; },
  log: dbgLog,
  prof: { max: profMax, sum: profSum },
  renderer, bloom, sun, scene, composer, setQ(v: number) { quality = v; resize(); },
  storm() { stormT = 0; },
};

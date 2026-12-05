// Il Divoratore: un leviatano. Corpo a placche corazzate (pelle rugosa, crepe, sabbia sulla schiena) che segue la scia
// della testa; bocca rotonda con tre labbra che si aprono all'indietro e una gola a tunnel foderata di anelli di aghi.
// Sotto la sabbia il corpo è davvero sotto il terreno: si vedono solo il dosso e gli spruzzi.
// Immersione: tieni premuto = scende (più giù, più alto il balzo); rilascia = risale. La risalita richiede tempo e il
// verme intanto avanza: il balzo esce più avanti, e bisogna mirare (il cerchio sulla sabbia dice dove).
import * as THREE from 'three';
import { heightAt, rockAt, spiceAt } from './world';

const MAX_SEG = 150;
// tre stadi: cucciolo nella caverna, libero nel deserto, gigante delle sabbie mobili
export const STAGES = [
  { R0: 4, RMAX: 6, SEG0: 26, MAXSEG: 70, DMAX: 30, jumpBase: 6, jumpMax: 62, speed: 17 },
  { R0: 9, RMAX: 14, SEG0: 44, MAXSEG: 150, DMAX: 70, jumpBase: 7, jumpMax: 85, speed: 26 },
  { R0: 20, RMAX: 26, SEG0: 70, MAXSEG: 150, DMAX: 110, jumpBase: 10, jumpMax: 110, speed: 36 },
];
let st = STAGES[1];
let DMAX = st.DMAX; // metri di immersione in più rispetto alla crociera
const GRAV = 24;
const STEP = 1.2; // metri fra i punti della scia

const NOISE3 = /* glsl */ `
float h31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), u.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), u.x), u.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), u.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), u.x), u.y), u.z); }
`;

/** Pelle del leviatano: grigio-bruno rugoso, crepe, sabbia depositata sopra; rilievo calcolato nello shader. */
function makeSkin(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vWN; varying float vSeed;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vObj = position;
        vec3 wn_ = objectNormal;
        #ifdef USE_INSTANCING
          vSeed = float(gl_InstanceID);
          wn_ = mat3(instanceMatrix) * wn_;
        #else
          vSeed = 0.;
        #endif
        vWN = normalize(mat3(modelMatrix) * wn_);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj; varying vec3 vWN; varying float vSeed;\n${NOISE3}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 sp_ = vObj * vec3(5., 5., 3.) + vSeed * 3.17;
        // i dettagli fini svaniscono da lontano (niente sfarfallio a puntini)
        float fw = length(fwidth(sp_));
        float aa2 = 1. - smoothstep(.15, .5, fw * 2.1), aa3 = 1. - smoothstep(.15, .5, fw * 6.5);
        float n1 = vn3(sp_ * .6), n2 = mix(.5, vn3(sp_ * 2.1), aa2), n3 = mix(.5, vn3(sp_ * 6.5), aa3);
        float hgt = n1 * .5 + n2 * .33 + n3 * .17;
        float crack = smoothstep(.09, 0., abs(n2 - .5)) * smoothstep(.35, .65, n1) * aa2 * .4;
        vec3 hide = mix(vec3(.22, .19, .16), vec3(.44, .38, .31), hgt);
        hide = mix(hide, vec3(.5, .42, .33), smoothstep(.6, .9, n3) * .4);            // placche consumate
        hide *= 1. - crack * .55;
        float dusty = smoothstep(.1, .7, vWN.y) * (.45 + .55 * n1);
        hide = mix(hide, vec3(.8, .62, .43), dusty * .75);                            // sabbia sulla schiena
        diffuseColor.rgb *= hide * 1.2;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\nroughnessFactor = .7 + .25 * hgt;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          float bh = hgt * .9 - crack * .25;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec2 dh = vec2(dFdx(bh), dFdy(bh));
          vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
          normal = normalize(abs(det) * normal - grad * .9);
        }`,
      );
  };
  return m;
}

/** Un anello di corazza, raggio 1, lungo 1 in Z: placca che si gonfia e sporge sopra la gola fra un anello e l'altro. */
function segmentGeometry(): THREE.BufferGeometry {
  const RAD = 36, ROWS = 16;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const prof = (t: number) => {
    // t: 0 dietro, 1 davanti
    let r = 0.9 + 0.1 * THREE.MathUtils.smoothstep(t, 0, 0.65) + 0.04 * Math.exp(-Math.pow((t - 0.84) / 0.06, 2));
    r -= 0.065 * THREE.MathUtils.smoothstep(t, 0.9, 1);
    return r + 0.006 * Math.sin(t * Math.PI * 9);
  };
  for (let j = 0; j <= ROWS; j++) {
    const t = j / ROWS;
    for (let i = 0; i <= RAD; i++) {
      const a = (i / RAD) * Math.PI * 2;
      // irregolarità: la placca non è un cilindro perfetto
      const irr = 1 + 0.025 * Math.sin(a * 3 + 1.3) + 0.015 * Math.sin(a * 7 + t * 2);
      const r = prof(t) * irr;
      pos.push(Math.cos(a) * r, Math.sin(a) * r, t - 0.5);
      // gole scure, ventre (y<0) un po' più chiaro e liscio
      const groove = THREE.MathUtils.smoothstep(prof(t), 0.88, 1.0);
      const k = 0.78 + 0.22 * groove + Math.max(0, -Math.sin(a)) * 0.08;
      col.push(k, k, k);
    }
  }
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < RAD; i++) {
      const a = j * (RAD + 1) + i, b = a + 1, c = a + RAD + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createWorm(scene: THREE.Scene) {
  const skin = makeSkin();
  const segs = new THREE.InstancedMesh(segmentGeometry(), skin, MAX_SEG);
  segs.castShadow = true;
  segs.frustumCulled = false;
  scene.add(segs);

  // ---------- testa (unità = raggio del corpo; +Z è avanti, la bocca è a z = 0) ----------
  const head = new THREE.Group();
  scene.add(head);
  {
    // collare: le ultime placche, più spesse, fino al bordo della bocca
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, y = -1.45 + t * 1.5;
      const r = 1.0 + 0.07 * t + 0.035 * Math.pow(Math.abs(Math.sin(t * Math.PI * 3)), 0.5);
      pts.push(new THREE.Vector2(r, y));
    }
    const g = new THREE.LatheGeometry(pts, 40).rotateX(Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i));
      const k = 0.55 + 0.45 * THREE.MathUtils.smoothstep(r, 1.0, 1.1);
      c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const collar = new THREE.Mesh(g, skin);
    collar.castShadow = true;
    head.add(collar);
  }
  // gola: tunnel di carne che si perde nel buio
  const fleshMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, emissive: 0x4a0c02, emissiveIntensity: 0.3, side: THREE.BackSide });
  {
    const g = new THREE.CylinderGeometry(0.97, 0.8, 1.35, 40, 6, true).rotateX(Math.PI / 2).translate(0, 0, -0.675);
    const p = g.attributes.position as THREE.BufferAttribute;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = Math.pow(1 + p.getZ(i) / 1.35, 2.2); // più dentro, più scuro
      c[i * 3] = 0.62 * k + 0.02; c[i * 3 + 1] = 0.24 * k + 0.01; c[i * 3 + 2] = 0.18 * k + 0.01;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    head.add(new THREE.Mesh(g, fleshMat));
  }
  const throatMat = new THREE.MeshStandardMaterial({ color: 0x0a0302, emissive: 0xff5a10, emissiveIntensity: 0.1 });
  const throat = new THREE.Mesh(new THREE.CircleGeometry(0.8, 24), throatMat);
  throat.position.z = -1.32;
  head.add(throat);
  // gola foderata di fili: anelli fitti di aghi sottili e lunghi che convergono verso il centro (come fanoni);
  // chiari e appena luminosi, così si leggono anche nel buio della gola
  const needleMat = new THREE.MeshStandardMaterial({ color: 0xf1e9d6, roughness: 0.3, metalness: 0.05, emissive: 0x3a3226, emissiveIntensity: 1 });
  const needle = new THREE.ConeGeometry(0.035, 1, 5).translate(0, 0.5, 0);
  const filament = new THREE.CylinderGeometry(0.006, 0.022, 1, 4, 1).translate(0, 0.5, 0);
  {
    const RINGS = 9, PER = 120;
    const teeth = new THREE.InstancedMesh(filament, needleMat, RINGS * PER);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();
    let n = 0;
    for (let ring = 0; ring < RINGS; ring++) {
      const z = 0.25 - ring * 0.16, r = 0.97 - ring * 0.018;
      for (let i = 0; i < PER; i++) {
        const a = (i / PER) * Math.PI * 2 + ring * 0.137;
        // i primi anelli quasi radiali (si vedono dalla bocca), i più profondi piegati verso la gola
        dv.set(-Math.cos(a), -Math.sin(a), -0.15 - ring * 0.09).normalize();
        q.setFromUnitVectors(up, dv);
        const len = (0.62 - ring * 0.035) * (0.8 + 0.4 * (((i * 7919 + ring * 31) % 13) / 13));
        m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z), q, new THREE.Vector3(1, len, 1));
        teeth.setMatrixAt(n++, m);
      }
    }
    head.add(teeth);
  }
  // tre labbra. Aperta: la bocca resta un cilindro come il corpo, col bordo carnoso appena rientrato e una frangia
  // di denti verso il centro; la gola è un tunnel scuro. Chiudendosi le tre labbra si piegano verso l'asse e fanno
  // un muso a tre lobi con la fessura a Y. Ogni vertice ha una forma "aperta" e una "chiusa" e si interpola.
  const lipFlesh = new THREE.MeshStandardMaterial({ color: 0x9a3e34, roughness: 0.5, emissive: 0x3a0a03, emissiveIntensity: 0.35, side: THREE.BackSide });
  const LIPS = 3, HALF = Math.PI / LIPS, RIM = 1.07, LO = 0.75, LC = 1.25;
  type Lip = { geo: THREE.BufferGeometry; shape: Float32Array; teeth: THREE.InstancedMesh; tshape: Float32Array };
  const lips: Lip[] = [];
  // forma aperta: cilindro corto che al bordo rientra (labbro spesso)
  const openRho = (u: number) => RIM * (1 + 0.03 * Math.sin(u * Math.PI) - 0.13 * Math.pow(u, 3));
  const openZ = (u: number) => LO * u;
  // forma chiusa: lobo a cupola che converge sull'asse; ai bordi (|v| → 1) più basso, per la fessura fra le labbra
  const closedRho = (u: number, v: number) => RIM * Math.pow(Math.cos((u * Math.PI) / 2), 0.8) * (1 - 0.1 * Math.abs(v) * u) + 0.01;
  const closedZ = (u: number, v: number) => LC * Math.sin((u * Math.PI) / 2) * (1 - 0.45 * Math.pow(Math.abs(v), 3) * u) * (1 + 0.08 * (1 - v * v));
  for (let k = 0; k < LIPS; k++) {
    const th = (k / LIPS) * Math.PI * 2 + Math.PI / 2;
    const NU = 12, NV = 14;
    const shape: number[] = [], idx: number[] = [], col: number[] = [];
    for (let i = 0; i <= NU; i++)
      for (let j = 0; j <= NV; j++) {
        const u = i / NU, v = (j / NV) * 2 - 1;
        shape.push(th + v * HALF * (0.995 - 0.03 * u), openRho(u), openZ(u), closedRho(u, v), closedZ(u, v));
        const ridge = 0.66 + 0.34 * Math.abs(Math.cos(u * Math.PI * 3.5));
        col.push(ridge, ridge, ridge);
      }
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        const a0 = i * (NV + 1) + j, b0 = a0 + 1, c0 = a0 + NV + 1, d0 = c0 + 1;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((shape.length / 5) * 3), 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const outer = new THREE.Mesh(geo, skin);
    outer.castShadow = true;
    outer.frustumCulled = false;
    const flesh = new THREE.Mesh(geo, lipFlesh);
    flesh.frustumCulled = false;
    // frangia di denti sulla faccia interna: 3 file fitte vicino al bordo
    const PER = 40, ROWS = 3;
    const teeth = new THREE.InstancedMesh(filament, needleMat, PER * ROWS);
    teeth.frustumCulled = false;
    const ts: number[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let n = 0; n < PER; n++) {
        const u = 0.88 - r * 0.22, v = ((n + 0.5) / PER) * 2 - 1;
        ts.push(th + v * HALF * 0.96, openRho(u) * 0.97, openZ(u), closedRho(u, v) * 0.9, closedZ(u, v) * 0.97, 0.5 - r * 0.08);
      }
    head.add(outer, flesh, teeth);
    lips.push({ geo, shape: new Float32Array(shape), teeth, tshape: new Float32Array(ts) });
  }
  let lipOpen = -1;
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tUp = new THREE.Vector3(0, 1, 0), tDir = new THREE.Vector3(), tP = new THREE.Vector3(), tS = new THREE.Vector3();
  function shapeLips(open: number) {
    if (Math.abs(open - lipOpen) < 0.004) return;
    lipOpen = open;
    // le labbra si aprono prima alla base, poi in punta (un po' di ritardo dà il movimento organico)
    for (const lp of lips) {
      const pos = lp.geo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const n = lp.shape.length / 5;
      for (let i = 0; i < n; i++) {
        const a = lp.shape[i * 5];
        const zo = lp.shape[i * 5 + 2];
        const k = THREE.MathUtils.smoothstep(open * 1.25 - (zo / LO) * 0.25, 0, 1);
        const rho = lp.shape[i * 5 + 3] + (lp.shape[i * 5 + 1] - lp.shape[i * 5 + 3]) * k;
        const z = lp.shape[i * 5 + 4] + (zo - lp.shape[i * 5 + 4]) * k;
        arr[i * 3] = Math.cos(a) * rho; arr[i * 3 + 1] = Math.sin(a) * rho; arr[i * 3 + 2] = z;
      }
      pos.needsUpdate = true;
      lp.geo.computeVertexNormals();
      const k = THREE.MathUtils.smoothstep(open, 0, 1);
      for (let t = 0; t < lp.tshape.length / 6; t++) {
        const o = t * 6, a = lp.tshape[o];
        const rho = lp.tshape[o + 3] + (lp.tshape[o + 1] - lp.tshape[o + 3]) * k;
        const z = lp.tshape[o + 4] + (lp.tshape[o + 2] - lp.tshape[o + 4]) * k;
        // aperta: verso il centro e un po' in dentro; chiusa: ripiegati verso la gola
        const dr = -1 * k - 0.3 * (1 - k), dz = -0.35 * k - 1 * (1 - k);
        tDir.set(Math.cos(a) * dr, Math.sin(a) * dr, dz).normalize();
        tq.setFromUnitVectors(tUp, tDir);
        tm.compose(tP.set(Math.cos(a) * rho, Math.sin(a) * rho, z), tq, tS.set(1.4, lp.tshape[o + 5] * (0.3 + 0.7 * k), 1.4));
        lp.teeth.setMatrixAt(t, tm);
      }
      lp.teeth.instanceMatrix.needsUpdate = true;
    }
  }
  shapeLips(0);

  // sabbia spostata: punti (x, z, raggio, altezza, età) che il terreno solleva nello shader
  type Bump = { x: number; z: number; r: number; h: number; age: number; life: number };
  const bumps: Bump[] = [];
  let bumpDist = 0;

  // ---------- stato ----------
  const s = {
    pos: new THREE.Vector3(),
    dir: new THREE.Vector3(0, 0, 1),
    yaw: 0,
    speed: 26,
    vy: 0,
    /** velocità verticale sotto la sabbia (molla verso la profondità voluta) */
    uvy: 0,
    air: false,
    /** quanto è sceso (0..1): la barra dell'HUD */
    charge: 0,
    dive: 0,
    holdT: 0,
    rising: false,
    power: 0,
    stun: 0,
    mouth: 0,
    R: st.R0,
    segCount: st.SEG0,
    /** raggio verso cui cresce (cambio di stadio: si gonfia piano) */
    Rt: st.R0,
    stage: 2,
    /** stadio I: quanto in alto può saltare in più (cresce mangiando, 0..1) */
    growK: 1,
    airTime: 0,
    peak: 0,
    depth: 0,
    inSpice: 0,
    jumpK: 1,
    speedK: 1,
    chargeK: 1,
    /** dove uscirà il balzo se rilasci adesso (o dove sta uscendo) */
    aim: new THREE.Vector3(),
    aimOn: false,
    aimT: 0,
    /** test: bocca bloccata a questo valore (-1 = libera) */
    mouthLock: -1,
    /** stadio III: sabbie mobili sopra la testa (k 0..1, centro, raggio) */
    quick: { k: 0, x: 0, z: 0, r: 80 },
  };
  const cruise = () => s.R * 1.3 + 3;
  const riseV = (p: number) => 18 + p * 14;
  const powerAt = (depth: number) => THREE.MathUtils.clamp((depth - cruise()) / DMAX, 0.04, 1);

  // scia della testa
  const px: number[] = [], py: number[] = [], pz: number[] = [];
  let lastX = 0, lastY = 0, lastZ = 0;
  // posizioni degli anelli (per la sabbia che cola dal corpo)
  const segPos = new Float32Array(MAX_SEG * 4);

  function reset(x: number, z: number, yaw: number) {
    s.R = s.Rt = st.R0;
    s.segCount = st.SEG0;
    s.pos.set(x, heightAt(x, z) - cruise(), z);
    s.yaw = yaw;
    s.dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    headDir.copy(s.dir);
    s.speed = st.speed;
    s.vy = s.uvy = 0;
    s.air = s.rising = false;
    s.charge = s.dive = s.holdT = s.power = 0;
    s.stun = 0;
    s.aimOn = false;
    px.length = py.length = pz.length = 0;
    bumps.length = 0;
    const n = Math.ceil((st.MAXSEG * st.RMAX * 0.62) / STEP) + 40;
    for (let i = 1; i <= n; i++) {
      const bx = x - Math.sin(yaw) * i * STEP, bz = z - Math.cos(yaw) * i * STEP;
      px.push(bx); py.push(heightAt(bx, bz) - cruise() - 2); pz.push(bz);
    }
    lastX = x; lastY = s.pos.y; lastZ = z;
  }

  /** Stima dove (e fra quanto) uscirà il balzo. */
  function predict() {
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    const p = s.rising ? s.power : powerAt(heightAt(s.pos.x, s.pos.z) - s.pos.y);
    const rv = riseV(p);
    const sp = s.rising ? s.speed : (s.speed + (st.speed + p * st.speed * 0.6) * s.speedK) / 2;
    let t = Math.max(0, heightAt(s.pos.x, s.pos.z) - s.R * 0.3 - s.pos.y) / rv;
    for (let k = 0; k < 2; k++) {
      const x = s.pos.x + fx * sp * t, z = s.pos.z + fz * sp * t;
      t = Math.max(0, heightAt(x, z) - s.R * 0.3 - s.pos.y) / rv;
    }
    const x = s.pos.x + fx * sp * t, z = s.pos.z + fz * sp * t;
    s.aim.set(x, heightAt(x, z), z);
    s.aimT = t;
  }

  type Events = { breach?: number; dive?: number; rock?: boolean; landRock?: boolean };

  /** steer in [-1,1]; hold = tasto/bottone premuto (scendi). */
  function update(dt: number, steer: number, hold: boolean, spiceBoost: number): Events {
    const ev: Events = {};
    const g = heightAt(s.pos.x, s.pos.z);
    s.inSpice = spiceAt(s.pos.x, s.pos.z);
    if (s.stun > 0) s.stun -= dt;
    s.R += (s.Rt - s.R) * Math.min(1, dt * 0.8);
    const turn = (s.air ? 0.5 : s.rising ? 0.7 : 1.3) * (s.stun > 0 ? 0.3 : 1);
    s.yaw -= steer * turn * dt;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    let vyNow = 0;

    if (!s.air) {
      s.depth = g - s.pos.y;
      if (s.stun > 0) { s.rising = false; s.dive = Math.max(0, s.dive - dt); s.holdT = 0; }
      if (!s.rising) {
        if (hold && s.stun <= 0) {
          s.holdT += dt;
          s.dive = Math.min(1, s.dive + dt * (0.5 + spiceBoost * 0.3) * s.chargeK);
        } else {
          if (s.holdT > 0.08 && s.stun <= 0) {
            // rilascio: comincia la risalita, con la forza di quanto è giù davvero
            s.rising = true;
            s.power = powerAt(s.depth);
          }
          s.holdT = 0;
          s.dive = Math.max(0, s.dive - dt * 0.6);
        }
      }
      const oy = s.pos.y;
      if (s.rising) {
        s.uvy = riseV(s.power);
        s.pos.y += s.uvy * dt;
        s.charge = s.power;
      } else {
        // molla verso la profondità voluta: la scia d'atterraggio va giù e risale morbida
        const ty = g - cruise() - s.dive * DMAX;
        s.uvy += ((ty - s.pos.y) * 5 - s.uvy * 4.2) * dt;
        s.uvy = THREE.MathUtils.clamp(s.uvy, -45, 25);
        s.pos.y += s.uvy * dt;
        s.charge = THREE.MathUtils.clamp((g - s.pos.y - cruise()) / DMAX, 0, 1);
      }
      const target = (s.rising ? st.speed * (1 + s.power * 0.6) : st.speed * (1 - s.dive * 0.25) + s.inSpice * 4) * s.speedK * (s.stun > 0 ? 0.35 : 1);
      s.speed += (target - s.speed) * Math.min(1, dt * 2);
      // roccia davanti: il verme sbatte e rimbalza
      const ax = s.pos.x + fx * (s.R * 1.2 + 4), az = s.pos.z + fz * (s.R * 1.2 + 4);
      if (rockAt(ax, az) > 0.4 && s.stun <= 0) {
        const l = rockAt(s.pos.x + Math.sin(s.yaw + 1) * 20, s.pos.z + Math.cos(s.yaw + 1) * 20);
        const r = rockAt(s.pos.x + Math.sin(s.yaw - 1) * 20, s.pos.z + Math.cos(s.yaw - 1) * 20);
        s.yaw += (l < r ? 1 : -1) * 1.9;
        s.speed *= 0.25;
        s.stun = 0.9;
        s.rising = false;
        s.dive = 0;
        ev.rock = true;
      } else {
        s.pos.x += fx * s.speed * dt;
        s.pos.z += fz * s.speed * dt;
      }
      const g2 = heightAt(s.pos.x, s.pos.z);
      if (s.rising && s.pos.y >= g2 - s.R * 0.3) {
        // balzo: più era giù, più sale; un crinale sotto la testa aiuta un po'
        const slope = (heightAt(s.pos.x + fx * 10, s.pos.z + fz * 10) - g2) / 10;
        const h = st.jumpBase + s.power * st.jumpMax * (st === STAGES[0] ? 0.55 + 0.45 * s.growK : 1) + Math.min(0.6, Math.max(0, slope)) * 12;
        s.vy = Math.sqrt(2 * GRAV * h) * s.jumpK;
        s.air = true;
        s.rising = false;
        s.airTime = 0;
        s.peak = s.pos.y;
        ev.breach = s.power;
        s.dive = 0;
        s.charge = 0;
      }
      vyNow = (s.pos.y - oy) / Math.max(dt, 1e-3);
    } else {
      s.airTime += dt;
      s.vy -= GRAV * dt;
      s.pos.x += fx * s.speed * dt;
      s.pos.z += fz * s.speed * dt;
      s.pos.y += s.vy * dt;
      s.peak = Math.max(s.peak, s.pos.y);
      vyNow = s.vy;
      const gg = heightAt(s.pos.x, s.pos.z);
      if (s.vy < 0 && s.pos.y < gg - 1.5) {
        s.air = false;
        s.uvy = Math.max(-45, s.vy);
        ev.dive = Math.min(1.8, Math.max(0.6, (s.peak - gg) / 30));
        if (rockAt(s.pos.x, s.pos.z) > 0.45) {
          ev.landRock = true;
          s.stun = 1.1;
          s.yaw += Math.PI * 0.8;
          s.speed *= 0.3;
        }
      }
    }
    s.dir.set(fx * s.speed, vyNow, fz * s.speed).normalize();
    s.aimOn = !s.air && (s.rising || (hold && s.holdT > 0.08 && s.stun <= 0));
    if (s.aimOn) predict();

    // bocca: si apre mentre affiora, spalancata in volo
    const above = s.pos.y - heightAt(s.pos.x, s.pos.z);
    const want = s.air && above > -4 ? 1 : s.rising && above > -s.R * 2.5 ? 0.55 : 0;
    s.mouth += (want - s.mouth) * Math.min(1, dt * (want > s.mouth ? 7 : 3));
    if (s.mouthLock >= 0) s.mouth = s.mouthLock;

    // scia
    const dx = s.pos.x - lastX, dy = s.pos.y - lastY, dz = s.pos.z - lastZ;
    if (dx * dx + dy * dy + dz * dz > STEP * STEP) {
      px.unshift(s.pos.x); py.unshift(s.pos.y); pz.unshift(s.pos.z);
      lastX = s.pos.x; lastY = s.pos.y; lastZ = s.pos.z;
      const need = Math.ceil((s.segCount * s.R * 0.62 + s.R * 3) / STEP) + 30;
      if (px.length > need) px.length = py.length = pz.length = need;
    }
    draw(dt);
    return ev;
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(0, 0, 1), d3 = new THREE.Vector3();
  const tmpM = new THREE.Matrix4(), eye = new THREE.Vector3();
  let wiggle = 0;
  const headDir = new THREE.Vector3(0, 0, 1);

  function draw(dt: number) {
    wiggle += dt * (s.air ? 1.5 : 3.5);
    const n = Math.min(MAX_SEG, Math.floor(s.segCount));
    const sp = s.R * 0.62;
    // un solo passaggio lungo la scia: le distanze degli anelli crescono
    let acc = 0, idx = 0;
    let x0 = s.pos.x, y0 = s.pos.y, z0 = s.pos.z;
    let x1 = px[0] ?? x0, y1 = py[0] ?? y0, z1 = pz[0] ?? z0;
    let l = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    for (let i = 0; i < n; i++) {
      const dist = s.R * 1.35 + i * sp;
      while (acc + l < dist && idx < px.length - 1) {
        acc += l;
        x0 = x1; y0 = y1; z0 = z1;
        idx++;
        x1 = px[idx]; y1 = py[idx]; z1 = pz[idx];
        l = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      }
      const t_ = l > 1e-4 ? Math.min(1, (dist - acc) / l) : 0;
      v.set(x0 + (x1 - x0) * t_, y0 + (y1 - y0) * t_, z0 + (z1 - z0) * t_);
      // sotto le sabbie mobili l'imbuto abbassa la sabbia: il corpo sommerso scende con lei (non deve affiorare)
      if (s.quick.k > 0.02 && !s.air) {
        const q = s.quick, dq2 = (v.x - q.x) ** 2 + (v.z - q.z) ** 2;
        const sinkQ = 22 * q.k * Math.exp(-dq2 / (q.r * q.r * 0.1764)) + 6 * q.k * Math.exp(-dq2 / (q.r * q.r * 0.64));
        const top = heightAt(v.x, v.z) - sinkQ - s.R * 1.2;
        if (v.y > top) v.y = top;
      }
      if (l > 1e-4) d3.set(x0 - x1, y0 - y1, z0 - z1).normalize();
      else d3.copy(s.dir);
      const t = i / n;
      // coda affusolata: cala piano lungo il corpo, poi nell'ultimo quarto si stringe fino a una punta
      const r = s.R * (1 - 0.45 * Math.pow(t, 1.8)) * (1 - 0.88 * THREE.MathUtils.smoothstep(t, 0.68, 1)) * (1 + 0.025 * Math.sin(wiggle - i * 0.6));
      tmpM.lookAt(eye.copy(v).add(d3), v, up);
      q.setFromRotationMatrix(tmpM);
      sc.set(r, r, sp * 1.18);
      m4.compose(v, q, sc);
      segs.setMatrixAt(i, m4);
      segPos[i * 4] = v.x; segPos[i * 4 + 1] = v.y; segPos[i * 4 + 2] = v.z; segPos[i * 4 + 3] = r;
    }
    segs.count = n;
    segs.instanceMatrix.needsUpdate = true;
    head.position.copy(s.pos);
    // la testa guarda lungo la scia (corda fra la testa e il punto a 1,4 raggi dietro), non lungo la velocità
    // istantanea: così il collo non si spezza quando la traiettoria cambia di colpo (uscita, rientro)
    {
      let acc2 = 0, ax = s.pos.x, ay = s.pos.y, az = s.pos.z, bx = ax, by = ay, bz = az;
      const want = s.R * 1.4;
      for (let i = 0; i < px.length; i++) {
        const l2 = Math.hypot(px[i] - ax, py[i] - ay, pz[i] - az);
        if (acc2 + l2 >= want && l2 > 1e-4) {
          const t2 = (want - acc2) / l2;
          bx = ax + (px[i] - ax) * t2; by = ay + (py[i] - ay) * t2; bz = az + (pz[i] - az) * t2;
          break;
        }
        acc2 += l2; ax = px[i]; ay = py[i]; az = pz[i]; bx = ax; by = ay; bz = az;
      }
      d3.set(s.pos.x - bx, s.pos.y - by, s.pos.z - bz);
      if (d3.lengthSq() < 1e-6) d3.copy(s.dir); else d3.normalize();
      // un filo di velocità per anticipare la curva
      d3.multiplyScalar(0.8).addScaledVector(s.dir, 0.2).normalize();
      headDir.lerp(d3, 1 - Math.exp(-dt * 14)).normalize();
    }
    tmpM.lookAt(fwd.set(0, 0, 0), d3.copy(headDir).negate(), up);
    head.quaternion.setFromRotationMatrix(tmpM);
    head.scale.setScalar(s.R);
    shapeLips(s.mouth);
    throatMat.emissiveIntensity = 0.1 + s.mouth * 0.9;
    fleshMat.emissiveIntensity = 0.15 + s.mouth * 0.5;
  }

  /** Chiama cb per gli anelli fuori dalla sabbia (uno ogni `every`). */
  function exposed(every: number, cb: (x: number, y: number, z: number, r: number) => void) {
    const n = Math.min(MAX_SEG, Math.floor(s.segCount));
    for (let i = 0; i < n; i += every) {
      const x = segPos[i * 4], y = segPos[i * 4 + 1], z = segPos[i * 4 + 2], r = segPos[i * 4 + 3];
      if (y + r * 0.5 > heightAt(x, z)) cb(x, y, z, r);
    }
  }

  /** Sabbia spostata: dosso sopra la testa, cresta che resta dietro, cratere dove emerge e rientra. */
  function updateBumps(dt: number, moved: number) {
    for (let i = bumps.length - 1; i >= 0; i--) {
      bumps[i].age += dt;
      if (bumps[i].age > bumps[i].life) bumps.splice(i, 1);
    }
    const g = heightAt(s.pos.x, s.pos.z);
    const under = g - s.pos.y - cruise();
    // in crociera il dosso è pieno; giù in profondità sparisce quasi (solo un fremito)
    const k = s.air ? 0 : THREE.MathUtils.clamp(1 - under / (s.R * 6), 0.4, 1);
    const sk = s.R / 7;
    bumpDist += moved;
    if (!s.air && bumpDist > s.R * 0.8) {
      bumpDist = 0;
      bumps.push({ x: s.pos.x, z: s.pos.z, r: s.R * 1.9, h: (2.6 + (s.rising ? 2 * s.power : 0)) * k * sk, age: 0, life: 7 });
      if (bumps.length > 40) bumps.shift();
    }
    return k;
  }
  function crater(x: number, z: number, power: number) {
    const sk = s.R / 7;
    bumps.push({ x, z, r: s.R * 2.2 * power, h: -2.4 * power * sk, age: 0, life: 5 });
    bumps.push({ x, z, r: s.R * 3.6 * power, h: 1.4 * power * sk, age: 0, life: 5 });
  }
  /** Riempie gli uniform del terreno: dosso della testa + i punti più recenti. */
  function fillTrail(out: THREE.Vector4[], headK: number) {
    let n = 0;
    const sk = s.R / 7;
    const qk = s.quick.k;
    if (qk > 0.02) {
      // imbuto: fondo che sprofonda e un orlo appena rialzato
      const q = s.quick;
      out[n++].set(q.x, q.z, q.r * 0.42, -22 * qk);
      out[n++].set(q.x, q.z, q.r * 0.8, -6 * qk);
      out[n++].set(q.x, q.z, q.r * 1.15, 2.5 * qk);
    }
    if (headK > 0.02 && !s.air && qk < 0.3) {
      // in risalita la sabbia si gonfia sempre di più sopra la testa
      const near = s.rising ? THREE.MathUtils.clamp(1 - (heightAt(s.pos.x, s.pos.z) - s.pos.y) / (s.R * 5), 0, 1) : 0;
      out[n++].set(s.pos.x + s.dir.x * s.R, s.pos.z + s.dir.z * s.R, s.R * (2 + near * 0.8), (4 + near * (3 + 4 * s.power)) * Math.max(headK, near) * sk);
      if (near > 0.4) out[n++].set(s.pos.x + s.dir.x * s.R * 2, s.pos.z + s.dir.z * s.R * 2, s.R * 0.9, -(near - 0.4) * 4 * sk);
    }
    for (let i = bumps.length - 1; i >= 0 && n < out.length; i--) {
      const b = bumps[i];
      const t = b.age / b.life;
      const f = (1 - t) * (1 - t) * Math.min(1, b.age * 6 + (b.h < 0 ? 1 : 0.2));
      out[n++].set(b.x, b.z, b.r * (1 + t * 0.3), b.h * f);
    }
    for (; n < out.length; n++) out[n].w = 0;
  }

  /** Allunga il verme (mangiare fa crescere). */
  function grow(mass: number) {
    s.segCount = Math.min(st.MAXSEG, s.segCount + mass);
    s.Rt = Math.min(st.RMAX, st.R0 + (s.segCount - st.SEG0) * (st.RMAX - st.R0) / (st.MAXSEG - st.SEG0) * 2);
  }
  /** Passa a uno stadio (1..3): il corpo si allunga e il raggio cresce piano verso quello nuovo. */
  function setStage(stageN: number, instant = false) {
    st = STAGES[stageN - 1];
    DMAX = st.DMAX;
    s.stage = stageN;
    s.segCount = Math.max(s.segCount, st.SEG0);
    s.Rt = Math.max(st.R0, Math.min(st.RMAX, s.Rt));
    if (instant || s.R > st.RMAX) s.R = s.Rt;
    // allunga la scia dritta dietro la coda, così il corpo più lungo ha dove stare
    const need = Math.ceil((s.segCount * st.RMAX * 0.62 + st.RMAX * 3) / STEP) + 30;
    let n = px.length;
    if (n >= 2) {
      const dx = px[n - 1] - px[n - 2], dz = pz[n - 1] - pz[n - 2], l = Math.hypot(dx, dz) || 1;
      while (px.length < need) {
        n = px.length;
        px.push(px[n - 1] + (dx / l) * STEP); pz.push(pz[n - 1] + (dz / l) * STEP); py.push(py[n - 1]);
      }
    }
  }

  return { s, reset, update, grow, setStage, head, segs, updateBumps, crater, fillTrail, exposed, cruise };
}
export type Worm = ReturnType<typeof createWorm>;

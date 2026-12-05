// Il Divoratore: testa con quattro mascelle a petalo e corone di denti, corpo ad anelli che segue la scia della testa.
// Sotto la sabbia il corpo è nascosto dal terreno (davvero sotto): si vedono solo il dosso e gli spruzzi.
// Emergere: tieni premuto (carica), rilascia = balzo; il corpo segue la stessa traiettoria e disegna l'arco.
import * as THREE from 'three';
import { heightAt, rockAt, spiceAt } from './world';

const SPACING = 2.4; // metri fra un anello e l'altro
const MAX_SEG = 120;

function segmentGeometry(): THREE.BufferGeometry {
  // anello lungo l'asse Y, poi girato lungo Z: due creste e una gola per segmento
  const pts: THREE.Vector2[] = [];
  const L = 3.2;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = -L / 2 + t * L;
    const ridge = 1 - 0.07 * Math.pow(Math.abs(Math.sin(t * Math.PI * 2)), 0.6) - 0.1 * Math.pow(Math.abs(t * 2 - 1), 6);
    pts.push(new THREE.Vector2(ridge, y));
  }
  const g = new THREE.LatheGeometry(pts, 22);
  g.rotateX(Math.PI / 2);
  // colori per vertice: gole scure, creste chiare, ventre un po' più chiaro
  const p = g.attributes.position as THREE.BufferAttribute;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, y);
    const groove = THREE.MathUtils.smoothstep(r, 0.9, 1.0);
    const belly = THREE.MathUtils.smoothstep(-y, 0.2, 0.9) * 0.15;
    const k = 0.55 + 0.45 * groove + belly + 0.05 * Math.sin(z * 9 + x * 3);
    c[i * 3] = 0.56 * k; c[i * 3 + 1] = 0.47 * k; c[i * 3 + 2] = 0.39 * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export function createWorm(scene: THREE.Scene) {
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
  const segs = new THREE.InstancedMesh(segmentGeometry(), skin, MAX_SEG);
  segs.castShadow = true;
  segs.frustumCulled = false;
  scene.add(segs);

  // ---------- testa ----------
  const head = new THREE.Group();
  scene.add(head);
  const collar = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(1.0, -1.6), new THREE.Vector2(1.08, -0.6), new THREE.Vector2(1.16, 0), new THREE.Vector2(1.04, 0.15)], 26).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x6f5e50, roughness: 0.85 }),
  );
  collar.castShadow = true;
  head.add(collar);
  // quattro mascelle a petalo: chiuse fanno il muso a punta, aperte si rovesciano all'indietro come un fiore
  // (si vedono anche da dietro) e mostrano la carne e le file di denti
  const petalMat = new THREE.MeshStandardMaterial({ color: 0x7a6553, roughness: 0.8, side: THREE.FrontSide });
  const fleshMat = new THREE.MeshStandardMaterial({ color: 0xb0483a, roughness: 0.45, emissive: 0x5a1004, emissiveIntensity: 0.6, side: THREE.BackSide });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xf2e6cc, roughness: 0.35 });
  const PETALS = 4, L = 2.5, HALF = Math.PI / PETALS;
  const petals: THREE.Group[] = [];
  const toothGeo = new THREE.ConeGeometry(0.07, 0.42, 6);
  for (let k = 0; k < PETALS; k++) {
    const th = (k / PETALS) * Math.PI * 2;
    // superficie del petalo: u lungo (0 = bordo del collare, 1 = punta), v di traverso
    const NU = 10, NV = 8;
    const pos: number[] = [], idx: number[] = [], col: number[] = [];
    for (let i = 0; i <= NU; i++)
      for (let j = 0; j <= NV; j++) {
        const u = i / NU, v = j / NV * 2 - 1;
        const r = 1.08 * Math.pow(1 - u, 0.75) + 0.02;
        const a = th + v * HALF * (1 - 0.08 * u);
        const bulge = 1 + 0.12 * Math.sin(u * Math.PI);
        pos.push(Math.cos(a) * r * bulge, Math.sin(a) * r * bulge, L * Math.pow(u, 0.9));
        const ridge = 0.75 + 0.25 * Math.cos(v * Math.PI * 2.5) * (1 - u);
        col.push(ridge, ridge, ridge);
      }
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        const a0 = i * (NV + 1) + j, b0 = a0 + 1, c0 = a0 + NV + 1, d0 = c0 + 1;
        idx.push(a0, c0, b0, b0, c0, d0);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const piv = new THREE.Group();
    const bx = Math.cos(th) * 1.08, by = Math.sin(th) * 1.08;
    piv.position.set(bx, by, 0.05);
    const inner = new THREE.Group();
    inner.position.set(-bx, -by, 0);
    const outer = new THREE.Mesh(geo, petalMat.clone());
    (outer.material as THREE.MeshStandardMaterial).vertexColors = true;
    outer.castShadow = true;
    const flesh = new THREE.Mesh(geo, fleshMat);
    flesh.scale.setScalar(0.985);
    inner.add(outer, flesh);
    // denti sulla faccia interna, rivolti verso l'asse
    const tn = 14;
    const teethP = new THREE.InstancedMesh(toothGeo, toothMat, tn);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dirv = new THREE.Vector3();
    for (let n = 0; n < tn; n++) {
      const u = 0.12 + (n % 7) * 0.11, v = n < 7 ? -0.45 : 0.45;
      const r = 1.08 * Math.pow(1 - u, 0.75) * 0.97;
      const a = th + v * HALF;
      const p3 = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, L * Math.pow(u, 0.9));
      dirv.set(-Math.cos(a), -Math.sin(a), 0.5).normalize();
      q.setFromUnitVectors(up, dirv);
      const sc = 1.3 - u * 0.8;
      m.compose(p3, q, new THREE.Vector3(sc, sc, sc));
      teethP.setMatrixAt(n, m);
    }
    inner.add(teethP);
    piv.add(inner);
    piv.userData.axis = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0);
    head.add(piv);
    petals.push(piv);
  }
  // corone di denti nella gola
  const teeth = new THREE.InstancedMesh(toothGeo, toothMat, 3 * 28);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();
    let n = 0;
    for (let ring = 0; ring < 3; ring++) {
      const r = 0.92 - ring * 0.2, z = -0.05 - ring * 0.32;
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2 + ring * 0.11;
        dv.set(-Math.cos(a), -Math.sin(a), 0.35).normalize();
        q.setFromUnitVectors(up, dv);
        const sc = 1.1 + (i % 3) * 0.3 - ring * 0.2;
        m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z), q, new THREE.Vector3(sc, sc, sc));
        teeth.setMatrixAt(n++, m);
      }
    }
  }
  head.add(teeth);
  const throatMat = new THREE.MeshStandardMaterial({ color: 0x1a0805, emissive: 0xff5a10, emissiveIntensity: 0.25 });
  const throat = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), throatMat);
  throat.position.z = -0.9;
  head.add(throat);

  // sabbia spostata: punti (x, z, raggio, altezza, età) che il terreno solleva nello shader
  type Bump = { x: number; z: number; r: number; h: number; age: number; life: number };
  const bumps: Bump[] = [];
  let bumpDist = 0;

  // ---------- stato ----------
  const s = {
    pos: new THREE.Vector3(),
    dir: new THREE.Vector3(0, 0, 1),
    yaw: 0,
    speed: 24,
    vy: 0,
    air: false,
    charge: 0,
    holding: false,
    stun: 0,
    mouth: 0,
    R: 4.6,
    segCount: 34,
    airTime: 0,
    peak: 0,
    depth: 9,
    inSpice: 0,
    jumpK: 1,
    speedK: 1,
    chargeK: 1,
  };
  // scia della testa: punti con distanza cumulata
  const px: number[] = [], py: number[] = [], pz: number[] = [];
  let lastX = 0, lastY = 0, lastZ = 0;

  function reset(x: number, z: number, yaw: number) {
    s.pos.set(x, heightAt(x, z) - 9, z);
    s.yaw = yaw;
    s.dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    s.speed = 24;
    s.vy = 0;
    s.air = false;
    s.charge = 0;
    s.stun = 0;
    s.R = 4.6;
    s.segCount = 34;
    px.length = py.length = pz.length = 0;
    bumps.length = 0;
    // scia iniziale dritta dietro la testa
    for (let i = 0; i < MAX_SEG * 3; i++) {
      const bx = x - Math.sin(yaw) * i * 0.8, bz = z - Math.cos(yaw) * i * 0.8;
      px.push(bx); py.push(heightAt(bx, bz) - 10); pz.push(bz);
    }
    lastX = x; lastY = s.pos.y; lastZ = z;
  }

  type Events = { breach?: number; dive?: number; rock?: boolean; landRock?: boolean };

  /** steer in [-1,1]; hold = tasto/bottone Emergi premuto. */
  function update(dt: number, steer: number, hold: boolean, spiceBoost: number): Events {
    const ev: Events = {};
    const g = heightAt(s.pos.x, s.pos.z);
    s.inSpice = spiceAt(s.pos.x, s.pos.z);
    if (s.stun > 0) s.stun -= dt;
    const turn = (s.air ? 0.55 : 1.45) * (s.stun > 0 ? 0.3 : 1);
    s.yaw -= steer * turn * dt;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);

    if (!s.air) {
      if (hold && s.stun <= 0) s.charge = Math.min(1, s.charge + dt * (0.85 + spiceBoost * 0.5) * s.chargeK);
      const target = (24 + s.charge * 16 + s.inSpice * 4) * s.speedK * (s.stun > 0 ? 0.35 : 1);
      s.speed += (target - s.speed) * Math.min(1, dt * 2.5);
      s.depth = 9 - s.charge * 5.5;
      const ty = g - s.depth;
      const oy = s.pos.y;
      s.pos.y += (ty - s.pos.y) * Math.min(1, dt * 4);
      // roccia davanti: il verme sbatte e rimbalza
      const ax = s.pos.x + fx * (s.R + 4), az = s.pos.z + fz * (s.R + 4);
      if (rockAt(ax, az) > 0.4 && s.stun <= 0) {
        // gira verso il lato con meno roccia
        const l = rockAt(s.pos.x + Math.sin(s.yaw + 1) * 14, s.pos.z + Math.cos(s.yaw + 1) * 14);
        const r = rockAt(s.pos.x + Math.sin(s.yaw - 1) * 14, s.pos.z + Math.cos(s.yaw - 1) * 14);
        s.yaw += (l < r ? 1 : -1) * 1.9;
        s.speed *= 0.25;
        s.stun = 0.9;
        s.charge = 0;
        ev.rock = true;
      } else {
        s.pos.x += fx * s.speed * dt;
        s.pos.z += fz * s.speed * dt;
      }
      if (!hold && s.charge > 0.12 && s.stun <= 0) {
        // balzo: più carica = più alto; un crinale sotto la testa aiuta
        const slope = (heightAt(s.pos.x + fx * 8, s.pos.z + fz * 8) - g) / 8;
        s.vy = (14 + s.charge * 30 + Math.min(0.7, Math.max(0, slope)) * 18) * s.jumpK;
        s.air = true;
        s.airTime = 0;
        s.peak = s.pos.y;
        ev.breach = s.charge;
        s.charge = 0;
      } else if (!hold) s.charge = Math.max(0, s.charge - dt * 2);
      s.dir.set(fx * s.speed, (s.pos.y - oy) / Math.max(dt, 1e-3), fz * s.speed).normalize();
    } else {
      s.airTime += dt;
      s.vy -= 24 * dt;
      s.pos.x += fx * s.speed * dt;
      s.pos.z += fz * s.speed * dt;
      s.pos.y += s.vy * dt;
      s.peak = Math.max(s.peak, s.pos.y);
      s.dir.set(fx * s.speed, s.vy, fz * s.speed).normalize();
      const gg = heightAt(s.pos.x, s.pos.z);
      if (s.vy < 0 && s.pos.y < gg - 1.5) {
        s.air = false;
        ev.dive = Math.min(1.6, Math.max(0.6, (s.peak - gg) / 18));
        if (rockAt(s.pos.x, s.pos.z) > 0.45) {
          ev.landRock = true;
          s.stun = 1.1;
          s.yaw += Math.PI * 0.8;
          s.speed *= 0.3;
        }
      }
    }
    // bocca: aperta in volo vicino alla superficie e in salita, chiusa sotto
    const above = s.pos.y - heightAt(s.pos.x, s.pos.z);
    const want = s.air && above > -4 ? 1 : 0;
    s.mouth += (want - s.mouth) * Math.min(1, dt * (want ? 9 : 4));

    // scia
    const dx = s.pos.x - lastX, dy = s.pos.y - lastY, dz = s.pos.z - lastZ;
    if (dx * dx + dy * dy + dz * dz > 0.36) {
      px.unshift(s.pos.x); py.unshift(s.pos.y); pz.unshift(s.pos.z);
      lastX = s.pos.x; lastY = s.pos.y; lastZ = s.pos.z;
      const need = Math.ceil((s.segCount * SPACING) / 0.6) + 20;
      if (px.length > need) px.length = py.length = pz.length = need;
    }
    draw(dt);
    return ev;
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(0, 0, 1), d3 = new THREE.Vector3();
  const tmpM = new THREE.Matrix4(), eye = new THREE.Vector3();
  let wiggle = 0;

  /** Punto della scia a distanza `dist` dalla testa. */
  function along(dist: number, out: THREE.Vector3, dir: THREE.Vector3) {
    let acc = 0;
    let x0 = s.pos.x, y0 = s.pos.y, z0 = s.pos.z;
    for (let i = 0; i < px.length; i++) {
      const x1 = px[i], y1 = py[i], z1 = pz[i];
      const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      if (acc + l >= dist && l > 1e-4) {
        const t = (dist - acc) / l;
        out.set(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t);
        dir.set(x0 - x1, y0 - y1, z0 - z1).normalize();
        return;
      }
      acc += l;
      x0 = x1; y0 = y1; z0 = z1;
    }
    out.set(x0, y0, z0);
    dir.copy(s.dir);
  }

  function draw(dt: number) {
    wiggle += dt * (s.air ? 2 : 5);
    const n = Math.min(MAX_SEG, s.segCount);
    for (let i = 0; i < n; i++) {
      const dist = s.R * 0.9 + i * SPACING;
      along(dist, v, d3);
      const t = i / n;
      const r = s.R * (1 - 0.72 * Math.pow(t, 1.6)) * (1 + 0.03 * Math.sin(wiggle - i * 0.7));
      tmpM.lookAt(eye.copy(v).add(d3), v, up);
      q.setFromRotationMatrix(tmpM);
      sc.set(r, r, Math.max(SPACING / 3.2 * 1.25, (SPACING / 3.2) * 1.35 * Math.max(1, r / 3)));
      m4.compose(v, q, sc);
      segs.setMatrixAt(i, m4);
    }
    segs.count = n;
    segs.instanceMatrix.needsUpdate = true;
    // testa
    head.position.copy(s.pos);
    tmpM.lookAt(fwd.set(0, 0, 0), d3.copy(s.dir).negate(), up);
    head.quaternion.setFromRotationMatrix(tmpM);
    head.scale.setScalar(s.R);
    for (const p of petals) {
      p.quaternion.setFromAxisAngle(p.userData.axis as THREE.Vector3, s.mouth * 1.75 + Math.sin(wiggle * 1.7) * 0.04 * s.mouth);
    }
    throatMat.emissiveIntensity = 0.25 + s.mouth * 2.2;
  }

  /** Sabbia spostata: dosso sopra la testa, cresta che resta dietro, cratere dove emerge e rientra. */
  function updateBumps(dt: number, moved: number) {
    for (let i = bumps.length - 1; i >= 0; i--) {
      bumps[i].age += dt;
      if (bumps[i].age > bumps[i].life) bumps.splice(i, 1);
    }
    const g = heightAt(s.pos.x, s.pos.z);
    const under = g - s.pos.y;
    const k = s.air ? 0 : THREE.MathUtils.clamp(1 - (under - 3) / 9, 0, 1);
    bumpDist += moved;
    if (k > 0.05 && bumpDist > 6) {
      bumpDist = 0;
      bumps.push({ x: s.pos.x, z: s.pos.z, r: s.R * 1.7, h: (0.9 + s.charge * 1.2) * k, age: 0, life: 5 });
      if (bumps.length > 40) bumps.shift();
    }
    return k;
  }
  function crater(x: number, z: number, power: number) {
    bumps.push({ x, z, r: s.R * 2.6 * power, h: -2.2 * power, age: 0, life: 4 });
    bumps.push({ x, z, r: s.R * 4.2 * power, h: 1.2 * power, age: 0, life: 4 });
  }
  /** Riempie gli uniform del terreno: dosso della testa + i punti più recenti. */
  function fillTrail(out: THREE.Vector4[], headK: number) {
    let n = 0;
    if (headK > 0.02) {
      out[n++].set(s.pos.x + s.dir.x * s.R, s.pos.z + s.dir.z * s.R, s.R * 1.7, (1.4 + s.charge * 3.2) * headK);
      // gola davanti: la sabbia si avvalla dove sta per aprirsi
      if (s.charge > 0.5) out[n++].set(s.pos.x + s.dir.x * s.R * 2.2, s.pos.z + s.dir.z * s.R * 2.2, s.R * 0.9, -(s.charge - 0.5) * 2.4 * headK);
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
    s.segCount = Math.min(MAX_SEG, s.segCount + mass);
    s.R = Math.min(7.5, 4.6 + (s.segCount - 34) * 0.035);
  }

  return { s, reset, update, grow, along, head, segs, updateBumps, crater, fillTrail };
}
export type Worm = ReturnType<typeof createWorm>;

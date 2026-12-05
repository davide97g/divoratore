// Il Divoratore: testa con tre mascelle a petalo e corone di denti, corpo ad anelli che segue la scia della testa.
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

export function createWorm(scene: THREE.Scene, sandMat: THREE.Material) {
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
  const petalMat = new THREE.MeshStandardMaterial({ color: 0x7d6a58, roughness: 0.78, side: THREE.DoubleSide });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x5a2a22, roughness: 0.6, emissive: 0x3a0c04, side: THREE.DoubleSide });
  const petals: THREE.Group[] = [];
  for (let k = 0; k < 3; k++) {
    const th = (k / 3) * Math.PI * 2;
    const piv = new THREE.Group();
    piv.position.set(Math.cos(th) * 1.05, Math.sin(th) * 1.05, 0.1);
    const geo = new THREE.ConeGeometry(1.05, 2.1, 14, 4, true, th - Math.PI / 3 + 0.03 + Math.PI / 2, (Math.PI * 2) / 3 - 0.06);
    geo.rotateX(Math.PI / 2); // punta in avanti (+Z)
    geo.translate(0, 0, 1.05);
    // la Cone ha thetaStart misurato da +Z verso X: compensato sopra con +PI/2 e il giro su X
    const outer = new THREE.Mesh(geo, petalMat);
    const inner = new THREE.Mesh(geo, innerMat);
    inner.scale.setScalar(0.94);
    outer.castShadow = true;
    outer.position.set(-Math.cos(th) * 1.05, -Math.sin(th) * 1.05, 0);
    inner.position.copy(outer.position);
    piv.add(outer, inner);
    piv.userData.axis = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0);
    head.add(piv);
    petals.push(piv);
  }
  // denti: tre corone
  const toothGeo = new THREE.ConeGeometry(0.06, 0.34, 6).rotateX(Math.PI / 2);
  const teeth = new THREE.InstancedMesh(toothGeo, new THREE.MeshStandardMaterial({ color: 0xeee2c8, roughness: 0.4 }), 3 * 30);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let n = 0;
    for (let ring = 0; ring < 3; ring++) {
      const r = 0.95 - ring * 0.2, z = 0.05 - ring * 0.35;
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * Math.PI * 2 + ring * 0.1;
        e.set(Math.sin(a) * 0.9, -Math.cos(a) * 0.9, 0);
        // dente rivolto verso il centro e un po' in avanti
        q.setFromEuler(new THREE.Euler(-Math.sin(a) * 1.1, Math.cos(a) * 1.1, 0, 'XYZ'));
        const s = 0.8 + (i % 3) * 0.25;
        m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z), q, new THREE.Vector3(s, s, s));
        teeth.setMatrixAt(n++, m);
      }
    }
  }
  head.add(teeth);
  const throat = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshStandardMaterial({ color: 0x1a0805, emissive: 0xff5a10, emissiveIntensity: 0.25 }));
  throat.position.z = -0.75;
  head.add(throat);

  // dosso di sabbia sopra la testa quando nuota vicino alla superficie
  const moundGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  {
    // profilo a campana (bordi che sfumano nel terreno) e stessa sabbia del terreno (aMix = 0)
    const p = moundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      p.setY(i, Math.exp(-r * r * 3.2));
    }
    moundGeo.computeVertexNormals();
    moundGeo.setAttribute('aMix', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  }
  const mound = new THREE.Mesh(moundGeo, sandMat);
  mound.receiveShadow = true;
  scene.add(mound);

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
      if (hold && s.stun <= 0) s.charge = Math.min(1, s.charge + dt * (0.85 + spiceBoost * 0.5));
      const target = (24 + s.charge * 16 + s.inSpice * 4) * (s.stun > 0 ? 0.35 : 1);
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
        s.vy = 14 + s.charge * 30 + Math.min(0.7, Math.max(0, slope)) * 18;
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
  const tmpM = new THREE.Matrix4();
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
      tmpM.lookAt(v.clone().add(d3), v, up);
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
      p.quaternion.setFromAxisAngle(p.userData.axis as THREE.Vector3, s.mouth * 1.05);
    }
    // dosso
    const g = heightAt(s.pos.x, s.pos.z);
    const under = g - s.pos.y;
    const k = s.air ? 0 : THREE.MathUtils.clamp(1 - (under - 3) / 8, 0, 1);
    mound.visible = false; void k;
    mound.position.set(s.pos.x + s.dir.x * 2, g - 0.4, s.pos.z + s.dir.z * 2);
    mound.scale.set(s.R * 2.6, (1.2 + s.charge * 2.6) * k + 0.01, s.R * 3.4);
    mound.rotation.y = s.yaw;
  }

  /** Allunga il verme (mangiare fa crescere). */
  function grow(mass: number) {
    s.segCount = Math.min(MAX_SEG, s.segCount + mass);
    s.R = Math.min(7.5, 4.6 + (s.segCount - 34) * 0.035);
  }

  return { s, reset, update, grow, along, head, segs };
}
export type Worm = ReturnType<typeof createWorm>;

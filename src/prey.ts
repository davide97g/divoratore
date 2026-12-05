// Prede del deserto, costruite in codice: mietitrici di spezia (col trasportatore che arriva a salvarle),
// carovane di cingolati, pellegrini a piedi coi battitori, ricognitori in volo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, rockAt, spiceAt } from './world';
import type { Fx } from './fx';

export type Kind = 'harvester' | 'carrier' | 'truck' | 'walker' | 'thumper' | 'drone' | 'hunter' | 'mine';

export const INFO: Record<Kind, { pts: number; food: number; mass: number; radius: number; name: string }> = {
  harvester: { pts: 500, food: 40, mass: 6, radius: 9, name: 'Mietitrice' },
  carrier: { pts: 900, food: 30, mass: 5, radius: 11, name: 'Trasportatore' },
  truck: { pts: 80, food: 9, mass: 1, radius: 4, name: 'Cingolato' },
  walker: { pts: 20, food: 3, mass: 0.25, radius: 1.5, name: 'Pellegrino' },
  thumper: { pts: 10, food: 1, mass: 0, radius: 1.5, name: 'Battitore' },
  drone: { pts: 150, food: 6, mass: 1, radius: 4, name: 'Ricognitore' },
  hunter: { pts: 250, food: 10, mass: 1.5, radius: 4, name: 'Cacciatore' },
  mine: { pts: 0, food: -22, mass: 0, radius: 2.5, name: 'Carica sonica' },
};

export type Ent = {
  id: number;
  kind: Kind;
  g: THREE.Group;
  x: number; y: number; z: number;
  yaw: number;
  speed: number;
  state: 'idle' | 'alert' | 'lift' | 'gone' | 'eaten' | 'safe';
  t: number;
  alertT: number;
  lamps: THREE.Mesh[];
  lights: THREE.Mesh[];
  group?: Ent[];   // convoglio / gruppo
  leader?: Ent;
  trail?: number[];
  target?: Ent;    // trasportatore -> mietitrice
  carrier?: Ent;
  home?: { x: number; z: number };
  alt?: number;
  piston?: THREE.Object3D;
  golden?: boolean;
  beam?: THREE.Mesh;
  dropT?: number;
};

// ---------- kit ----------
const matCache = new Map<string, THREE.Material>();
let ENV: THREE.Texture | null = null;
function mat(color: number, rough = 0.7, metal = 0.3, emissive = 0) {
  const key = `${color}|${rough}|${metal}|${emissive}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive || 0x000000, emissiveIntensity: emissive ? 2.2 : 1, envMap: ENV, envMapIntensity: 0.35 });
    matCache.set(key, m);
  }
  return m;
}
function box(g: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  g.add(mesh);
  return mesh;
}
function cyl(g: THREE.Object3D, r: number, h: number, x: number, y: number, z: number, m: THREE.Material, axis: 'x' | 'y' | 'z' = 'y', seg = 12) {
  const geo = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}
function sphere(g: THREE.Object3D, r: number, x: number, y: number, z: number, m: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

const PAINT = 0xc98b3c, DARK = 0x3b3631, STEEL = 0x8a8680, RUST = 0x8a4a28, GLASS = 0x223038;

function buildHarvester(): { g: THREE.Group; lamps: THREE.Mesh[]; lights: THREE.Mesh[] } {
  const g = new THREE.Group();
  const paint = mat(PAINT, 0.6, 0.35), dark = mat(DARK, 0.8, 0.4), steel = mat(STEEL, 0.45, 0.7), rust = mat(RUST, 0.85, 0.2);
  // cingoli
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      box(g, 3.4, 3.4, 8.5, sx * 6.4, 1.7, sz * 6, dark);
      for (let i = 0; i < 8; i++) box(g, 3.6, 0.35, 0.5, sx * 6.4, 0.2, sz * 6 - 3.8 + i * 1.1, steel, false);
    }
  // scafo
  box(g, 11, 5.5, 22, 0, 6.2, 0, paint);
  box(g, 11.4, 0.6, 22.4, 0, 9.1, 0, dark);
  box(g, 9, 3, 16, 0, 10.9, -2, paint);
  // fasce di ruggine e pannelli
  box(g, 11.1, 1, 22.1, 0, 4.2, 0, rust);
  for (let i = 0; i < 5; i++) box(g, 0.15, 4.5, 3.2, 5.6, 6.4, -8 + i * 4, dark, false);
  for (let i = 0; i < 5; i++) box(g, 0.15, 4.5, 3.2, -5.6, 6.4, -8 + i * 4, dark, false);
  // cabina con vetri
  box(g, 7, 3, 4.5, 0, 12.4, 8.4, paint);
  const glass = new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.15, metalness: 0.6, emissive: 0xffd28a, emissiveIntensity: 0 });
  box(g, 6.4, 1.4, 0.2, 0, 12.8, 10.7, glass, false);
  // bocca aspirante davanti
  const scoop = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 4, 4, 1, true), dark);
  scoop.rotation.set(Math.PI / 2, Math.PI / 4, 0);
  scoop.position.set(0, 2.6, 12.8);
  g.add(scoop);
  // nastro trasportatore e silos
  cyl(g, 2, 7, -2.6, 15, -5, steel);
  cyl(g, 2, 7, 2.6, 15, -5, steel);
  box(g, 1.6, 1.6, 14, 0, 14.6, 1, rust).rotation.x = -0.18;
  // camini
  cyl(g, 0.7, 6, -4, 13.5, -9.5, dark);
  cyl(g, 0.7, 6, 4, 13.5, -9.5, dark);
  // ganci per il trasportatore
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.5, 1.6, sx * 3.5, 13.2, sz * 7, steel);
  // fari rotanti (lampeggiano in allarme)
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xff8a20, emissive: 0xff7a10, emissiveIntensity: 0.3 });
  const lamps = [sphere(g, 0.6, -4.6, 12.6, 9.6, lampMat), sphere(g, 0.6, 4.6, 12.6, 9.6, lampMat.clone())];
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xfff0c0, emissiveIntensity: 0.2 });
  const lights = [box(g, 1.2, 0.8, 0.3, -3.5, 8, 11.1, lightMat, false), box(g, 1.2, 0.8, 0.3, 3.5, 8, 11.1, lightMat, false)];
  return { g, lamps, lights: [lights[0], lights[1]] };
}

function buildCarrier(): THREE.Group {
  const g = new THREE.Group();
  const hull = mat(0x6b7178, 0.5, 0.6), dark = mat(0x2c2f33, 0.6, 0.5), stripe = mat(0xd8d2c4, 0.6, 0.2);
  box(g, 6, 4, 34, 0, 0, 0, hull);
  box(g, 4.4, 2.5, 8, 0, 1.4, 14, hull);
  box(g, 40, 0.8, 7, 0, 0.8, -2, hull);
  box(g, 40.2, 0.3, 1.2, 0, 1.3, -2, stripe);
  const glow = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x9fd8ff, emissiveIntensity: 3 });
  for (const sx of [-17, -9, 9, 17]) {
    cyl(g, 2, 3.2, sx, 0, -2, dark);
    const d = new THREE.Mesh(new THREE.CircleGeometry(1.7, 16), glow);
    d.rotation.x = Math.PI / 2;
    d.position.set(sx, -1.65, -2);
    g.add(d);
  }
  // cavi verso i ganci
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = cyl(g, 0.18, 9, sx * 3.5, -6.5, sz * 7 - 1, dark);
    c.userData.cable = true;
  }
  box(g, 1, 6, 4, 0, 3, -15, hull);
  return g;
}

function buildTruck(): { g: THREE.Group; lights: THREE.Mesh[] } {
  const g = new THREE.Group();
  const body = mat(0xd9cbb0, 0.65, 0.2), dark = mat(DARK, 0.85, 0.3), stripe = mat(0xb5532a, 0.6, 0.2);
  for (const sx of [-1, 1]) for (const z of [-2.8, 0, 2.8]) cyl(g, 1.1, 0.9, sx * 2, 1.1, z, dark, 'x');
  box(g, 4, 2.6, 9, 0, 2.6, 0, body);
  box(g, 3.6, 1.8, 3.2, 0, 4.6, 2.6, body);
  box(g, 4.05, 0.5, 9.05, 0, 3.2, 0, stripe);
  box(g, 3.4, 0.8, 0.15, 0, 4.9, 4.22, new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.15, metalness: 0.6 }), false);
  box(g, 3, 1.4, 4, 0, 4.6, -2.4, dark);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xfff0c0, emissiveIntensity: 0.2 });
  const lights = [box(g, 0.7, 0.5, 0.2, -1.4, 3.4, 4.55, lightMat, false), box(g, 0.7, 0.5, 0.2, 1.4, 3.4, 4.55, lightMat, false)];
  return { g, lights };
}

const CLOAKS = [0x4a3b2e, 0x5b4a3a, 0x3e4450, 0x6b5440, 0x2f3a3a];
function buildWalker(i: number): THREE.Group {
  const g = new THREE.Group();
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 7), mat(CLOAKS[i % CLOAKS.length], 0.95, 0));
  cloak.position.y = 0.8;
  cloak.castShadow = true;
  g.add(cloak);
  sphere(g, 0.28, 0, 1.75, 0, mat(0x5b4a3a, 0.9, 0));
  const pack = box(g, 0.5, 0.6, 0.3, 0, 1.15, -0.35, mat(0x7a5a3a, 0.9, 0));
  pack.castShadow = true;
  return g;
}

function buildThumper(): { g: THREE.Group; piston: THREE.Object3D } {
  const g = new THREE.Group();
  const steel = mat(STEEL, 0.4, 0.8), dark = mat(DARK, 0.7, 0.5);
  cyl(g, 0.12, 3, 0, 1.2, 0, steel);
  for (let i = 0; i < 3; i++) {
    const leg = cyl(g, 0.06, 1.6, 0, 0.6, 0, dark);
    leg.rotation.set(0.5 * Math.cos((i / 3) * 6.28), 0, 0.5 * Math.sin((i / 3) * 6.28));
  }
  const piston = cyl(g, 0.32, 0.7, 0, 2.6, 0, dark);
  return { g, piston };
}

function buildDrone(): { g: THREE.Group; lights: THREE.Mesh[] } {
  const g = new THREE.Group();
  const hull = mat(0x9a948a, 0.45, 0.6), dark = mat(DARK, 0.6, 0.5);
  box(g, 2.2, 1.6, 6, 0, 0, 0, hull);
  box(g, 1.8, 1.1, 1.6, 0, 0.3, 3.2, mat(GLASS, 0.15, 0.6));
  for (const sx of [-1, 1]) {
    box(g, 4, 0.25, 1.4, sx * 2.8, 0.4, -0.5, hull);
    const wing = box(g, 5.5, 0.08, 1.2, sx * 3.5, 1.1, -0.5, dark);
    wing.userData.flap = sx;
  }
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xfff0c0, emissiveIntensity: 0.3 });
  const spot = new THREE.Mesh(new THREE.ConeGeometry(9, 26, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  spot.position.set(0, -13, 2);
  g.add(spot);
  const lamp = box(g, 0.8, 0.3, 0.8, 0, -0.85, 2, lightMat, false);
  return { g, lights: [lamp, spot as unknown as THREE.Mesh] };
}

function buildHunter(): { g: THREE.Group; lamps: THREE.Mesh[]; dish: THREE.Object3D } {
  const g = new THREE.Group();
  const body = mat(0x4a4d52, 0.5, 0.55), dark = mat(DARK, 0.85, 0.3), red = mat(0xb8321e, 0.55, 0.2);
  for (const sx of [-1, 1]) for (const z of [-1.8, 1.8]) cyl(g, 0.95, 0.8, sx * 1.9, 0.95, z, dark, 'x');
  box(g, 3.2, 1.2, 6, 0, 1.6, 0, body);
  box(g, 3.25, 0.35, 6.05, 0, 2.05, 0, red);
  box(g, 2.4, 1.1, 2.2, 0, 2.6, 0.6, body);
  box(g, 2.2, 0.6, 0.12, 0, 2.75, 1.72, mat(GLASS, 0.15, 0.6), false);
  // rastrelliera delle cariche dietro
  for (let i = 0; i < 3; i++) cyl(g, 0.32, 0.9, -0.8 + i * 0.8, 2.4, -2.2, red);
  const dish = new THREE.Group();
  dish.position.set(0, 3.4, -0.6);
  cyl(dish, 0.08, 0.8, 0, 0, 0, dark);
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 6, 0, Math.PI * 2, 0, Math.PI / 3), mat(0xc8c4bc, 0.4, 0.7));
  d.rotation.x = Math.PI / 2;
  d.position.set(0, 0.45, 0);
  dish.add(d);
  g.add(dish);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 0.5 });
  const lamps = [sphere(g, 0.25, 0, 3.25, 0.2, lampMat)];
  return { g, lamps, dish };
}

function buildMine(): { g: THREE.Group; lamps: THREE.Mesh[] } {
  const g = new THREE.Group();
  const red = mat(0xb8321e, 0.5, 0.4), steel = mat(STEEL, 0.4, 0.8);
  cyl(g, 0.55, 1.1, 0, 0.45, 0, red);
  cyl(g, 0.65, 0.18, 0, 1.0, 0, steel);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 5), steel);
    sp.position.set(Math.cos(a) * 0.6, 0.55, Math.sin(a) * 0.6);
    sp.rotation.set(Math.sin(a) * 1.4, 0, -Math.cos(a) * 1.4);
    g.add(sp);
  }
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 1 });
  const lamps = [sphere(g, 0.22, 0, 1.2, 0, lampMat)];
  return { g, lamps };
}

// ---------- gestione ----------
export function createPrey(scene: THREE.Scene, fx: Fx, env: THREE.Texture) {
  ENV = env;
  const ents: Ent[] = [];
  let nid = 1;
  let night = 0;

  /**
   * Fonde i pezzi fermi di un modello in una mesh per materiale: un cingolato passa da ~20 a ~5 chiamate di disegno.
   * Restano separati i pezzi che si muovono o cambiano luce (fari, lampeggianti, antenne, cavi, ali, fascio).
   */
  function bake(g: THREE.Group, keep: Set<THREE.Object3D>) {
    const groups = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; shadow: boolean }>();
    for (const c of [...g.children]) {
      const m = c as THREE.Mesh;
      if (!m.isMesh || keep.has(m) || m.userData.flap || m.userData.cable || m.userData.dyn || Array.isArray(m.material)) continue;
      m.updateMatrix();
      const geo = (m.geometry.index ? m.geometry : m.geometry).clone().applyMatrix4(m.matrix);
      if (geo.attributes.color) geo.deleteAttribute('color');
      let e = groups.get(m.material as THREE.Material);
      if (!e) groups.set(m.material as THREE.Material, (e = { geos: [], shadow: false }));
      e.geos.push(geo.index ? geo : geo);
      e.shadow ||= m.castShadow;
      g.remove(m);
      m.geometry.dispose();
    }
    for (const [mat, e] of groups) {
      const merged = mergeGeometries(e.geos.map((x) => (x.index ? x.toNonIndexed() : x)), false);
      for (const x of e.geos) x.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = e.shadow;
      g.add(mesh);
    }
  }

  function add(kind: Kind, g: THREE.Group, x: number, z: number, yaw: number, extra: Partial<Ent> = {}): Ent {
    const e: Ent = { id: nid++, kind, g, x, y: heightAt(x, z), z, yaw, speed: 0, state: 'idle', t: Math.random() * 10, alertT: 0, lamps: [], lights: [], ...extra };
    bake(g, new Set<THREE.Object3D>([...e.lamps, ...e.lights, ...(e.piston ? [e.piston] : []), ...(e.beam ? [e.beam] : [])]));
    scene.add(g);
    ents.push(e);
    return e;
  }

  let arena: { x: number; z: number; r: number } | null = null;
  let dense = 0;
  /** Caverna: le prede nascono e restano dentro l'arena. */
  function setArena(a: { x: number; z: number; r: number } | null) { arena = a; }
  /** Stadio gigante: più prede attorno. */
  function setDense(d: number) { dense = d; }

  function randomRing(cx: number, cz: number, r0: number, r1: number, ok: (x: number, z: number) => boolean) {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (ok(x, z)) return { x, z };
    }
    return null;
  }

  function spawnHarvester(cx: number, cz: number, r0 = 220, r1 = 650) {
    const p = randomRing(cx, cz, r0, r1, (x, z) => spiceAt(x, z) > 0.55 && rockAt(x, z) === 0);
    if (!p) return;
    const h = buildHarvester();
    add('harvester', h.g, p.x, p.z, Math.random() * 6.28, { lamps: h.lamps, lights: h.lights, speed: 2.5, home: p });
  }
  function spawnConvoy(cx: number, cz: number, r0 = 200, r1 = 600, size = 0) {
    const p = randomRing(cx, cz, r0, r1, (x, z) => rockAt(x, z) === 0);
    if (!p) return;
    const yaw = Math.random() * 6.28;
    const n = size || 3 + Math.floor(Math.random() * 3);
    const group: Ent[] = [];
    let leader: Ent | undefined;
    for (let i = 0; i < n; i++) {
      const t = buildTruck();
      const x = p.x - Math.sin(yaw) * i * 14, z = p.z - Math.cos(yaw) * i * 14;
      const e = add('truck', t.g, x, z, yaw, { lights: t.lights, speed: 9, group, leader, trail: leader ? undefined : [] });
      if (!leader) leader = e;
      group.push(e);
    }
  }
  function spawnWalkers(cx: number, cz: number, r0 = 150, r1 = 500) {
    const p = randomRing(cx, cz, r0, r1, (x, z) => rockAt(x, z) === 0);
    if (!p) return;
    const n = 4 + Math.floor(Math.random() * 4);
    const yaw = Math.random() * 6.28;
    const group: Ent[] = [];
    for (let i = 0; i < n; i++) {
      const e = add('walker', buildWalker(i), p.x + (Math.random() - 0.5) * 8, p.z + (Math.random() - 0.5) * 8, yaw, { speed: 1.6, group });
      group.push(e);
    }
    // a volte piantano un battitore per attirare il verme lontano
    if (Math.random() < 0.7) {
      const a = yaw + (Math.random() - 0.5) * 2, d = 90 + Math.random() * 60;
      const tx = p.x + Math.sin(a) * d, tz = p.z + Math.cos(a) * d;
      if (rockAt(tx, tz) === 0) {
        const t = buildThumper();
        add('thumper', t.g, tx, tz, 0, { piston: t.piston });
      }
    }
  }
  function spawnDrone(cx: number, cz: number) {
    const p = randomRing(cx, cz, 250, 500, () => true);
    if (!p) return;
    const d = buildDrone();
    add('drone', d.g, p.x, p.z, Math.random() * 6.28, { lights: d.lights, speed: 18, alt: 16 + Math.random() * 10, home: p });
  }
  function spawnHunter(cx: number, cz: number, near?: { x: number; z: number }) {
    const p = near
      ? { x: near.x + (Math.random() - 0.5) * 50, z: near.z + (Math.random() - 0.5) * 50 }
      : randomRing(cx, cz, 300, 600, (x, z) => rockAt(x, z) === 0);
    if (!p || rockAt(p.x, p.z) > 0.05) return;
    const h = buildHunter();
    const e = add('hunter', h.g, p.x, p.z, Math.random() * 6.28, { lamps: h.lamps, speed: 12, dropT: 2, piston: h.dish });
    if (near) e.home = { x: near.x, z: near.z };
  }
  function dropMine(x: number, z: number) {
    if (rockAt(x, z) > 0.05) return;
    const m = buildMine();
    add('mine', m.g, x, z, 0, { lamps: m.lamps });
  }
  /** Mietitrice d'oro: piena di spezia, fascio di luce verso il cielo, scortata da due cacciatori. */
  function spawnGolden(cx: number, cz: number): Ent | null {
    const p = randomRing(cx, cz, 280, 520, (x, z) => spiceAt(x, z) > 0.5 && rockAt(x, z) === 0);
    if (!p) return null;
    const h = buildHarvester();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc23a, roughness: 0.3, metalness: 0.85, envMap: ENV, envMapIntensity: 1.2 });
    h.g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.MeshStandardMaterial).color?.getHex() === PAINT) m.material = gold;
    });
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5, 5, 400, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
    );
    beam.position.y = 200;
    h.g.add(beam);
    const e = add('harvester', h.g, p.x, p.z, Math.random() * 6.28, { lamps: h.lamps, lights: h.lights, speed: 2.5, home: p, golden: true, beam });
    spawnHunter(cx, cz, p);
    spawnHunter(cx, cz, p);
    return e;
  }

  /** Una carica, un ricognitore e un trasportatore vicino al punto: solo per compilare gli shader all'avvio. */
  function prewarm(x: number, z: number) {
    dropMine(x + 20, z);
    spawnDrone(x, z);
    const h = ents.find((e) => e.kind === 'harvester');
    if (h) callCarrier(h);
  }

  function callCarrier(h: Ent) {
    const a = Math.random() * 6.28;
    const g = buildCarrier();
    const x = h.x + Math.cos(a) * 700, z = h.z + Math.sin(a) * 700;
    const c = add('carrier', g, x, z, 0, { target: h, alt: 180, speed: 55 });
    c.y = heightAt(h.x, h.z) + 180;
    h.carrier = c;
  }

  function remove(e: Ent) {
    scene.remove(e.g);
    const i = ents.indexOf(e);
    if (i >= 0) ents.splice(i, 1);
    if (e.group) {
      const j = e.group.indexOf(e);
      if (j >= 0) e.group.splice(j, 1);
      // il convoglio perde il capofila: il prossimo prende il suo posto
      if (e.kind === 'truck' && !e.leader && e.group.length) {
        const nl = e.group[0];
        nl.leader = undefined;
        nl.trail = e.trail ?? [];
        for (const o of e.group) if (o !== nl) o.leader = nl;
      }
    }
    if (e.kind === 'harvester' && e.carrier && e.carrier.state !== 'eaten') e.carrier.target = undefined;
  }

  /** Allarme: il verme ha fatto rumore vicino. */
  function alert(e: Ent) {
    if (e.state !== 'idle') return;
    e.state = 'alert';
    e.alertT = 0;
    if (e.kind === 'harvester' && !e.carrier) callCarrier(e);
    if (e.group) for (const o of e.group) if (o.state === 'idle') { o.state = 'alert'; o.alertT = 0; }
  }

  const SAFE_ROCK = 0.55;

  /**
   * wx, wz: testa del verme; noise: raggio entro cui le prede lo sentono.
   * storm: in tempesta le prede si fermano (non vedono niente).
   */
  function update(dt: number, wx: number, wz: number, noise: number, storm: number, time: number, elapsed: number) {
    // popolazione attorno al verme
    let spawned = false;
    const once = (f: () => void) => { if (!spawned) { spawned = true; f(); } };
    const count = (k: Kind) => ents.reduce((n, e) => n + (e.kind === k && e.state !== 'gone' ? 1 : 0), 0);
    if (arena) {
      // caverna: pellegrini e qualche piccolo convoglio, dentro l'arena e non addosso al verme
      const a = arena;
      const inside = (r0: number) => {
        for (let i = 0; i < 30; i++) {
          const ang = Math.random() * Math.PI * 2, r = r0 + Math.random() * (a.r - 60 - r0);
          const x = a.x + Math.cos(ang) * r, z = a.z + Math.sin(ang) * r;
          if (Math.hypot(x - wx, z - wz) > 50) return { x, z };
        }
        return null;
      };
      if (ents.filter((e) => e.kind === 'walker').length < 22) once(() => { const p = inside(10); if (p) spawnWalkers(p.x, p.z, 0, 1); });
      if (ents.filter((e) => e.kind === 'truck' && !e.leader).length < 2) once(() => { const p = inside(20); if (p) spawnConvoy(p.x, p.z, 0, 1, 2); });
    } else {
    if (count('harvester') < 3 + dense * 2) once(() => spawnHarvester(wx, wz));
    if (ents.filter((e) => e.kind === 'truck' && !e.leader).length < 2 + dense) once(() => spawnConvoy(wx, wz));
    if (ents.filter((e) => e.kind === 'walker').length < 14 + dense * 8) once(() => spawnWalkers(wx, wz));
    }
    if (!arena && elapsed > 45 && count('drone') < 2 + Math.min(2, Math.floor(elapsed / 120))) once(() => spawnDrone(wx, wz));
    if (!arena && elapsed > 50 && count('hunter') < Math.min(4, 1 + Math.floor((elapsed - 50) / 80))) once(() => spawnHunter(wx, wz));

    for (let i = ents.length - 1; i >= 0; i--) {
      const e = ents[i];
      e.t += dt;
      const dx = e.x - wx, dz = e.z - wz;
      const dist = Math.hypot(dx, dz);
      if (dist > 1100 && e.kind !== 'carrier' && !e.golden) {
        remove(e);
        continue;
      }
      if (e.state === 'idle' && dist < noise && e.kind !== 'thumper' && e.kind !== 'carrier' && e.kind !== 'mine') alert(e);
      e.alertT += dt;
      const frozen = storm > 0.6 && e.kind !== 'carrier' && e.kind !== 'drone' && e.kind !== 'mine';
      switch (e.kind) {
        case 'harvester': {
          if (e.state === 'lift') {
            const c = e.carrier;
            if (!c || c.state === 'eaten') {
              // il trasportatore è stato mangiato: la mietitrice ricade
              e.y = Math.max(heightAt(e.x, e.z), e.y - 30 * dt);
              if (e.y <= heightAt(e.x, e.z) + 0.1) { e.state = 'alert'; fx.sandBurst(e.x, e.z, 1.2); }
            } else {
              e.x = c.x; e.z = c.z; e.y = c.y - 14; e.yaw = c.yaw;
            }
            break;
          }
          if (!frozen) {
            const sp = e.state === 'alert' ? 5 : 2.5;
            // resta nel campo di spezia: se esce, gira
            if (spiceAt(e.x + Math.sin(e.yaw) * 30, e.z + Math.cos(e.yaw) * 30) < 0.3 || rockAt(e.x + Math.sin(e.yaw) * 30, e.z + Math.cos(e.yaw) * 30) > 0.1) e.yaw += dt * 0.8;
            else e.yaw += Math.sin(e.t * 0.13) * dt * 0.1;
            e.x += Math.sin(e.yaw) * sp * dt;
            e.z += Math.cos(e.yaw) * sp * dt;
          }
          e.y = heightAt(e.x, e.z);
          if (Math.random() < dt * 6) fx.dust(e.x - Math.sin(e.yaw) * 12, e.y + 2, e.z - Math.cos(e.yaw) * 12, 2.2, 0xc4501c);
          if (Math.random() < dt * 4) fx.dust(e.x + Math.sin(e.yaw) * 13, e.y + 1, e.z + Math.cos(e.yaw) * 13, 2.5);
          const blink = e.state === 'alert' ? (Math.sin(e.t * 14) > 0 ? 4 : 0.2) : 0.3 + night * 1.5;
          (e.lamps[0].material as THREE.MeshStandardMaterial).emissiveIntensity = blink;
          (e.lamps[1].material as THREE.MeshStandardMaterial).emissiveIntensity = e.state === 'alert' ? 4.2 - blink : blink;
          break;
        }
        case 'carrier': {
          const h = e.target;
          if (h && h.state !== 'eaten' && h.state !== 'gone') {
            const gy = heightAt(h.x, h.z);
            if (h.state !== 'lift') {
              const tx = h.x, tz = h.z;
              const ddx = tx - e.x, ddz = tz - e.z, dd = Math.hypot(ddx, ddz);
              const ty = dd > 60 ? gy + 90 : gy + 14 + 13;
              e.yaw = Math.atan2(ddx, ddz);
              const sp = Math.min(e.speed, dd * 1.2 + 4);
              if (dd > 0.5) { e.x += (ddx / dd) * sp * dt; e.z += (ddz / dd) * sp * dt; }
              e.y += (ty - e.y) * Math.min(1, dt * (dd > 60 ? 0.6 : 1.4));
              if (dd < 2 && Math.abs(e.y - ty) < 2.5) { h.state = 'lift'; e.alertT = 0; }
            } else {
              // sale e se ne va
              e.y += Math.min(14, 4 + e.alertT * 3) * dt;
              e.x += Math.sin(e.yaw) * Math.min(40, e.alertT * 4) * dt;
              e.z += Math.cos(e.yaw) * Math.min(40, e.alertT * 4) * dt;
              if (e.alertT < 3 && Math.random() < dt * 30) fx.dust(e.x + (Math.random() - 0.5) * 30, gy + 1, e.z + (Math.random() - 0.5) * 30, 3);
              if (e.y > gy + 260) { h.state = 'gone'; remove(h); remove(e); }
            }
          } else {
            e.y += 10 * dt;
            e.x += Math.sin(e.yaw) * 40 * dt;
            e.z += Math.cos(e.yaw) * 40 * dt;
            if (e.y > heightAt(e.x, e.z) + 300 || dist > 1400) remove(e);
          }
          for (const c of e.g.children) if (c.userData.cable) c.visible = !!(h && h.state === 'lift');
          break;
        }
        case 'truck': {
          if (frozen) break;
          const sp = e.state === 'alert' ? 15 : 9;
          if (!e.leader) {
            // capofila: vaga evitando la roccia; in allarme scappa via dal verme
            const ax = e.x + Math.sin(e.yaw) * 25, az = e.z + Math.cos(e.yaw) * 25;
            if (rockAt(ax, az) > 0.05) e.yaw += dt * 1.6;
            else if (e.state === 'alert') {
              const away = Math.atan2(dx, dz);
              let d = away - e.yaw;
              d = Math.atan2(Math.sin(d), Math.cos(d));
              e.yaw += THREE.MathUtils.clamp(d, -dt * 0.9, dt * 0.9);
            } else e.yaw += Math.sin(e.t * 0.2 + e.id) * dt * 0.15;
            e.x += Math.sin(e.yaw) * sp * dt;
            e.z += Math.cos(e.yaw) * sp * dt;
            e.trail!.unshift(e.x, e.z);
            if (e.trail!.length > 1200) e.trail!.length = 1200;
          } else {
            // seguono la scia del capofila a 14 m l'uno dall'altro
            const L = e.leader, tr = L.trail!;
            const idx = L.group!.indexOf(e);
            const want = idx * 14;
            let acc = 0, px = L.x, pz = L.z, tx = px, tz = pz;
            for (let k = 0; k < tr.length; k += 2) {
              const l = Math.hypot(tr[k] - px, tr[k + 1] - pz);
              if (acc + l >= want) { const t = (want - acc) / Math.max(l, 1e-4); tx = px + (tr[k] - px) * t; tz = pz + (tr[k + 1] - pz) * t; break; }
              acc += l; px = tr[k]; pz = tr[k + 1]; tx = px; tz = pz;
            }
            const ddx = tx - e.x, ddz = tz - e.z;
            if (Math.hypot(ddx, ddz) > 0.05) e.yaw = Math.atan2(ddx, ddz);
            const k = Math.min(1, dt * 3);
            e.x += ddx * k; e.z += ddz * k;
          }
          e.y = heightAt(e.x, e.z);
          if (Math.random() < dt * 5) fx.dust(e.x - Math.sin(e.yaw) * 5, e.y + 0.8, e.z - Math.cos(e.yaw) * 5, 1.2);
          break;
        }
        case 'walker': {
          if (frozen || e.state === 'safe') { e.y = heightAt(e.x, e.z); break; }
          let sp = 1.6;
          if (e.state === 'alert') {
            // corrono verso la roccia più vicina (lì il verme non arriva)
            if (!e.home) {
              let best: { x: number; z: number } | null = null, bd = 1e9;
              for (let k = 0; k < 48; k++) {
                const a = (k / 48) * Math.PI * 2;
                for (const r of [30, 60, 100, 150, 220]) {
                  const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
                  if (rockAt(x, z) > 0.8 && r < bd) { bd = r; best = { x, z }; }
                }
              }
              e.home = best ?? { x: e.x + dx, z: e.z + dz };
            }
            const ddx = e.home.x - e.x, ddz = e.home.z - e.z;
            e.yaw = Math.atan2(ddx, ddz);
            sp = 4.2;
            if (rockAt(e.x, e.z) > SAFE_ROCK + 0.2) e.state = 'safe';
          } else e.yaw += Math.sin(e.t * 0.5 + e.id) * dt * 0.2;
          // passo irregolare (per non chiamare il verme)
          const step = 0.6 + 0.4 * Math.abs(Math.sin(e.t * 2.7 + e.id));
          e.x += Math.sin(e.yaw) * sp * step * dt;
          e.z += Math.cos(e.yaw) * sp * step * dt;
          e.y = heightAt(e.x, e.z);
          break;
        }
        case 'thumper': {
          e.y = heightAt(e.x, e.z);
          const ph = (e.t * 1.1) % 1;
          if (e.piston) e.piston.position.y = 2.6 + (ph < 0.15 ? -0.9 * (1 - ph / 0.15) : 0) + 0.2;
          if (ph < dt * 1.1 + 0.001) fx.dust(e.x, e.y + 0.3, e.z, 1.5);
          if (e.t > 50) { remove(e); continue; }
          break;
        }
        case 'hunter': {
          if (e.piston) e.piston.rotation.y += dt * (e.state === 'alert' ? 6 : 1.5);
          (e.lamps[0].material as THREE.MeshStandardMaterial).emissiveIntensity = e.state === 'alert' ? (Math.sin(e.t * 10) > 0 ? 4 : 0.3) : 0.5 + night * 2;
          if (frozen) { e.y = heightAt(e.x, e.z); break; }
          let tx: number, tz: number, sp: number;
          if (e.state === 'alert') {
            // insegue il rumore del verme e semina cariche soniche sul suo percorso
            tx = wx; tz = wz; sp = 15;
            e.dropT = (e.dropT ?? 3) - dt;
            if (e.dropT <= 0 && dist < 260) { dropMine(e.x - Math.sin(e.yaw) * 4, e.z - Math.cos(e.yaw) * 4); e.dropT = 3.2 + Math.random() * 1.5; }
            if (dist < 45) { tx = e.x + dx; tz = e.z + dz; } // troppo vicino: si allontana
          } else {
            const h = e.home ?? { x: e.x, z: e.z };
            const a = e.t * 0.12 + e.id;
            tx = h.x + Math.cos(a) * 60; tz = h.z + Math.sin(a) * 60; sp = 8;
          }
          const want = Math.atan2(tx - e.x, tz - e.z);
          let d = want - e.yaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          if (rockAt(e.x + Math.sin(e.yaw) * 18, e.z + Math.cos(e.yaw) * 18) > 0.05) e.yaw += dt * 2;
          else e.yaw += THREE.MathUtils.clamp(d, -dt * 1.6, dt * 1.6);
          e.x += Math.sin(e.yaw) * sp * dt;
          e.z += Math.cos(e.yaw) * sp * dt;
          e.y = heightAt(e.x, e.z);
          if (Math.random() < dt * 7) fx.dust(e.x - Math.sin(e.yaw) * 3, e.y + 0.6, e.z - Math.cos(e.yaw) * 3, 1);
          break;
        }
        case 'mine': {
          e.y = heightAt(e.x, e.z);
          (e.lamps[0].material as THREE.MeshStandardMaterial).emissiveIntensity = (e.t * 2) % 1 < 0.25 ? 5 : 0.4;
          if (e.t > 45) { remove(e); continue; }
          break;
        }
        case 'drone': {
          // gira in cerchio sopra la zona; in allarme insegue il verme da lontano
          const h = e.home!;
          if (e.state === 'alert') { h.x += (wx - h.x) * dt * 0.3; h.z += (wz - h.z) * dt * 0.3; }
          const a = e.t * 0.25 + e.id;
          const tx = h.x + Math.cos(a) * 70, tz = h.z + Math.sin(a) * 70;
          const ddx = tx - e.x, ddz = tz - e.z;
          e.yaw = Math.atan2(ddx, ddz);
          const d = Math.hypot(ddx, ddz);
          if (d > 0.1) { e.x += (ddx / d) * Math.min(e.speed, d * 2) * dt; e.z += (ddz / d) * Math.min(e.speed, d * 2) * dt; }
          e.y = Math.max(heightAt(e.x, e.z), heightAt(tx, tz)) + (e.alt ?? 18) + Math.sin(e.t * 1.3) * 1.5;
          for (const c of e.g.children) if (c.userData.flap) c.rotation.z = Math.sin(e.t * 40) * 0.25 * c.userData.flap;
          const spot = e.lights[1];
          if (spot) ((spot as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = night * 0.09 + storm * 0.04;
          break;
        }
      }
      e.g.position.set(e.x, e.y, e.z);
      e.g.rotation.y = e.yaw;
      // inclinazione sul pendio (veicoli a terra)
      if (e.beam) e.beam.rotation.y += dt * 0.5;
      if (e.kind === 'harvester' && e.state !== 'lift' || e.kind === 'truck' || e.kind === 'hunter') {
        const f = 6;
        const hf = heightAt(e.x + Math.sin(e.yaw) * f, e.z + Math.cos(e.yaw) * f), hb = heightAt(e.x - Math.sin(e.yaw) * f, e.z - Math.cos(e.yaw) * f);
        e.g.rotation.x = -Math.atan2(hf - hb, 2 * f);
      }
      if (e.kind === 'walker') e.g.position.y += Math.abs(Math.sin(e.t * (e.state === 'alert' ? 12 : 6))) * 0.12;
      if (e.kind === 'harvester' && e.state === 'alert' && e.state === 'alert') e.g.position.x += Math.sin(e.t * 50) * 0.05;
      void time;
    }
  }

  function setNight(k: number) {
    night = k;
    for (const e of ents) for (const l of e.lights) {
      const m = l.material as THREE.MeshStandardMaterial;
      if (m.emissiveIntensity !== undefined && !(m instanceof THREE.MeshBasicMaterial)) m.emissiveIntensity = 0.2 + k * 3.5;
    }
  }

  function clear() {
    for (const e of [...ents]) remove(e);
  }

  return { ents, update, remove, alert, setNight, clear, setArena, setDense, spawnHarvester, spawnConvoy, spawnWalkers, spawnGolden, spawnHunter, prewarm };
}
export type Prey = ReturnType<typeof createPrey>;

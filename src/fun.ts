// Obiettivi (due attivi alla volta, a rotazione, con premio) e livelli del verme (crescono con quello che mangia).
import type { Kind } from './prey';

export type Ctx = { kind: Kind; combo: number; night: boolean; storm: boolean; golden: boolean };

type Def = {
  id: string;
  text: (n: number) => string;
  n: number;
  reward: number;
  /** quanto avanza a ogni boccone (0 = niente) */
  on?: (c: Ctx) => number;
  /** avanzamento a valore (record del balzo, ecc.): torna il valore corrente */
  value?: (s: { peak: number; airCombo: number }) => number;
};

const DEFS: Def[] = [
  { id: 'pellegrini', n: 8, reward: 400, text: (n) => `Mangia ${n} pellegrini`, on: (c) => (c.kind === 'walker' ? 1 : 0) },
  { id: 'carovana', n: 3, reward: 700, text: (n) => `${n} cingolati in un solo balzo`, value: (s) => s.airCombo },
  { id: 'trasportatore', n: 1, reward: 900, text: () => 'Mangia un trasportatore in volo', on: (c) => (c.kind === 'carrier' ? 1 : 0) },
  { id: 'mietitrici', n: 2, reward: 800, text: (n) => `Divora ${n} mietitrici`, on: (c) => (c.kind === 'harvester' ? 1 : 0) },
  { id: 'tempesta', n: 5, reward: 700, text: (n) => `Mangia ${n} prede in tempesta`, on: (c) => (c.storm ? 1 : 0) },
  { id: 'notte', n: 4, reward: 600, text: (n) => `Mangia ${n} prede di notte`, on: (c) => (c.night ? 1 : 0) },
  { id: 'alto', n: 70, reward: 500, text: (n) => `Balzo alto ${n} m`, value: (s) => s.peak },
  { id: 'cacciatori', n: 2, reward: 800, text: (n) => `Mangia ${n} cacciatori`, on: (c) => (c.kind === 'hunter' ? 1 : 0) },
  { id: 'ricognitori', n: 2, reward: 600, text: (n) => `Prendi ${n} ricognitori in volo`, on: (c) => (c.kind === 'drone' ? 1 : 0) },
  { id: 'abbuffata', n: 5, reward: 900, text: (n) => `${n} prede in un solo balzo`, value: (s) => s.airCombo },
];

export type Mission = { def: Def; got: number; done: boolean; doneT: number };

export function createMissions() {
  let active: Mission[] = [];
  let pool: Def[] = [];
  let round = 0;
  function pick(): Mission {
    if (!pool.length) pool = [...DEFS].sort(() => Math.random() - 0.5);
    const taken = new Set(active.map((m) => m.def.id));
    let i = pool.findIndex((d) => !taken.has(d.id));
    if (i < 0) i = 0;
    const def = pool.splice(i, 1)[0];
    // la seconda volta lo stesso obiettivo chiede un po' di più
    const k = 1 + Math.floor(round / DEFS.length) * 0.5;
    return { def: { ...def, n: Math.ceil(def.n * k) }, got: 0, done: false, doneT: 0 };
  }
  function reset() {
    active = [];
    pool = [];
    round = 0;
    active.push(pick(), pick());
  }
  /** Ritorna i premi appena vinti. */
  function eat(c: Ctx, s: { peak: number; airCombo: number }): Mission[] {
    const won: Mission[] = [];
    for (const m of active) {
      if (m.done) continue;
      if (m.def.on) m.got += m.def.on(c);
      if (m.def.value) m.got = Math.max(m.got, Math.floor(m.def.value(s)));
      if (m.got >= m.def.n) { m.done = true; won.push(m); }
    }
    return won;
  }
  function value(s: { peak: number; airCombo: number }): Mission[] {
    const won: Mission[] = [];
    for (const m of active) {
      if (m.done || !m.def.value) continue;
      m.got = Math.max(m.got, Math.floor(m.def.value(s)));
      if (m.got >= m.def.n) { m.done = true; won.push(m); }
    }
    return won;
  }
  /** Gli obiettivi completati restano 2,5 s (verdi) poi lasciano il posto a uno nuovo. */
  function tick(dt: number) {
    for (let i = 0; i < active.length; i++) {
      const m = active[i];
      if (!m.done) continue;
      m.doneT += dt;
      if (m.doneT > 2.5) { round++; active[i] = pick(); }
    }
  }
  return { reset, eat, value, tick, get active() { return active; } };
}

// ---------- livelli ----------
export const LEVELS = [
  { xp: 0, perk: '' },
  { xp: 6, perk: 'balzo più alto' },
  { xp: 16, perk: 'bocca più larga' },
  { xp: 30, perk: 'fame più lenta' },
  { xp: 50, perk: 'più veloce sotto la sabbia' },
  { xp: 76, perk: 'carica più rapida' },
  { xp: 110, perk: 'balzo ancora più alto' },
  { xp: 150, perk: 'bocca enorme' },
];
export type Perks = { jump: number; reach: number; hunger: number; speed: number; charge: number };
export function perksFor(level: number): Perks {
  const p = { jump: 1, reach: 1, hunger: 1, speed: 1, charge: 1 };
  if (level >= 2) p.jump += 0.1;
  if (level >= 3) p.reach += 0.15;
  if (level >= 4) p.hunger -= 0.15;
  if (level >= 5) p.speed += 0.12;
  if (level >= 6) p.charge += 0.3;
  if (level >= 7) p.jump += 0.12;
  if (level >= 8) p.reach += 0.2;
  return p;
}
export function levelFor(xp: number): number {
  let l = 1;
  for (let i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i].xp) l = i + 1;
  return l;
}

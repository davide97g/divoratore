// Il deserto: infinito, deterministico (stesso seme = stesse dune). Tutto deriva da heightAt e dalle maschere:
// dune a mezzaluna col crinale netto (sopravento dolce, sottovento ripido), altopiani di roccia, campi di spezia.

const SEED = 1717;

function hash(ix: number, iz: number): number {
  let h = (ix * 374761393 + iz * 668265263 + SEED * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Rumore a valori, liscio (quintica), in [0,1]. */
export function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += noise(x * f + i * 31.7, z * f - i * 17.3) * a;
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- caverna (stadio I) ----------
// Un'arena rotonda scavata nella roccia: fondo di sabbia quasi piatto, pareti ripide di roccia tutt'attorno.
// La volta (con l'apertura in mezzo) è una mesh a parte, in main.
export type Cave = { x: number; z: number; r: number; floor: number };
export let cave: Cave | null = null;
export function setCave(c: Cave | null) { cave = c; }
const caveDist = (x: number, z: number) => (cave ? Math.hypot(x - cave.x, z - cave.z) : 1e9);

/** 1 = roccia piena (il verme non ci passa), 0 = sabbia. */
export function rockAt(x: number, z: number): number {
  if (cave) {
    const d = caveDist(x, z);
    const wob = (noise(x * 0.02, z * 0.02) - 0.5) * 16;
    return smooth(cave.r - 34, cave.r - 14, d + wob);
  }
  return smooth(0.575, 0.67, fbm(x * 0.0021 + 91.3, z * 0.0021 - 40.1, 4));
}

/** 1 = campo di spezia (sabbia rossa), 0 = sabbia normale. */
export function spiceAt(x: number, z: number): number {
  return spiceRaw(x, z) * (1 - rockAt(x, z));
}
export function spiceRaw(x: number, z: number): number {
  return smooth(0.58, 0.68, fbm(x * 0.0032 - 55.2, z * 0.0032 + 12.9, 3));
}
/** Ultima roccia calcolata da heightAt (evita di ricalcolarla nei riquadri). */
export let lastRock = 0;

// direzione del vento dominante: le dune hanno il crinale perpendicolare
const WX = 0.8, WZ = 0.6;

function duneProfile(s: number): number {
  // s in [0,1): 0..0.78 sopravento (sale piano), 0.78..1 sottovento (scende ripido)
  const p = s < 0.78 ? s / 0.78 : (1 - s) / 0.22;
  return p * p * (3 - 2 * p);
}

export function heightAt(x: number, z: number): number {
  if (cave) {
    const d = caveDist(x, z);
    const wob = (noise(x * 0.02, z * 0.02) - 0.5) * 16;
    const r = smooth(cave.r - 34, cave.r - 14, d + wob);
    lastRock = r;
    // fondo: increspature e piccole dune
    const d2 = (x * 0.8 + z * 0.6) * 0.028 + noise(x * 0.012, z * 0.012) * 1.8;
    let h = cave.floor + duneProfile(d2 - Math.floor(d2)) * 2.4 + (fbm(x * 0.008, z * 0.008, 2) - 0.5) * 6;
    // pareti: gradoni di roccia che salgono fino alla volta
    const w = smooth(cave.r - 40, cave.r + 10, d + wob);
    h += w * (95 + (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 18) + r * (fbm(x * 0.06, z * 0.06, 2) - 0.5) * 6;
    return h;
  }
  const base = (fbm(x * 0.0009, z * 0.0009, 3) - 0.5) * 70;
  // dune grandi, curve (coordinate deformate dal rumore = mezzelune)
  const wx = x + (fbm(x * 0.0035, z * 0.0035, 2) - 0.5) * 220;
  const wz = z + (fbm(x * 0.0035 + 40, z * 0.0035 - 40, 2) - 0.5) * 220;
  const d = (wx * WX + wz * WZ) * 0.0105;
  const amp = 7 + 16 * fbm(x * 0.0016 + 7, z * 0.0016 - 3, 2);
  let dunes = duneProfile(d - Math.floor(d)) * amp;
  // dune piccole di traverso
  const d2 = (wx * -0.45 + wz * 0.89) * 0.031 + noise(x * 0.01, z * 0.01) * 1.5;
  dunes += duneProfile(d2 - Math.floor(d2)) * 2.2;
  const r = rockAt(x, z);
  lastRock = r;
  let h = base + dunes * (1 - r * 0.9);
  if (r > 0) {
    const top = 26 + 22 * noise(x * 0.004 + 3, z * 0.004 + 9);
    // altopiano a gradoni: strati di roccia
    const v = r * 3, fl = Math.floor(v), fr = v - fl;
    const rr = (fl + smooth(0.12, 0.88, fr)) / 3;
    h += rr * top + (fbm(x * 0.05, z * 0.05, 2) - 0.5) * 5 * r;
  }
  return h;
}

/** Normale del terreno da differenze finite (senza cuciture fra i riquadri). */
export function normalAt(x: number, z: number, out: { x: number; y: number; z: number }, e = 1.2) {
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const l = Math.hypot(hx, 2 * e, hz);
  out.x = -hx / l;
  out.y = (2 * e) / l;
  out.z = -hz / l;
  return out;
}

/** Punto di partenza sulla sabbia, vicino a un campo di spezia. */
export function findStart(): { x: number; z: number } {
  for (let i = 0; i < 4000; i++) {
    const a = i * 2.399, r = 30 + i * 6;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (rockAt(x, z) === 0 && spiceAt(x + 160, z) > 0.5) return { x, z };
  }
  return { x: 0, z: 0 };
}

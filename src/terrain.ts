// Terreno infinito a riquadri: si costruiscono attorno al verme (vicino fitti, lontano radi), un paio per frame.
// Il materiale è un MeshStandardMaterial con la sabbia scritta nello shader: increspature del vento, crinali più
// chiari, scintille di quarzo, spezia rossa, roccia a strati. I bordi hanno una "gonna" che copre le crepe fra i LOD.
import * as THREE from 'three';
import { heightAt, spiceRaw } from './world';
import * as Wd from './world';

export const CHUNK = 192;
export const TRAIL_N = 24;

export const sandUniforms = {
  uTime: { value: 0 },
  uStorm: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
  // sabbia spostata dal verme: (x, z, raggio, altezza) per punto; altezza 0 = spento
  uTrail: { value: Array.from({ length: TRAIL_N }, () => new THREE.Vector4(0, 0, 1, 0)) },
};

const GLSL_NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
`;

export function makeSandMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, sandUniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aMix; varying vec2 vMix; varying vec3 vWp; varying float vSlope;
        uniform vec4 uTrail[${TRAIL_N}];
        // dosso e solco: somma di campane; restituisce (altezza, d/dx, d/dz)
        vec3 wormDisp(vec2 p){ vec3 r = vec3(0.);
          for (int i = 0; i < ${TRAIL_N}; i++){ vec4 t = uTrail[i]; if (t.w == 0.) continue;
            vec2 d = p - t.xy; float k = 1. / (t.z * t.z); float e = t.w * exp(-dot(d, d) * k);
            r += vec3(e, -2. * d.x * k * e, -2. * d.y * k * e); }
          return r; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec3 wd = wormDisp((modelMatrix * vec4(position, 1.)).xz) * (1. - smoothstep(.2, .5, aMix.x));
        objectNormal = normalize(objectNormal + vec3(-wd.y, 0., -wd.z) * objectNormal.y);`,
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed.y += wd.x;\nvMix = aMix;\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;\nvSlope = 1. - objectNormal.y;',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec2 vMix;\nvarying vec3 vWp;\nvarying float vSlope;\nuniform float uTime;\nuniform float uStorm;\nuniform vec3 uSunDir;\n${GLSL_NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float rock = vMix.x, spice = vMix.y;
        float n1 = vn(vWp.xz * .045), n2 = vn(vWp.xz * .31);
        vec3 sandA = vec3(.84, .54, .29), sandB = vec3(.93, .68, .41);
        vec3 sand = mix(sandA, sandB, n1 * .7 + n2 * .3);
        sand = mix(sand, sand * vec3(.88, .8, .74), smoothstep(.15, .5, vSlope));          // sottovento più scuro
        vec3 sp = mix(vec3(.72, .28, .1), vec3(.86, .42, .16), n2);                        // spezia
        sand = mix(sand, sp, spice * (.65 + .35 * vn(vWp.xz * .09)));
        float strata = .5 + .5 * sin(vWp.y * 1.3 + n1 * 4.);
        vec3 rk = mix(vec3(.42, .27, .19), vec3(.62, .43, .3), strata);
        rk *= .8 + .4 * n2;
        diffuseColor.rgb = mix(sand, rk, smoothstep(.25, .6, rock));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          float dist = length(vWp - cameraPosition);
          float fade = (1. - smoothstep(25., 140., dist)) * (1. - smoothstep(.2, .5, vMix.x));
          if (fade > 0.) {
            // increspature del vento: onde perpendicolari al vento, deformate dal rumore
            vec2 p = vWp.xz;
            float w = dot(p, vec2(.8, .6)) * 2.4 + vn(p * .35) * 3. + vn(p * .08) * 6. - uTime * .25 * uStorm;
            float sl = cos(w) * (.6 + .4 * vn(p * .2));
            vec3 g = vec3(.8, 0., .6) * sl * .32 * fade;
            normal = normalize(normal + (viewMatrix * vec4(g, 0.)).xyz);
          }
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          // scintille di quarzo (e di spezia) al sole
          float dist = length(vWp - cameraPosition);
          vec2 cell = floor(vWp.xz * 6.);
          float r = h21(cell);
          float tw = step(.994, r) * (1. - smoothstep(6., 40., dist)) * (1. - vMix.x);
          vec3 vdir = normalize(cameraPosition - vWp);
          float sp = pow(max(0., dot(reflect(-uSunDir, vec3(0.,1.,0.)), vdir)), 3.);
          totalEmissiveRadiance += mix(vec3(1., .92, .75), vec3(1., .55, .2), vMix.y) * tw * (.15 + 1.6 * sp) * (1. - uStorm);
        }`,
      );
  };
  return m;
}

type Chunk = { key: string; cx: number; cz: number; lod: number; mesh: THREE.Mesh };

/** A pezzi: cede il controllo ogni poche righe (il riquadro fitto costa ~10 ms, si spalma su più frame). */
function* buildGeometry(cx: number, cz: number, n: number): Generator<void, THREE.BufferGeometry> {
  const step = CHUNK / n;
  const ox = cx * CHUNK, oz = cz * CHUNK;
  const W = n + 3; // gonna: un anello in più, abbassato
  const pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), mix = new Float32Array(W * W * 2);
  // altezze con un bordo di una cella per le normali
  const G = n + 3;
  const hs = new Float32Array(G * G), rs = new Float32Array(G * G);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      hs[j * G + i] = heightAt(ox + (i - 1) * step, oz + (j - 1) * step);
      rs[j * G + i] = Wd.lastRock;
      if (i === G - 1 && j % 6 === 5) yield;
    }
  const H = (i: number, j: number) => hs[(j + 1) * G + (i + 1)];
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const gi = Math.min(n, Math.max(0, i - 1)), gj = Math.min(n, Math.max(0, j - 1));
      const skirt = i === 0 || j === 0 || i === W - 1 || j === W - 1;
      const x = ox + gi * step, z = oz + gj * step;
      const k = j * W + i;
      pos[k * 3] = x;
      pos[k * 3 + 1] = H(gi, gj) - (skirt ? 10 : 0);
      pos[k * 3 + 2] = z;
      const hx = H(gi + 1, gj) - H(gi - 1, gj), hz = H(gi, gj + 1) - H(gi, gj - 1);
      const l = Math.hypot(hx, 2 * step, hz);
      nor[k * 3] = -hx / l;
      nor[k * 3 + 1] = (2 * step) / l;
      nor[k * 3 + 2] = -hz / l;
      const rk = rs[(gj + 1) * G + (gi + 1)];
      mix[k * 2] = rk;
      mix[k * 2 + 1] = spiceRaw(x, z) * (1 - rk);
      if (i === W - 1 && j % 8 === 7) yield;
    }
  const idx: number[] = [];
  for (let j = 0; j < W - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aMix', new THREE.BufferAttribute(mix, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 20;
  return g;
}

export function createTerrain(scene: THREE.Scene, radius: number) {
  const mat = makeSandMaterial();
  const chunks = new Map<string, Chunk>();
  const lodFor = (d: number) => (d === 0 ? 96 : d <= 1 ? 64 : d <= 2 ? 32 : 16);

  function want(px: number, pz: number) {
    const ccx = Math.floor(px / CHUNK), ccz = Math.floor(pz / CHUNK);
    const list: { cx: number; cz: number; lod: number; d: number }[] = [];
    for (let dz = -radius; dz <= radius; dz++)
      for (let dx = -radius; dx <= radius; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dz));
        if (Math.hypot(dx, dz) > radius + 0.5) continue;
        list.push({ cx: ccx + dx, cz: ccz + dz, lod: lodFor(d), d });
      }
    list.sort((a, b) => a.d - b.d);
    return list;
  }

  /** Costruisce i riquadri mancanti finché restano `budget` ms (0 = tutti); almeno uno per chiamata. */
  let job: { key: string; cx: number; cz: number; lod: number; gen: Generator<void, THREE.BufferGeometry> } | null = null;

  function install(key: string, cx: number, cz: number, lod: number, geo: THREE.BufferGeometry) {
    const c = chunks.get(key);
    if (c) {
      c.mesh.geometry.dispose();
      c.mesh.geometry = geo;
      c.lod = lod;
    } else {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      chunks.set(key, { key, cx, cz, lod, mesh });
    }
  }

  /** Costruisce i riquadri mancanti per al massimo `budget` ms a chiamata (0 = tutti subito). */
  function update(px: number, pz: number, budget = 3) {
    const t0 = performance.now();
    const list = want(px, pz);
    const keep = new Set<string>();
    for (const w of list) keep.add(`${w.cx},${w.cz}`);
    if (job && !keep.has(job.key)) job = null;
    while (true) {
      if (!job) {
        const w = list.find((w) => { const c = chunks.get(`${w.cx},${w.cz}`); return !c || c.lod !== w.lod; });
        if (!w) break;
        job = { key: `${w.cx},${w.cz}`, cx: w.cx, cz: w.cz, lod: w.lod, gen: buildGeometry(w.cx, w.cz, w.lod) };
      }
      const r = job.gen.next();
      if (r.done) {
        install(job.key, job.cx, job.cz, job.lod, r.value);
        job = null;
      }
      if (budget && performance.now() - t0 > budget) break;
    }
    for (const [key, c] of chunks)
      if (!keep.has(key)) {
        scene.remove(c.mesh);
        c.mesh.geometry.dispose();
        chunks.delete(key);
      }
  }

  /** Butta via tutti i riquadri (il mondo è cambiato: caverna <-> deserto). */
  function reset() {
    job = null;
    for (const [, c] of chunks) { scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    chunks.clear();
  }

  return { update, reset, material: mat };
}

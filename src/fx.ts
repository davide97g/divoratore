// Particelle: sabbia che esplode quando il verme emerge, polvere dei cingoli, nuvole di spezia, fuoco e scintille.
// Un solo THREE.Points con una piscina fissa: ogni particella ha posizione, velocità, vita, misura, colore.
import * as THREE from 'three';
import { heightAt } from './world';

const MAX = 6000;

export function createFx(scene: THREE.Scene) {
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 4), size = new Float32Array(MAX);
  const vel = new Float32Array(MAX * 3), life = new Float32Array(MAX), maxLife = new Float32Array(MAX);
  const s0 = new Float32Array(MAX), s1 = new Float32Array(MAX), drag = new Float32Array(MAX), grav = new Float32Array(MAX);
  const a0 = new Float32Array(MAX), glow = new Uint8Array(MAX);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uScale: { value: 600 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
    fog: true,
    vertexShader: /* glsl */ `
      attribute float size; attribute vec4 color; varying vec4 vC; uniform float uScale;
      #include <fog_pars_vertex>
      void main(){ vC = color; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
        float z = -mvPosition.z; gl_PointSize = min(size * uScale / max(1., z), 260.); vC.a *= smoothstep(6., 22., z);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vC;
      #include <fog_pars_fragment>
      void main(){ vec2 d = gl_PointCoord - .5; float r = length(d); if (r > .5) discard;
        float a = smoothstep(.5, .1, r); gl_FragColor = vec4(vC.rgb, vC.a * a);
        #include <fog_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  let next = 0;
  const tmp = new THREE.Color();

  function spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: {
    life: number; size0: number; size1: number; color: number; alpha?: number; drag?: number; grav?: number; glow?: boolean;
  }) {
    const i = next;
    next = (next + 1) % MAX;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    life[i] = maxLife[i] = o.life;
    s0[i] = o.size0; s1[i] = o.size1;
    drag[i] = o.drag ?? 1.2; grav[i] = o.grav ?? 9;
    tmp.set(o.color);
    col[i * 4] = tmp.r; col[i * 4 + 1] = tmp.g; col[i * 4 + 2] = tmp.b;
    a0[i] = o.alpha ?? 0.9;
    glow[i] = o.glow ? 1 : 0;
  }

  const SAND = [0xd9a46a, 0xc89058, 0xe8bf86, 0xb27b48];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  /** Esplosione di sabbia (verme che esce o rientra): getto verso l'alto più anello di polvere. */
  function sandBurst(x: number, z: number, power: number, spiceK = 0) {
    const y = heightAt(x, z);
    const n = Math.round(90 * power);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.random();
      const sp = rnd(4, 16) * power;
      const c = spiceK > 0 && Math.random() < spiceK ? 0xc4501c : SAND[k & 3];
      spawn(x + Math.cos(a) * r * 5 * Math.max(1, power), y + 1, z + Math.sin(a) * r * 5 * Math.max(1, power), Math.cos(a) * sp * 0.6, rnd(8, 28) * power, Math.sin(a) * sp * 0.6, {
        life: rnd(1.4, 3), size0: rnd(2, 4), size1: rnd(6, 12) * power, color: c, drag: 0.7, grav: 14,
      });
    }
    for (let k = 0; k < n / 2; k++) {
      const a = Math.random() * Math.PI * 2;
      spawn(x, y + 1, z, Math.cos(a) * rnd(8, 18) * power, rnd(0.5, 3), Math.sin(a) * rnd(8, 18) * power, {
        life: rnd(2.5, 4.5), size0: 6, size1: rnd(16, 26) * power, color: SAND[k & 3], alpha: 0.5, drag: 1.1, grav: 0,
      });
    }
  }

  /** Spruzzo continuo sopra il verme che nuota sotto la sabbia. */
  function spray(x: number, z: number, vx: number, vz: number, k: number) {
    const y = heightAt(x, z);
    const n = Math.random() < k * 3 ? Math.ceil(k * 3) : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      spawn(x + Math.cos(a) * 3, y + 0.5, z + Math.sin(a) * 3, vx * 0.3 + Math.cos(a) * 3, rnd(2, 6) * k, vz * 0.3 + Math.sin(a) * 3, {
        life: rnd(0.8, 1.6), size0: 2, size1: rnd(5, 9), color: SAND[i & 3], alpha: 0.75, drag: 1.5, grav: 8,
      });
    }
  }

  /** Sabbie mobili: sabbia che gira e scivola verso il centro dell'imbuto. */
  function vortex(cx: number, cz: number, r: number, k: number) {
    const n = Math.random() < k * 4 ? Math.ceil(k * 4) : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = r * (0.3 + Math.random() * 0.8);
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      const sp = 10 + 14 * k;
      spawn(x, heightAt(x, z) + 1, z, -Math.sin(a) * sp - Math.cos(a) * 5, rnd(1, 4) * k, Math.cos(a) * sp - Math.sin(a) * 5, {
        life: rnd(1.2, 2.4), size0: 3, size1: rnd(10, 22), color: SAND[(Math.random() * 4) | 0], alpha: 0.55, drag: 0.5, grav: 3,
      });
    }
  }
  /** Pulviscolo nel fascio di luce della caverna. */
  function mote(x: number, y: number, z: number) {
    spawn(x, y, z, rnd(-0.4, 0.4), rnd(-0.3, 0.1), rnd(-0.4, 0.4), { life: rnd(4, 7), size0: 0.6, size1: 1.2, color: 0xfff1d6, alpha: 0.8, drag: 0.1, grav: 0, glow: true });
  }

  /** Sabbia che cola dal corpo del verme fuori dalla duna. */
  function pour(x: number, y: number, z: number, r: number) {
    const a = Math.random() * Math.PI * 2;
    spawn(x + Math.cos(a) * r * 0.8, y + r * (0.2 + Math.random() * 0.7), z + Math.sin(a) * r * 0.8, Math.cos(a) * 2, rnd(-1, 1), Math.sin(a) * 2, {
      life: rnd(0.9, 1.6), size0: r * 0.25, size1: r * 0.9, color: SAND[(Math.random() * 4) | 0], alpha: 0.7, drag: 0.6, grav: 16,
    });
  }

  function dust(x: number, y: number, z: number, s = 1, color = 0xd8ab78) {
    spawn(x, y, z, rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1), { life: rnd(1.5, 3), size0: 2 * s, size1: 8 * s, color, alpha: 0.45, drag: 0.8, grav: -0.3 });
  }

  /** Nuvola di spezia (mietitrice divorata): arancio scintillante che resta nell'aria. */
  function spiceCloud(x: number, y: number, z: number, power = 1) {
    for (let k = 0; k < 120 * power; k++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2;
      const sp = rnd(3, 14);
      spawn(x, y, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 3, Math.sin(a) * Math.cos(e) * sp, {
        life: rnd(2, 4.5), size0: 1.5, size1: rnd(6, 14), color: k % 3 ? 0xe2702a : 0xffb055, alpha: 0.8, drag: 1.4, grav: -0.5, glow: k % 5 === 0,
      });
    }
  }

  function explosion(x: number, y: number, z: number, power = 1) {
    for (let k = 0; k < 60 * power; k++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.4 - 0.2, sp = rnd(5, 22) * power;
      spawn(x, y, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 4, Math.sin(a) * Math.cos(e) * sp, {
        life: rnd(0.4, 1.1), size0: 3, size1: 1, color: k & 1 ? 0xffc060 : 0xff7a2a, alpha: 1, drag: 0.6, grav: 12, glow: true,
      });
    }
    for (let k = 0; k < 30 * power; k++)
      spawn(x, y, z, rnd(-4, 4), rnd(3, 9), rnd(-4, 4), { life: rnd(2, 3.5), size0: 4, size1: 11 * power, color: 0x6a5242, alpha: 0.4, drag: 0.9, grav: -1 });
  }

  /** Sabbia del vento in tempesta, attorno alla camera. */
  function storm(cx: number, cy: number, cz: number, k: number, wx: number, wz: number) {
    const n = Math.floor(k * 14);
    for (let i = 0; i < n; i++) {
      const x = cx + rnd(-90, 90), z = cz + rnd(-90, 90), y = cy + rnd(-25, 20);
      spawn(x, y, z, wx * rnd(25, 45), rnd(-2, 2), wz * rnd(25, 45), { life: rnd(1, 2), size0: rnd(3, 8), size1: rnd(10, 22), color: 0xc98d58, alpha: 0.35, drag: 0, grav: 0 });
    }
  }

  function update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) {
        if (size[i] !== 0) size[i] = 0;
        continue;
      }
      life[i] -= dt;
      const t = 1 - Math.max(0, life[i]) / maxLife[i];
      const dr = Math.exp(-drag[i] * dt);
      vel[i * 3] *= dr;
      vel[i * 3 + 2] *= dr;
      vel[i * 3 + 1] = vel[i * 3 + 1] * dr - grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      size[i] = s0[i] + (s1[i] - s0[i]) * Math.sqrt(t);
      col[i * 4 + 3] = a0[i] * (1 - t) * Math.min(1, t * 8 + 0.2) * (glow[i] ? 1.3 : 1);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
  }

  function setFog(f: THREE.Fog) {
    mat.uniforms.fogColor.value.copy(f.color);
    mat.uniforms.fogNear.value = f.near;
    mat.uniforms.fogFar.value = f.far;
  }

  return { sandBurst, spray, dust, spiceCloud, explosion, storm, update, setFog, material: mat, pour, vortex, mote };
}
export type Fx = ReturnType<typeof createFx>;

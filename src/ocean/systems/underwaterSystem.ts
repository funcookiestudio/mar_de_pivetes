import * as THREE from 'three';
import { cameraState, playerState } from '../../core/state';
import { GRAPHICS } from '../../core/graphicsSettings';
import { archipelagoTerrain } from '../../world/archipelago';
import { waveHeightAt } from '../../world/ocean';
import type { SceneRuntime, SceneSystem } from './types';

/** Cor da água rasa e funda (linear), de dia; à noite escurece com `uLit`. */
const SHALLOW = new THREE.Color('#1f8796');
const DEEP = new THREE.Color('#0a3346');
/** Turbidez: densidade da neblina exponencial² embaixo d'água (visibilidade de uns 50 m). */
const FOG_DENSITY = 0.03;
/** Fundo atrás de tudo (no lugar do céu): fica inteiro na cor da neblina. */
const BACKDROP_R = 160;

const BUBBLES = 48;

/** ACES filmic do three.js + sRGB: a cor da neblina como aparece na tela, para o shader do mar (sem tone mapping). */
export function toDisplay(c: THREE.Color, exposure: number, out: THREE.Color): THREE.Color {
  const e = exposure / 0.6;
  const r = c.r * e, g = c.g * e, b = c.b * e;
  // Matriz de entrada (colunas do GLSL)
  const ir = 0.59719 * r + 0.35458 * g + 0.04823 * b;
  const ig = 0.076 * r + 0.90834 * g + 0.01566 * b;
  const ib = 0.0284 * r + 0.13383 * g + 0.83777 * b;
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const fr = fit(ir), fg = fit(ig), fb = fit(ib);
  const or = 1.60475 * fr - 0.53108 * fg - 0.07367 * fb;
  const og = -0.10208 * fr + 1.10813 * fg - 0.00605 * fb;
  const ob = -0.00327 * fr - 0.07276 * fg + 1.07602 * fb;
  const srgb = (v: number) => {
    const x = Math.min(1, Math.max(0, v));
    return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  };
  // Valores crus (o shader do mar escreve a cor direto na tela)
  return out.setRGB(srgb(or), srgb(og), srgb(ob));
}

/** Cor da água (linear) com os olhos a `depth` m de profundidade e a luz do dia `lit` (0..1). */
export function waterColor(depth: number, lit: number, out: THREE.Color): THREE.Color {
  out.copy(SHALLOW).lerp(DEEP, Math.min(1, Math.max(0, depth / 22)));
  return out.multiplyScalar(0.16 + 0.84 * Math.min(1, Math.max(0, lit)));
}

interface Fx {
  backdrop: THREE.Mesh;
  bubbles: THREE.Points;
  pos: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  next: number;
  puff: number;
}

let fx: Fx | null = null;
let under = false;
const _col = new THREE.Color();
const _dir = new THREE.Vector3();

function makeFx(rt: SceneRuntime): Fx {
  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(BACKDROP_R, 16, 8),
    new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, depthWrite: false })
  );
  backdrop.name = 'underwater_backdrop';
  backdrop.renderOrder = -1;
  backdrop.frustumCulled = false;
  backdrop.visible = false;

  const pos = new Float32Array(BUBBLES * 3).fill(-9999);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const bubbles = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xdff8ff, size: 0.045, transparent: true, opacity: 0.7, depthWrite: false })
  );
  bubbles.name = 'underwater_bubbles';
  bubbles.frustumCulled = false;
  bubbles.visible = false;
  rt.scene.add(backdrop, bubbles);
  return { backdrop, bubbles, pos, vel: new Float32Array(BUBBLES * 3), life: new Float32Array(BUBBLES), next: 0, puff: 1.5 };
}

/** Solta uma bolha perto da boca do mergulhador. */
function emit(f: Fx, cam: THREE.Vector3, dir: THREE.Vector3): void {
  const i = f.next;
  f.next = (f.next + 1) % BUBBLES;
  f.pos[i * 3] = cam.x + dir.x * 0.35 + (Math.random() - 0.5) * 0.12;
  f.pos[i * 3 + 1] = cam.y - 0.12 + (Math.random() - 0.5) * 0.08;
  f.pos[i * 3 + 2] = cam.z + dir.z * 0.35 + (Math.random() - 0.5) * 0.12;
  f.vel[i * 3] = (Math.random() - 0.5) * 0.15;
  f.vel[i * 3 + 1] = 0.45 + Math.random() * 0.45;
  f.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  f.life[i] = 3 + Math.random() * 2;
}

function stepBubbles(f: Fx, dt: number, t: number): void {
  for (let i = 0; i < BUBBLES; i++) {
    if (f.life[i] <= 0) continue;
    f.life[i] -= dt;
    const k = i * 3;
    const x = f.pos[k], z = f.pos[k + 2];
    f.pos[k] = x + (f.vel[k] + Math.sin(t * 6 + i) * 0.08) * dt;
    f.pos[k + 1] += f.vel[k + 1] * dt;
    f.pos[k + 2] = z + (f.vel[k + 2] + Math.cos(t * 5 + i) * 0.08) * dt;
    // Estoura na superfície
    if (f.life[i] <= 0 || f.pos[k + 1] > waveHeightAt(f.pos[k], f.pos[k + 2])) {
      f.life[i] = 0;
      f.pos[k + 1] = -9999;
    }
  }
  (f.bubbles.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
}

function setUnder(rt: SceneRuntime, f: Fx, on: boolean): void {
  under = on;
  rt.skyMesh.visible = !on;
  rt.cloudMesh.visible = !on && GRAPHICS.cloudsAndSky;
  f.backdrop.visible = on;
  f.bubbles.visible = on;
  rt.uniforms.uUnder.value = on ? 1 : 0;
  rt.uniforms.uCaustic.value = on ? 1 : 0;
  archipelagoTerrain.setShowDeep(on);
  if (!on) f.life.fill(0);
  document.body.classList.toggle('underwater', on);
}

/**
 * Embaixo d'água (mergulhando): neblina azul que escurece com a fundura, o fundo fundo à mostra, a superfície vista
 * por baixo, cáusticas no chão e bolhas. Roda depois da iluminação (que refaz a neblina de cima todo quadro).
 */
export const underwaterSystem: SceneSystem = {
  name: 'underwater',
  update(rt, frame) {
    const cam = rt.cameraWorldPos;
    const hw = waveHeightAt(cam.x, cam.z);
    const on = cameraState.fpv && playerState.m === 'swim' && playerState.dive && cam.y < hw;
    if (!fx) {
      if (!on) return;
      fx = makeFx(rt);
    }
    if (on !== under) setUnder(rt, fx, on);
    if (!on) return;

    const depth = hw - cam.y;
    waterColor(depth, rt.uniforms.uLit.value, _col);
    const fog = rt.scene.fog as THREE.FogExp2;
    fog.color.copy(_col);
    fog.density = FOG_DENSITY + depth * 0.0006;
    rt.uniforms.uFogDensity.value = fog.density * fog.density;
    toDisplay(_col, rt.renderer.toneMappingExposure, rt.uniforms.uUnderC.value);
    (fx.backdrop.material as THREE.MeshBasicMaterial).color.copy(_col);
    fx.backdrop.position.copy(cam);
    rt.lensFlare.group.visible = false;

    // Bolhas: uma baforada a cada poucos segundos e um rastro nadando rápido
    const t = performance.now() / 1000;
    rt.camera.getWorldDirection(_dir);
    fx.puff -= frame.dt;
    if (fx.puff <= 0) {
      fx.puff = 2.5 + Math.random() * 1.5;
      for (let i = 0; i < 6; i++) emit(fx, cam, _dir);
    }
    if (Math.hypot(playerState.vx, playerState.vz, playerState.vy) > 1.6 && Math.random() < frame.dt * 6) emit(fx, cam, _dir);
    stepBubbles(fx, frame.dt, t);
  },
};

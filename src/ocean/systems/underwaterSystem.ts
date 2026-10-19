import * as THREE from 'three';
import { onRebase } from '../../core/rebaseCore';
import { cameraState, playerState } from '../../core/state';
import { DEBUG_FLAGS } from '../../core/debugProfiler';
import { archipelagoTerrain } from '../../world/archipelago';
import { SeabedLife } from '../../world/sea/seabedLife';
import { waveHeightAt } from '../../world/ocean';
import { approach, VIEW_BLEND } from '../../player/viewBlend';
import type { SceneRuntime, SceneSystem } from './types';

/** Cor da água rasa e funda (linear), de dia; à noite escurece com `uLit`. */
const SHALLOW = new THREE.Color('#2fb4bf');
const DEEP = new THREE.Color('#062a44');
/** Fundura (m) em que a água chega à cor e à turbidez do fundo. */
const DEEP_AT = 24;
/** Fundo atrás de tudo abaixo do horizonte: fica inteiro na cor da neblina. O céu continua visível pela superfície. */
const BACKDROP_R = 200;

/**
 * Turbidez embaixo d'água: densidade da neblina exponencial² com os olhos a `depth` m. Rente à superfície a água é
 * limpa (metade da cor some a ~60 m); no fundo fundo, a ~17 m.
 */
export function underwaterFogDensity(depth: number): number {
  return 0.014 + 0.0014 * Math.min(DEEP_AT, Math.max(0, depth));
}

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
  const t = Math.min(1, Math.max(0, depth / DEEP_AT));
  // A luz some rápido nos primeiros metros e depois devagar
  out.copy(SHALLOW).lerp(DEEP, Math.sqrt(t));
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
  /** Corais, algas, pedras e cardumes ao redor do mergulhador. */
  sea: SeabedLife;
}

let fx: Fx | null = null;
onRebase((dx, dz) => {
  if (!fx) return;
  fx.sea.rebase(dx, dz);
  for (let i = 0; i < fx.life.length; i++) {
    if (fx.life[i] <= 0) continue;
    fx.pos[i * 3] -= dx;
    fx.pos[i * 3 + 2] -= dz;
  }
});

/** A vida do fundo do mar (para testes e o modo de depuração); null antes do primeiro mergulho em 1ª pessoa. */
export function seabedLifeInstance(): SeabedLife | null {
  return fx ? fx.sea : null;
}
let under = false;
/** Mistura da neblina d'água (0 fora, 1 dentro): entra e sai em alguns décimos de segundo em vez de piscar. */
let wetMix = 0;
/** Neblina d'água do último quadro embaixo (para ir sumindo depois de voltar à tona). */
let wetDensity = underwaterFogDensity(0);
const _col = new THREE.Color();
const _dir = new THREE.Vector3();

/** Bolha redonda: anel claro com brilho, num canvas pequeno. */
function bubbleTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(16, 16, 12, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.arc(11, 11, 3.5, 0, Math.PI * 2);
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

function makeFx(rt: SceneRuntime): Fx {
  const backdrop = new THREE.Mesh(
    // Só a metade de baixo (e um pouco acima do horizonte): por cima fica o céu, visto através da superfície
    new THREE.SphereGeometry(BACKDROP_R, 16, 6, 0, Math.PI * 2, Math.PI / 2 - 0.2, Math.PI / 2 + 0.2),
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
    new THREE.PointsMaterial({ color: 0xdff8ff, size: 0.03, map: bubbleTexture(), transparent: true, opacity: 0.8, depthWrite: false })
  );
  bubbles.name = 'underwater_bubbles';
  bubbles.frustumCulled = false;
  bubbles.visible = false;
  const sea = new SeabedLife((x, z) => archipelagoTerrain.getHeight(x, z), (x, z) => waveHeightAt(x, z));
  rt.scene.add(backdrop, bubbles, sea.group);
  return { backdrop, bubbles, pos, vel: new Float32Array(BUBBLES * 3), life: new Float32Array(BUBBLES), next: 0, puff: 1.5, sea };
}

/** Solta uma bolha perto da boca do mergulhador. */
function emit(f: Fx, cam: THREE.Vector3, dir: THREE.Vector3): void {
  const i = f.next;
  f.next = (f.next + 1) % BUBBLES;
  f.pos[i * 3] = cam.x + dir.x * 0.6 + (Math.random() - 0.5) * 0.2;
  f.pos[i * 3 + 1] = cam.y - 0.3 + (Math.random() - 0.5) * 0.1;
  f.pos[i * 3 + 2] = cam.z + dir.z * 0.6 + (Math.random() - 0.5) * 0.2;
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
  f.backdrop.visible = on;
  f.bubbles.visible = on;
  rt.uniforms.uUnder.value = on ? 1 : 0;
  archipelagoTerrain.setShowDeep(on);
  if (!on) f.life.fill(0);
  document.body.classList.toggle('underwater', on);
}

/**
 * Neblina e fundo entre a de cima (já posta pela iluminação neste quadro) e a d'água (`_col`, `wetDensity`), por
 * `wetMix`. A superfície vista de baixo (`uUnder`) continua ligada só com os olhos embaixo, sem mexer no Snell window.
 */
function applyFog(rt: SceneRuntime, f: Fx): void {
  const fog = rt.scene.fog as THREE.FogExp2;
  fog.color.lerp(_col, wetMix);
  fog.density += (wetDensity - fog.density) * wetMix;
  rt.uniforms.uFogDensity.value = fog.density * fog.density;
  toDisplay(fog.color, rt.renderer.toneMappingExposure, rt.uniforms.uUnderC.value);
  (f.backdrop.material as THREE.MeshBasicMaterial).color.copy(fog.color);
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
    // Pelos olhos, não pelo modo: voltando à tona a câmera ainda sobe uns décimos de segundo antes de sair d'água
    const on = cameraState.fpv && playerState.m === 'swim' && !playerState.onLand && cam.y < hw;
    if (!fx) {
      if (!cameraState.fpv) return;
      fx = makeFx(rt);
    }
    if (on !== under) setUnder(rt, fx, on);
    // A vida do fundo aparece mergulhando e também de fora, pela água transparente (em primeira pessoa, perto do mar)
    fx.sea.update(DEBUG_FLAGS.seabed && cameraState.fpv && cam.y < hw + 12, cam.x, cam.y, cam.z, frame.dt);
    wetMix = approach(wetMix, on ? 1 : 0, frame.dt, VIEW_BLEND.MIX_TAU);
    if (!on) {
      // Acabou de sair: a água escorre da vista em vez de sumir de uma vez
      if (wetMix > 0.01) applyFog(rt, fx);
      else wetMix = 0;
      return;
    }

    const depth = hw - cam.y;
    waterColor(depth, rt.uniforms.uLit.value, _col);
    wetDensity = underwaterFogDensity(depth);
    applyFog(rt, fx);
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

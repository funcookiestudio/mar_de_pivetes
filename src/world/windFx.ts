import * as THREE from 'three';
import { worldScene } from '../core/renderer';
import { waveHeightAt } from './ocean';
import { onRebase } from '../core/rebaseCore';
import { spawnRipple } from './weather';
import { sampleWind, WIND, WindSample } from './wind';

/**
 * Efeitos visuais do vento:
 *  - Riscos de vento (streaks) que fluem com o vento ao redor da câmera/navio.
 *  - "Cat's paws": ondulações escuras na água onde há rajada (usa spawnRipple).
 */

const N = 260;       // nº de riscos
const R = 60;        // raio de ação ao redor do alvo
const pos = new Float32Array(N * 2 * 3);
const px = new Float32Array(N);
const py = new Float32Array(N);
const pz = new Float32Array(N);
const life = new Float32Array(N);
const maxLife = new Float32Array(N);

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false });
const lines = new THREE.LineSegments(geo, mat);
lines.frustumCulled = false;
lines.name = 'wind_streaks';
worldScene.add(lines);

/** Mostra ou esconde os riscos de vento (chave "Efeitos" do painel de FPS). */
export function setWindFxVisible(v: boolean): void {
  lines.visible = v;
}

function respawn(i: number, cx: number, cz: number) {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random()) * R;
  px[i] = cx + Math.cos(a) * d;
  pz[i] = cz + Math.sin(a) * d;
  py[i] = waveHeightAt(px[i], pz[i]) + 1 + Math.random() * 9;
  life[i] = 0;
  maxLife[i] = 2 + Math.random() * 3;
}

let init = false;
let ripAcc = 0;
const s = {} as WindSample;

export function updWindFx(dt: number, cx: number, cz: number): void {
  if (!init) {
    for (let i = 0; i < N; i++) { respawn(i, cx, cz); life[i] = Math.random() * maxLife[i]; }
    init = true;
  }

  const strength = Math.min(1, WIND.speed / 12);
  mat.opacity = 0.05 + 0.25 * strength;

  for (let i = 0; i < N; i++) {
    sampleWind(px[i], pz[i], s);
    px[i] += s.vx * dt;
    pz[i] += s.vz * dt;
    life[i] += dt;
    const dx = px[i] - cx, dz = pz[i] - cz;
    if (life[i] > maxLife[i] || dx * dx + dz * dz > R * R) respawn(i, cx, cz);

    const len = 0.18 + 0.05 * s.speed; // comprimento do risco
    const j = i * 6;
    pos[j] = px[i];       pos[j + 1] = py[i];       pos[j + 2] = pz[i];
    pos[j + 3] = px[i] - s.vx * len * 0.15; pos[j + 4] = py[i]; pos[j + 5] = pz[i] - s.vz * len * 0.15;
  }
  geo.attributes.position.needsUpdate = true;

  // Cat's paws: ondulações perto do navio onde a rajada é forte
  const rate = (0.4 + 6 * Math.max(0, WIND.gust - 0.2)) * Math.min(1.5, WIND.speed / 10);
  ripAcc += rate * dt;
  while (ripAcc >= 1) {
    ripAcc -= 1;
    const a = Math.random() * Math.PI * 2;
    const d = 8 + Math.random() * 35;
    spawnRipple(cx + Math.cos(a) * d, cz + Math.sin(a) * d, 1 + Math.random() * 1.5, 1.2);
  }
}

// Rebase do quadro local (core/rebase.ts)
onRebase((dx, dz) => {
  for (let i = 0; i < N; i++) {
    px[i] -= dx;
    pz[i] -= dz;
  }
});

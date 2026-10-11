/**
 * ballistics.ts — Física e balística dos disparos de artilharia naval.
 * Simula arco parabólico, arrasto com vento, colisão com água/terreno e dano.
 */

import * as THREE from 'three';
import { CannonLevelConfig } from './levels';
import { AMMO, TargetPartType } from './ammo';

/** Ambiente dinâmico injetado (mar ondulado, terreno e vento) */
export interface BallisticsEnv {
  water(x: number, z: number): number;
  terrain(x: number, z: number): number;
  wind: THREE.Vector3;
}

export const DEFAULT_BALLISTICS_ENV: BallisticsEnv = {
  water: () => -4,
  terrain: () => -4,
  wind: new THREE.Vector3(0, 0, 0),
};

export const BAL = {
  g: 9.8,
  CD: 0.004,
  DT: 1 / 120,
  WY: -4,
  CH: [0.7, 1.0, 1.3] as const,
  UP: new THREE.Vector3(0, 1, 0),
  wind: new THREE.Vector3(),
  ground: (x: number, z: number) => -4,
};

/** Altura máxima entre a água e o terreno: max(terrain, water) */
export function getGroundHeight(x: number, z: number, env: BallisticsEnv): number {
  return Math.max(env.terrain(x, z), env.water(x, z));
}

/** Determina se o impacto ocorreu em terra firme (terrain > water + 0.05) */
export function isTerrainImpact(x: number, z: number, env: BallisticsEnv): boolean {
  return env.terrain(x, z) > env.water(x, z) + 0.05;
}

export interface LaunchResult {
  p: THREE.Vector3;
  d: THREE.Vector3;
  vn: number;
  v: THREE.Vector3;
}

/** Posição na boca do cano, direção e velocidade vetorial de disparo */
export function launch(
  c: CannonLevelConfig, ch: number, am: number, ev: number, a: number, sv: THREE.Vector3 | number = 0
): LaunchResult {
  const e = (ev * Math.PI) / 180, aa = (a * Math.PI) / 180;
  const len = 0.72 * c.cx * 0.42 * 1.1 * c.u, px = 0.02 * c.cx * 0.42 * c.u, py = 0.35 * c.u;
  const vn = c.vel * (BAL.CH[ch] ?? 1.0) * (AMMO[am]?.vel ?? 1.0);
  const p = new THREE.Vector3(px + len * Math.cos(e), py + len * Math.sin(e), 0).applyAxisAngle(BAL.UP, aa);
  const d = new THREE.Vector3(Math.cos(e), Math.sin(e), 0).applyAxisAngle(BAL.UP, aa);
  const shipV = typeof sv === 'number' ? new THREE.Vector3(0, 0, sv) : sv;
  return { p, d, vn, v: d.clone().multiplyScalar(vn).add(shipV) };
}

/** Um subpasso de integração: gravidade e arrasto de ar relativo ao vento */
export function step(p: THREE.Vector3, v: THREE.Vector3, cd: number, wind: THREE.Vector3 = BAL.wind): void {
  const rx = v.x - wind.x, ry = v.y - wind.y, rz = v.z - wind.z;
  const s = Math.hypot(rx, ry, rz) * BAL.CD * cd, D = BAL.DT;
  v.x -= s * rx * D; v.y += (-BAL.g - s * ry) * D; v.z -= s * rz * D;
  p.addScaledVector(v, D);
}

export interface TrajectorySimulation {
  pts: THREE.Vector3[];
  land: THREE.Vector3;
  t: number;
  ang: number;
  rng: number;
}

/** Simula a trajetória completa até colisão com chão/mar (para arco de mira) */
export function sim(
  p0: THREE.Vector3, v0: THREE.Vector3, cd: number, env: BallisticsEnv = DEFAULT_BALLISTICS_ENV
): TrajectorySimulation {
  const pts: THREE.Vector3[] = [p0.clone()];
  let t = 0, land = p0.clone(), ang = 0;
  const p = p0.clone(), v = v0.clone();

  for (let i = 0; i < 4000; i++) {
    const q = p.clone();
    step(p, v, cd, env.wind);
    t += BAL.DT;
    const gq = getGroundHeight(q.x, q.z, env), gp = getGroundHeight(p.x, p.z, env);

    if (p.y < gp) {
      const hq = q.y - gq, denom = hq - (p.y - gp);
      const fr = Math.abs(denom) > 1e-6 ? hq / denom : 0;
      land = q.clone().lerp(p, Math.max(0, Math.min(1, fr)));
      land.y = getGroundHeight(land.x, land.z, env);
      ang = Math.atan2(-v.y, Math.hypot(v.x, v.z)) * (180 / Math.PI);
      pts.push(land.clone());
      break;
    }
    if (i % 6 === 5) pts.push(p.clone());
    land = p.clone();
  }

  return { pts, land, t, ang, rng: Math.hypot(land.x - pts[0].x, land.z - pts[0].z) };
}

/** Dano no impacto: danoBase * multiplicadorDaMunição * (velocidade / velNominal)^2 */
export function dmgOf(b: { dano: number; am: number; v: THREE.Vector3; vn: number }, type: TargetPartType): number {
  const partMult = AMMO[b.am]?.k[type] ?? 1.0;
  const speedRatio = Math.min(1.3, b.v.length() / (b.vn || 1));
  return b.dano * partMult * Math.pow(speedRatio, 2);
}

/**
 * projectiles.ts — Criação, remoção, ciclo de vida e cache de malhas das balas de canhão.
 * Geometrias compartilhadas por tamanho na GPU e resolução física passo a passo de cada projétil.
 */

import * as THREE from 'three';
import { TargetPartType } from './ammo';
import { BallisticsEnv, BAL, step, dmgOf, getGroundHeight, isTerrainImpact } from './ballistics';
import { FXSystem } from './fx';
import { playCannonSound } from './sfx';

export interface CannonHitResult {
  point?: THREE.Vector3;
  normal?: THREE.Vector3;
  type: TargetPartType;
  target?: unknown;
  stop?: boolean;
}

export type HitCallback = (q: THREE.Vector3, p: THREE.Vector3, ball: CannonBall) => CannonHitResult[] | null;
export type DamageCallback = (hit: CannonHitResult, ball: CannonBall, damage: number) => void;
export type LandCallback = (ball: CannonBall, kind: 'target' | 'water' | 'ground' | 'lost') => void;

export interface CannonBall {
  m: THREE.Object3D;
  p: THREE.Vector3;
  v: THREE.Vector3;
  o: THREE.Vector3;
  t: number;
  s: number;
  am: number;
  cd: number;
  dano: number;
  vn: number;
  hits: Set<unknown>;
  bounce: number;
  chain: boolean;
  pel: boolean;
}

export interface BallStepContext {
  env: BallisticsEnv;
  world: THREE.Scene;
  fx: FXSystem;
  k: number;
  hit: HitCallback | null;
  onDamage: DamageCallback | null;
  onLand: LandCallback | null;
}

const sphereCache = new Map<string, THREE.SphereGeometry>();
const cylinderCache = new Map<string, THREE.CylinderGeometry>();

function getSphereGeometry(r: number, ws: number, hs: number): THREE.SphereGeometry {
  const k = `${r.toFixed(4)}_${ws}_${hs}`;
  let g = sphereCache.get(k);
  if (!g) { g = new THREE.SphereGeometry(r, ws, hs); sphereCache.set(k, g); }
  return g;
}

function getCylinderGeometry(r: number, h: number, s: number): THREE.CylinderGeometry {
  const k = `${r.toFixed(4)}_${h.toFixed(4)}_${s}`;
  let g = cylinderCache.get(k);
  if (!g) { g = new THREE.CylinderGeometry(r, r, h, s); cylinderCache.set(k, g); }
  return g;
}

export function createBallMesh(ammo: number, u: number, br: number, isPellet: boolean, mat: THREE.Material): THREE.Object3D {
  if (isPellet) return new THREE.Mesh(getSphereGeometry(0.035 * u, 5, 4), mat);
  if (ammo === 1) {
    const grp = new THREE.Group(), sGeo = getSphereGeometry(0.06 * u * br, 6, 5);
    [-1, 1].forEach((side) => {
      const q = new THREE.Mesh(sGeo, mat);
      q.position.y = side * 0.14 * u;
      grp.add(q);
    });
    grp.add(new THREE.Mesh(getCylinderGeometry(0.01 * u, 0.28 * u, 4), mat));
    return grp;
  }
  return new THREE.Mesh(getSphereGeometry(0.09 * u * br, 6, 5), mat);
}

export function removeBallFromWorld(world: THREE.Scene, ball: CannonBall): void {
  world.remove(ball.m);
}

export function stepCannonBall(b: CannonBall, ctx: BallStepContext): 'continue' | 'target' | 'ground' | 'water' | 'lost' {
  const q = b.p.clone();
  step(b.p, b.v, b.cd, ctx.env.wind);
  b.t += BAL.DT;

  const hs = ctx.hit ? ctx.hit(q, b.p, b) : null;
  if (hs) {
    for (const h of hs) {
      const key = h.target || h;
      if (h.stop === false) {
        if (b.hits.has(key)) continue;
        b.hits.add(key);
      }
      const d = Math.max(1, Math.round(dmgOf(b, h.type)));
      if (h.point) {
        const norm = (h.normal || new THREE.Vector3(0, 1, 0)).clone().multiplyScalar(2.5).add(FXSystem.rv(4));
        for (let i = 0; i < (b.pel ? 2 : 8); i++) ctx.fx.spark(h.point, norm, 0x9a6a38, 0.1 * b.s, 0.9, 8);
      }
      if (!b.pel) playCannonSound('hit');
      if (ctx.onDamage) ctx.onDamage(h, b, d);
      if (h.stop !== false) {
        if (h.point) b.p.copy(h.point);
        removeBallFromWorld(ctx.world, b);
        if (ctx.onLand) ctx.onLand(b, 'target');
        return 'target';
      }
    }
  }

  const gy = getGroundHeight(b.p.x, b.p.z, ctx.env);
  if (b.p.y < gy) {
    if (isTerrainImpact(b.p.x, b.p.z, ctx.env)) {
      b.p.y = gy;
      for (let i = 0; i < (b.pel ? 2 : 12); i++) ctx.fx.spark(b.p, FXSystem.rv(5).add(new THREE.Vector3(0, 3, 0)), 0xb09a6a, 0.18 * b.s, 1, 9);
      playCannonSound('hit');
      removeBallFromWorld(ctx.world, b);
      if (ctx.onLand) ctx.onLand(b, 'ground');
      return 'ground';
    }
    const sp = b.v.length(), ang = Math.asin(Math.min(1, -b.v.y / (sp || 1))), wy = ctx.env.water(b.p.x, b.p.z);
    if (!b.pel && ang < 0.24 && b.bounce < 3 && sp > 8 * ctx.k) {
      b.p.y = wy + 0.02; b.v.y = -b.v.y * 0.4; b.v.x *= 0.8; b.v.z *= 0.8; b.bounce++;
      ctx.fx.splash(b.p, b.s * 0.6); playCannonSound('splash'); b.m.position.copy(b.p);
      return 'continue';
    }
    b.p.y = wy; ctx.fx.splash(b.p, b.s * (b.pel ? 0.35 : 1)); if (!b.pel) playCannonSound('splash');
    removeBallFromWorld(ctx.world, b); if (ctx.onLand) ctx.onLand(b, 'water');
    return 'water';
  }

  if (b.t > 40) {
    removeBallFromWorld(ctx.world, b); if (ctx.onLand) ctx.onLand(b, 'lost');
    return 'lost';
  }
  b.m.position.copy(b.p); if (b.chain) b.m.rotation.z += 0.5;
  return 'continue';
}

export function disposeProjectileCache(): void {
  sphereCache.forEach((g) => g.dispose());
  sphereCache.clear();
  cylinderCache.forEach((g) => g.dispose());
  cylinderCache.clear();
}

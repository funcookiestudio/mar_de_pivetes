import * as THREE from 'three';
import { PropBuilder, propMaterial } from '../../world/islands/propMesh';
import { FACTION_STYLE } from '../factionStyle';
import type { Faction } from '../../net/faction';

const T = THREE;

/** Cores do pirata (a roupa muda com o lado: `FACTION_STYLE.outfit`). */
const BASE_COL = {
  skin: 0xd9a77e,
  shirt: 0xe8e0c8,
  vest: 0x6b4226,
  sash: 0xb8452c,
  pants: 0x3a3228,
  boot: 0x1d1d20,
  hat: 0x1d1d20,
  gold: 0xd8b860,
  hair: 0x2a1c12,
};

/** Altura (m) dos quadris, onde o corpo gira ao se inclinar ou nadar. Os pés ficam em y = 0 do pirata. */
export const HIP_Y = 0.9;
/** Altura (m) do topo do chapéu. */
export const PIRATE_HEIGHT = 1.85;
/** Onde cada braço e cada perna se prende ao tronco (relativo aos quadris). */
export const SHOULDER = { x: 0.29, y: 0.56 };
export const HIP_SPREAD = 0.1;

interface PirateGeometry {
  torso: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

const shared: Partial<Record<Faction, PirateGeometry>> = {};

/**
 * Peças do pirata, montadas uma vez por lado e compartilhadas por todos (cor por vértice, faces planas). Olha para
 * +Z. O marinheiro é o mesmo boneco com a roupa da Marinha (camisa branca, casaca e chapéu azuis).
 */
export function pirateGeometry(f: Faction = 'pirata'): PirateGeometry {
  const cached = shared[f];
  if (cached) return cached;
  const COL = { ...BASE_COL, ...FACTION_STYLE[f].outfit };
  // Tronco, cabeça e chapéu, relativos aos quadris
  const t = new PropBuilder();
  t.box(0.47, 0.52, 0.27, 0, 0.3, 0, COL.shirt);
  t.box(0.14, 0.36, 0.29, -0.17, 0.35, 0, COL.vest).box(0.14, 0.36, 0.29, 0.17, 0.35, 0, COL.vest);
  t.box(0.49, 0.1, 0.29, 0, 0.03, 0, COL.sash);
  t.add(new T.IcosahedronGeometry(0.14, 0), 0, 0.69, 0.01, COL.skin);
  t.box(0.17, 0.09, 0.07, 0, 0.6, 0.12, COL.hair).box(0.05, 0.05, 0.02, 0.06, 0.72, 0.13, COL.boot);
  t.box(0.42, 0.05, 0.42, 0, 0.83, 0, COL.hat, Math.PI / 4).box(0.28, 0.11, 0.28, 0, 0.89, 0, COL.hat, Math.PI / 4);
  t.box(0.44, 0.02, 0.05, 0, 0.84, 0.2, COL.gold);
  // Braço pendurado no ombro: manga e mão
  const a = new PropBuilder();
  a.box(0.12, 0.46, 0.13, 0, -0.23, 0, COL.shirt).box(0.125, 0.07, 0.135, 0, -0.45, 0, COL.sash);
  a.add(new T.IcosahedronGeometry(0.065, 0), 0, -0.53, 0.01, COL.skin);
  // Perna pendurada no quadril: calça e bota
  const l = new PropBuilder();
  l.box(0.15, 0.7, 0.17, 0, -0.35, 0, COL.pants);
  l.box(0.17, 0.22, 0.26, 0, -0.79, 0.04, COL.boot);
  const g = { torso: t.build(), arm: a.build(), leg: l.build() };
  shared[f] = g;
  return g;
}

export interface PirateRig {
  /** Pés em y = 0, olhando para +Z. */
  root: THREE.Group;
  /** Gira nos quadris: balanço, inclinação e nado. */
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
}

/** Um pirata articulado: 5 malhas (tronco, dois braços, duas pernas) que dividem geometrias e material. */
export function createPirate(f: Faction = 'pirata'): PirateRig {
  const g = pirateGeometry(f);
  const mat = propMaterial();
  const limb = (geo: THREE.BufferGeometry, x: number, y: number): THREE.Group => {
    const pivot = new T.Group();
    pivot.position.set(x, y, 0);
    pivot.add(new T.Mesh(geo, mat));
    return pivot;
  };
  const body = new T.Group();
  body.position.y = HIP_Y;
  body.add(new T.Mesh(g.torso, mat));
  const armL = limb(g.arm, -SHOULDER.x, SHOULDER.y);
  const armR = limb(g.arm, SHOULDER.x, SHOULDER.y);
  const legL = limb(g.leg, -HIP_SPREAD, 0);
  const legR = limb(g.leg, HIP_SPREAD, 0);
  body.add(armL, armR, legL, legR);
  const root = new T.Group();
  root.add(body);
  return { root, body, armL, armR, legL, legR };
}

/** Troca a roupa (as geometrias do lado `f`) de um boneco já montado. */
export function dressPirate(rig: PirateRig, f: Faction): void {
  const g = pirateGeometry(f);
  const set = (pivot: THREE.Object3D, geo: THREE.BufferGeometry) => {
    for (const c of pivot.children) if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry = geo;
  };
  set(rig.body, g.torso);
  set(rig.armL, g.arm);
  set(rig.armR, g.arm);
  set(rig.legL, g.leg);
  set(rig.legR, g.leg);
}

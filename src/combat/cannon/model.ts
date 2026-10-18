/**
 * model.ts — Construção procedural do modelo 3D do canhão pirata em Three.js.
 * Nós nomeados e retorno tipado: { group, barrel, tube, wheels }.
 */

import * as THREE from 'three';
import { CannonLevelConfig } from './levels';
import { mergeStaticMeshes } from '../../ship/build/mergeStatic';

const PI = Math.PI;

export interface CannonModel {
  group: THREE.Group;
  barrel: THREE.Group;
  tube: THREE.Group;
  wheels: THREE.Group[];
}

const mat = (col: number, rough: number, met = 0) =>
  new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: met, flatShading: true, side: THREE.DoubleSide });

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r: number, h: number, s = 8) => new THREE.CylinderGeometry(r, r, h, s);

export function make(c: CannonLevelConfig): CannonModel {
  const G = new THREE.Group();
  G.name = 'cannon_group';
  const { br } = c;
  const cx = c.cx * 0.42;
  const cz = Math.max(0.24, 0.23 * br + 0.03) * 0.6;
  const r = 0.2 * c.wr * 0.6;

  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p?: THREE.Object3D) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    (p || G).add(o);
    return o;
  };

  const bar = mat(c.bar, 0.45, c.bm), ring = mat(c.ring, 0.5, 0.4), acc = mat(c.acc, 0.4, 0.55);
  const dark = mat(0x0c0d0e, 1.0), iron = mat(0x2e3338, 0.55, 0.35);

  /* Suporte / Forquilha de fixação na amurada (Canhão de Borda / Swivel Gun) */
  // 1. Base e flange de encaixe no corrimão da amurada
  add(box(0.24, 0.05, 0.24), iron, 0, 0.025, 0);
  add(cyl(0.09, 0.03, 8), ring, 0, 0.055, 0);
  [-0.08, 0.08].forEach((bx) => {
    [-0.08, 0.08].forEach((bz) => {
      add(cyl(0.015, 0.02, 6), acc, bx, 0.055, bz);
    });
  });

  // 2. Coluna / haste vertical do pivô giratório
  add(cyl(0.055, 0.18, 8), iron, 0, 0.14, 0);
  add(new THREE.SphereGeometry(0.065, 6, 5), acc, 0, 0.22, 0);

  // 3. Forquilha de sustentação dos munhões (suporte em U)
  const forkWidth = 2 * (cz + 0.05);
  add(box(0.1, 0.05, forkWidth), iron, 0, 0.23, 0);
  [1, -1].forEach((s) => {
    const fz = s * (cz + 0.035);
    add(box(0.08, 0.17, 0.04), iron, 0, 0.30, fz);
    add(new THREE.TorusGeometry(0.05, 0.016, 4, 8), ring, 0, 0.35, fz);
  });

  /* Berço basculante e tubo */
  const B = new THREE.Group();
  B.name = 'cannon_barrel';
  B.position.set(0.02 * cx, 0.35, 0);
  B.rotation.z = 0.03;
  G.add(B);

  const L = new THREE.Group();
  L.name = 'cannon_tube';
  L.rotation.z = -PI / 2;
  L.scale.setScalar(1.1);
  B.add(L);

  const P0: [number, number][] = [[0.001, -0.72], [0.13, -0.72], [0.19, -0.66], [0.21, -0.56], [0.2, -0.2], [0.17, 0.25], [0.14, 0.55]]
    .concat(c.flare ? [[0.16, 0.64], [0.215, 0.72]] : [[0.17, 0.6], [0.17, 0.72]]) as [number, number][];
  const P = P0.map((p) => [p[0] * br, p[1] * cx] as [number, number]);
  const rAt = (y: number) => {
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1];
      if (y >= a[1] && y <= b[1]) return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] || 1);
    }
    return 0.2 * br;
  };

  const prof = P.concat([[0.1 * br, 0.72 * cx], [0.1 * br, 0.45 * cx], [0.001, 0.45 * cx]]).map((p) => new THREE.Vector2(p[0], p[1]));
  add(new THREE.LatheGeometry(prof, 8), bar, 0, 0, 0, L);
  c.ry.forEach((y) => add(cyl(rAt(y * cx) + 0.02 * br, 0.05, 8), ring, 0, y * cx, 0, L));
  c.acy.forEach((y) => add(cyl(rAt(y * cx) + 0.02 * br, 0.04, 8), acc, 0, y * cx, 0, L));
  add(cyl(0.045 * br, c.skull ? 0.14 : 0.1, 6), bar, 0, -0.74 * cx, 0, L);
  if (!c.skull) add(new THREE.SphereGeometry(0.075 * br, 6, 5), bar, 0, -0.82 * cx, 0, L);
  add(box(0.06, 0.07, 0.07), dark, -rAt(-0.45 * cx) + 0.01, -0.45 * cx, 0, L);
  add(new THREE.CircleGeometry(0.098 * br, 8), dark, 0, 0.451 * cx, 0, L).rotation.x = -PI / 2;
  (c.dolph || []).forEach((y) => {
    const y0 = y * cx;
    add(new THREE.TorusGeometry(0.1, 0.025 * br, 4, 6, PI), acc, -rAt(y0), y0, 0, L).rotation.z = PI / 2;
  });

  if (c.skull) {
    const SK = new THREE.Group();
    SK.name = 'cannon_skull';
    SK.position.set(0, -0.74 * cx - 0.17, 0);
    L.add(SK);
    const s = br, bone = mat(0xe8e0c8, 0.8), eye = new THREE.MeshBasicMaterial({ color: 0xff3b1f });
    add(new THREE.IcosahedronGeometry(0.13 * s, 1), bone, -0.02 * s, 0, 0, SK);
    add(box(0.05 * s, 0.04 * s, 0.045 * s), eye, -0.035 * s, -0.115 * s, 0.05 * s, SK);
    add(box(0.05 * s, 0.04 * s, 0.045 * s), eye, -0.035 * s, -0.115 * s, -0.05 * s, SK);
    add(box(0.03 * s, 0.04 * s, 0.02 * s), dark, 0, -0.125 * s, 0, SK);
    add(box(0.07 * s, 0.05 * s, 0.1 * s), bone, 0.075 * s, -0.07 * s, 0, SK);
  }

  // Munhões de apoio transversal no berço da forquilha
  add(cyl(0.06 * br, 2 * (cz + 0.08), 8), iron, 0, 0, 0, B).rotation.x = PI / 2;
  [1, -1].forEach((s) => add(new THREE.TorusGeometry(0.075 * br, 0.025, 4, 8), acc, 0, 0, s * (cz + 0.04), B));

  // Rabicho / Manete de pontaria da culatra (típico de canhão de amurada)
  add(cyl(0.02, 0.38 * cx, 6), iron, -0.74 * cx - 0.16 * cx, 0, 0, B).rotation.z = PI / 2;
  add(new THREE.SphereGeometry(0.035, 6, 5), acc, -0.74 * cx - 0.35 * cx, 0, 0, B);

  // Peças que andam juntas viram uma malha por material: o tubo (recua em `Lb`), o berço (sobe e desce em `B`) e a
  // base (anda com `G`). Cada nível passa de ~30 chamadas de desenho para ~10 por canhão.
  mergeStaticMeshes(L, {});
  mergeStaticMeshes(B, { tube: L });
  mergeStaticMeshes(G, { barrel: B });

  const WH: THREE.Group[] = [];
  G.userData = { B, L, W: WH };
  return { group: G, barrel: B, tube: L, wheels: WH };
}

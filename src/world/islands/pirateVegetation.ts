import * as THREE from 'three';
import { hyp } from './islandMath';
import { cylCollider, type Collider } from './colliders';
import { groundY, isFree, type Occupied } from './pirateOutpost';
import { PIER, pirateHeight as H } from './pirateIsland';
import { propMaterial, PropBuilder } from './propMesh';
import { seeded } from './seeded';
import type { IslandDetail } from '../../core/graphicsSettings';

const T = THREE;

/**
 * Vegetação da Ilha Pirata (do modelo): arbustos, palmeiras e pedras, em malhas instanciadas (uma chamada de desenho
 * por tipo), na densidade cheia do modelo. O nível "Detalhe das ilhas" dos Ajustes mostra só uma parte das instâncias
 * (`applyDetail`), sem reconstruir nada; só as palmeiras projetam sombra. A vegetação é rala de propósito (poucos
 * arbustos e palmeiras, bem espaçados).
 */
export const VEG_BUDGET = { bushes: 80, palms: 30, cliffRocks: 110, shoreRocks: 140 };

/** Aceita (x, z) só se estiver a `d` m ou mais dos pontos já aceitos em `placed` (e o registra): espalha sem amontoar. */
export function spaceOut(placed: [number, number][], x: number, z: number, d: number): boolean {
  for (const [px, pz] of placed) if (hyp(x - px, z - pz) < d) return false;
  placed.push([x, z]);
  return true;
}

/** Fração das instâncias mostrada em cada nível de detalhe. */
export const DETAIL_FRACTION: Record<IslandDetail, number> = { low: 0.3, medium: 0.6, high: 1 };

/** Mostra só a fração do nível nas malhas instanciadas do grupo (as instâncias já estão em ordem aleatória). */
export function applyDetail(group: THREE.Object3D, level: IslandDetail): void {
  const f = DETAIL_FRACTION[level];
  group.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh) return;
    const total = im.userData.total as number;
    const step = (im.userData.step as number) || 1; // arbustos vêm em pares (copa + topo)
    im.count = Math.max(0, Math.round((total * f) / step) * step);
  });
}

const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
const sandLine = (x: number, z: number) => 1 + 1.8 * Math.min(1, Math.max(0, (x - 14) / 16)) * Math.min(1, Math.max(0, (z + 16) / 10));

export interface Inst {
  p: [number, number, number];
  s: [number, number, number];
  ry: number;
  c: number;
}

export function instanced(g: THREE.BufferGeometry, mat: THREE.Material, list: Inst[], shadows: boolean, name: string): THREE.InstancedMesh {
  const im = new T.InstancedMesh(g, mat, list.length);
  const d = new T.Object3D();
  const c = new T.Color();
  list.forEach((a, i) => {
    d.position.set(...a.p);
    d.rotation.set(0, a.ry, 0);
    d.scale.set(...a.s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, c.setHex(a.c));
  });
  im.castShadow = shadows;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  im.name = name;
  im.userData.total = list.length;
  return im;
}

/** Palmeira do modelo: tronco curvo em 5 gomos, 7 folhas e 3 cocos. */
export function palmGeometry(): THREE.BufferGeometry {
  const b = new PropBuilder();
  for (let i = 0; i < 5; i++) b.cyl(0.26 - 0.025 * i, 0.3 - 0.025 * i, 1, 5, i * i * 0.05, 0.5 + i * 0.95, 0, 0x8b6b3f);
  const m = new T.Matrix4();
  const leafBase = new T.Matrix4().compose(new T.Vector3(1.3, 0, 0), new T.Quaternion().setFromEuler(new T.Euler(0, 0, -Math.PI / 2)), new T.Vector3(0.3, 1, 1));
  for (let a = 0; a < 7; a++) {
    m.compose(new T.Vector3(0.8, 4.8, 0), new T.Quaternion().setFromEuler(new T.Euler(0, a * 0.9, -0.45)), new T.Vector3(1, 1, 1)).multiply(leafBase);
    b.addMatrix(new T.CylinderGeometry(0, 0.6, 2.6, 3), m, a % 2 ? 0x3f9d34 : 0x2f8a2b);
  }
  for (const [qx, qz] of [[0.2, 0.2], [-0.1, 0.3], [0.1, -0.2]]) b.add(new T.IcosahedronGeometry(0.28, 0), 0.8 + qx, 4.5, qz, 0x5a3a1e);
  return b.build();
}

export function buildPirateVegetation(occ: Occupied): THREE.Group {
  const { rnd, R, jit } = seeded(23);
  const group = new T.Group();
  group.name = 'pirate_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });

  const GR = [0x3f9a30, 0x4aa638, 0x358a2b, 0x5cb43e, 0x2f7a27];
  const bushes: Inst[] = [];
  const bushesAt: [number, number][] = [];
  for (let t = 0; bushes.length < VEG_BUDGET.bushes * 2 && t < 120000; t++) {
    const x = R(-64, 62);
    const z = R(-54, 38);
    const h = H(x, z);
    if (h < sandLine(x, z) + 0.15 || !isFree(occ, x, z, 1.2) || slope(x, z) > 0.9 || rnd() > Math.min(1, 0.3 + h / 7)) continue;
    if (!spaceOut(bushesAt, x, z, 3.5)) continue;
    const s = R(1.5, 2.8) * (h > 6 ? 1.2 : 1);
    const gy = groundY(x, z);
    bushes.push({ p: [x, gy + s * 0.4, z], s: [s, s * 0.85, s], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.1) });
    bushes.push({ p: [x + R(-1, 1), gy + s * 0.95, z + R(-1, 1)], s: [s * 0.65, s * 0.6, s * 0.65], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.1) });
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'pirate_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  // Troncos das palmeiras e pedras bloqueiam o jogador (colisores na mesma ordem das instâncias, ver `IslandProps`)
  const palmCol: Collider[] = [];
  const palms: Inst[] = [];
  const palmsAt: [number, number][] = [];
  for (let t = 0; palms.length < VEG_BUDGET.palms && t < 80000; t++) {
    const x = R(-64, 62);
    const z = R(-54, 38);
    const h = H(x, z);
    if (h < 0.4 || h > 8 || !isFree(occ, x, z, 0.8) || slope(x, z) > 0.8 || rnd() > (h < sandLine(x, z) + 2.5 ? 0.9 : 0.18)) continue;
    if (!spaceOut(palmsAt, x, z, 6)) continue;
    const s = R(0.8, 1.4);
    const gy = groundY(x, z);
    palms.push({ p: [x, gy - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
    palmCol.push(cylCollider(x, z, 0.28 * s, gy - 0.5, gy + 4.6 * s));
  }
  const palmMesh = instanced(palmGeometry(), propMaterial(), palms, true, 'pirate_palms');
  palmMesh.userData.colliders = palmCol;
  group.add(palmMesh);

  const rockCol: Collider[] = [];
  const rocks: Inst[] = [];
  for (let t = 0; rocks.length < VEG_BUDGET.cliffRocks && t < 20000; t++) {
    const x = R(-62, 60);
    const z = R(-52, 36);
    const h = H(x, z);
    const s = R(1.5, 3.5);
    // Pedras do penhasco longe das trilhas (o colisor tem 0,75·s de raio)
    if (h > 2 && slope(x, z) > 0.6 && isFree(occ, x, z, 0.75 * s + 0.6)) {
      const gy = groundY(x, z);
      rocks.push({ p: [x, gy, z], s: [s, s * 0.8, s], ry: rnd() * 6, c: jit(0x8d8e86, 0.2) });
      rockCol.push(cylCollider(x, z, 0.75 * s, gy - s, gy + 0.65 * s));
    }
  }
  for (let t = 0; rocks.length < VEG_BUDGET.cliffRocks + VEG_BUDGET.shoreRocks && t < 30000; t++) {
    const x = R(-62, 60);
    const z = R(-50, 36);
    const h = H(x, z);
    // pedras da arrebentação, longe do cais (o modelo também deixava o píer livre)
    if (h > -1.5 && h < 0.4 && !(z > 21 && x > PIER.walk.x0 - 4 && x < PIER.walk.x1 + 2) && (x < 5 || rnd() < 0.3)) {
      const s = R(0.7, 1.9);
      rocks.push({ p: [x, 0.05, z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x8d8e86, 0.2) });
      rockCol.push(cylCollider(x, z, 0.75 * s, -3, 0.05 + 0.5 * s));
    }
  }
  const rockMesh = instanced(new T.DodecahedronGeometry(1, 0), plain, rocks, false, 'pirate_rocks');
  rockMesh.userData.colliders = rockCol;
  group.add(rockMesh);
  return group;
}

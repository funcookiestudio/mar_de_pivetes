import * as THREE from 'three';
import { hyp } from './islandMath';
import { cylCollider, type Collider } from './colliders';
import { groundY, isFree, type Occupied } from './pirateOutpost';
import { pirateHeight as H, trailDistance } from './pirateIsland';
import { propMaterial, PropBuilder } from './propMesh';
import { seeded } from './seeded';
import type { IslandDetail } from '../../core/graphicsSettings';

const T = THREE;

/**
 * Vegetação e pedras da Ilha Pirata: poucas palmeiras em pontos escolhidos, pequenos arbustos e rochedos, em malhas instanciadas (uma chamada de desenho
 * por tipo), na densidade cheia do modelo. O nível "Detalhe das ilhas" dos Ajustes mostra só uma parte das instâncias
 * (`applyDetail`), sem reconstruir nada; só as palmeiras projetam sombra. A vegetação é rala de propósito (poucos
 * arbustos e palmeiras, bem espaçados).
 */
export const VEG_BUDGET = { bushes: 64, palms: 30, cliffRocks: 95, shoreRocks: 70, spires: 12 };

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

/** Grupos de palmeiras: centro (x, z), quantas e espalhamento (m). Poucas, em pontos escolhidos: praias, cais e forte. */
const PALM_CLUSTERS: [number, number, number, number][] = [
  [32, -4, 5, 6],
  [41, -9, 3, 4],
  [27, 4, 3, 5],
  [-36, 6, 3, 5],
  [-30, 14, 3, 4],
  [-18, 20, 2, 4],
  [24, -13, 3, 4],
  [37, -26, 2, 4],
  [4, -20, 3, 5],
  [-14, -12, 2, 4],
  [-43, -3, 2, 4],
  [-8, 21, 2, 4],
  [20, 18, 2, 4],
];

/** Rocha irregular de baixo poli: dodecaedro com os vértices deslocados (cada pedra sai com cara própria). */
export function rockGeometry(seed: number, squash = 1): THREE.BufferGeometry {
  const { R } = seeded(seed);
  const g = new T.DodecahedronGeometry(1, 0);
  const p = g.attributes.position;
  const moved = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let d = moved.get(key);
    if (!d) moved.set(key, (d = [R(-0.22, 0.22), R(-0.18, 0.18), R(-0.22, 0.22)]));
    p.setXYZ(i, p.getX(i) + d[0], (p.getY(i) + d[1]) * squash, p.getZ(i) + d[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** Rochedo alto e afunilado (seis faces, ponta irregular): os espinhaços das montanhas. */
export function spireGeometry(seed: number): THREE.BufferGeometry {
  const { R } = seeded(seed);
  const b = new PropBuilder();
  b.seg(0, 0, 0, R(-0.15, 0.15), 1.6, R(-0.15, 0.15), 1, 0.62, 6, 0xffffff);
  b.seg(0, 1.6, 0, R(-0.2, 0.2), 2.8, R(-0.2, 0.2), 0.62, 0.3, 5, 0xe4e4e4);
  b.add(new T.DodecahedronGeometry(0.34, 0), R(-0.1, 0.1), 2.95, R(-0.1, 0.1), 0xf0f0f0);
  return b.build();
}

const ROCK_TONES = [0x9a9588, 0x8a8a82, 0xa39a88, 0x7d7b72, 0x948a78];

export function buildPirateVegetation(occ: Occupied): THREE.Group {
  const { rnd, R, jit } = seeded(23);
  const group = new T.Group();
  group.name = 'pirate_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });

  // Arbustos pequenos, em tufos de poucas folhas junto às trilhas, às praias de grama e às pedras
  const GR = [0x3f9a30, 0x4aa638, 0x358a2b, 0x5cb43e];
  const bushes: Inst[] = [];
  const clumps: [number, number][] = [];
  for (let t = 0; clumps.length < 24 && t < 60000; t++) {
    const x = R(-60, 58);
    const z = R(-50, 34);
    const h = H(x, z);
    const near = trailDistance(x, z);
    if (h < sandLine(x, z) + 0.6 || h > 9 || slope(x, z) > 0.55 || near < 1.8 || (near > 6 && rnd() > 0.2) || !isFree(occ, x, z, 1.5)) continue;
    if (clumps.some(([cx, cz]) => hyp(x - cx, z - cz) < 7)) continue;
    clumps.push([x, z]);
  }
  for (const [cx, cz] of clumps) {
    for (let k = 0; k < 5 && bushes.length < VEG_BUDGET.bushes * 2; k++) {
      const x = cx + R(-2.2, 2.2);
      const z = cz + R(-2.2, 2.2);
      if (H(x, z) < sandLine(x, z) + 0.4 || slope(x, z) > 0.7 || trailDistance(x, z) < 1.5 || !isFree(occ, x, z, 0.5)) continue;
      const s = R(0.55, 1.05);
      const gy = groundY(x, z);
      bushes.push({ p: [x, gy + s * 0.3, z], s: [s, s * 0.8, s], ry: rnd() * 6, c: jit(GR[(rnd() * 4) | 0], 0.12) });
      bushes.push({ p: [x + R(-0.4, 0.4), gy + s * 0.7, z + R(-0.4, 0.4)], s: [s * 0.6, s * 0.55, s * 0.6], ry: rnd() * 6, c: jit(GR[(rnd() * 4) | 0], 0.12) });
    }
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'pirate_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  // Palmeiras: só nos grupos escolhidos; troncos bloqueiam o jogador (colisores na mesma ordem das instâncias, ver `IslandProps`)
  const palmCol: Collider[] = [];
  const palms: Inst[] = [];
  for (const [cx, cz, n, spread] of PALM_CLUSTERS) {
    let placed = 0;
    for (let t = 0; placed < n && palms.length < VEG_BUDGET.palms && t < 400; t++) {
      const x = cx + R(-spread, spread);
      const z = cz + R(-spread, spread);
      const h = H(x, z);
      if (h < 0.4 || h > 8 || !isFree(occ, x, z, 0.8) || slope(x, z) > 0.7 || trailDistance(x, z) < 1.8) continue;
      if (palms.some((q) => hyp(x - q.p[0], z - q.p[2]) < 2.4)) continue;
      const s = R(0.85, 1.45);
      const gy = groundY(x, z);
      palms.push({ p: [x, gy - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
      palmCol.push(cylCollider(x, z, 0.28 * s, gy - 0.5, gy + 4.6 * s));
      placed++;
    }
  }
  const palmMesh = instanced(palmGeometry(), propMaterial(), palms, true, 'pirate_palms');
  palmMesh.userData.colliders = palmCol;
  group.add(palmMesh);

  // Rochedos: blocos nas encostas e no pé das montanhas, e pedras da arrebentação. Três formas, tons de pedra variados.
  const rockShape = [rockGeometry(31), rockGeometry(37, 0.75), rockGeometry(41, 1.35)];
  const lists: Inst[][] = [[], [], []];
  const cols: Collider[][] = [[], [], []];
  const addRock = (x: number, y: number, z: number, s: number, sy: number, low: number) => {
    const k = (rnd() * 3) | 0;
    lists[k].push({ p: [x, y, z], s: [s, s * sy, s], ry: rnd() * 6, c: jit(ROCK_TONES[(rnd() * ROCK_TONES.length) | 0], 0.14) });
    cols[k].push(cylCollider(x, z, 0.75 * s, low, y + 0.65 * s * sy));
  };
  let nCliff = 0;
  for (let t = 0; nCliff < VEG_BUDGET.cliffRocks && t < 60000; t++) {
    const x = R(-62, 60);
    const z = R(-52, 36);
    const h = H(x, z);
    const s = R(0.9, 2.8);
    // encostas e pé das montanhas, longe das trilhas (o colisor tem 0,75·s de raio)
    if (h > 1.6 && slope(x, z) > 0.7 && trailDistance(x, z) > 0.75 * s + 1 && isFree(occ, x, z, 0.75 * s + 0.6)) {
      const gy = groundY(x, z);
      addRock(x, gy - s * 0.1, z, s, R(0.7, 1.5), gy - s);
      nCliff++;
    }
  }
  let nShore = 0;
  for (let t = 0; nShore < VEG_BUDGET.shoreRocks && t < 40000; t++) {
    const x = R(-62, 60);
    const z = R(-50, 36);
    const h = H(x, z);
    // pedras da arrebentação, longe do cais (o modelo também deixava o píer livre)
    if (h > -1.5 && h < 0.4 && !(z > 21 && x > -17 && x < 20) && (x < 5 || rnd() < 0.3)) {
      addRock(x, 0.05, z, R(0.7, 2.1), 0.6, -3);
      nShore++;
    }
  }
  // Uma malha instanciada por formato (a primeira se chama `pirate_rocks`; o orçamento é a soma das três)
  lists.forEach((l, k) => {
    const im = instanced(rockShape[k], plain, l, true, k === 0 ? 'pirate_rocks' : `pirate_rocks_${k}`);
    im.userData.colliders = cols[k];
    group.add(im);
  });

  // Espinhaços: rochedos altos e afunilados nas cristas e paredões das montanhas
  const spires: Inst[] = [];
  const spireCol: Collider[] = [];
  const spireGeo = spireGeometry(53);
  for (let t = 0; spires.length < VEG_BUDGET.spires && t < 60000; t++) {
    const x = R(-56, 52);
    const z = R(-44, 12);
    const h = H(x, z);
    const s = R(1.1, 2.0);
    if (h > 8 && slope(x, z) > 0.8 && trailDistance(x, z) > 3 + s && isFree(occ, x, z, s * 0.8)) {
      const gy = groundY(x, z);
      spires.push({ p: [x, gy - 0.6, z], s: [s, s * R(0.9, 1.5), s], ry: rnd() * 6, c: jit(ROCK_TONES[(rnd() * ROCK_TONES.length) | 0], 0.12) });
      spireCol.push(cylCollider(x, z, 0.8 * s, gy - 1, gy + 2.2 * s));
    }
  }
  const spireMesh = instanced(spireGeo, propMaterial(), spires, true, 'pirate_spires');
  spireMesh.userData.colliders = spireCol;
  group.add(spireMesh);
  return group;
}

import * as THREE from 'three';
import { cylCollider, type Collider } from './colliders';
import { caveiraHeight as H, caveiraPathDistance, caveiraTrailDistance, LAKE, SKULL } from './caveiraIsland';
import { hyp } from './islandMath';
import { instanced, palmGeometry, rockGeometry, spireGeometry, type Inst, spaceOut } from './pirateVegetation';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';

const T = THREE;

/** Quantidades do modelo (densidade cheia; o nível de detalhe mostra uma fração). */
export const CAVEIRA_VEG = { bushes: 44, jungleTrees: 0, mangroves: 0, ferns: 0, palms: 24, rocks: 200, spires: 12 };
export const CAVEIRA_DETAILS = { femurs: 55, skulls: 26, shells: 140, logs: 20, corals: 170 };

/** Áreas ocupadas (x, z, raio) por peças do posto: a vegetação não nasce nelas. */
export type Occupied = [number, number, number][];

const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;

/** Livre para plantar: fora do lago, do platô da caveira, das trilhas e das peças. */
export function caveiraFree(occ: Occupied, x: number, z: number, r: number): boolean {
  if (hyp(x - LAKE.x, z - LAKE.z) < LAKE.r || hyp(x - SKULL.x, z - SKULL.z) < 14 || caveiraPathDistance(x, z) < r + 0.8) return false;
  for (const [ox, oz, or] of occ) if (hyp(x - ox, z - oz) < or + r) return false;
  return true;
}

/** Árvore da selva do modelo: tronco e três copas. */
function jungleTree(): THREE.BufferGeometry {
  return new PropBuilder()
    .seg(0, 0, 0, 0, 5, 0, 0.42, 0.26, 5, 0x5a4128)
    .add(new T.IcosahedronGeometry(1, 0), 0, 5.2, 0, 0x2f7a2c, 0, 0, 0, 3, 2.2, 3)
    .add(new T.IcosahedronGeometry(1, 0), 0.8, 6.6, 0.4, 0x3a8c30, 0, 0, 0, 2.3, 1.7, 2.3)
    .add(new T.IcosahedronGeometry(1, 0), -0.6, 7.6, -0.3, 0x276b25, 0, 0, 0, 1.8, 1.4, 1.8)
    .build();
}

/** Mangue do pântano: tronco sobre raízes em arco e copa baixa. */
function mangrove(): THREE.BufferGeometry {
  const b = new PropBuilder().seg(0, 1.2, 0, 0, 3, 0, 0.3, 0.22, 5, 0x4a3a28);
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9;
    b.seg(0, 2, 0, Math.cos(a) * 1.5, -0.2, Math.sin(a) * 1.5, 0.1, 0.04, 4, 0x4a3a28);
  }
  return b
    .add(new T.IcosahedronGeometry(1, 0), 0, 3.6, 0, 0x356f2c, 0, 0, 0, 1.9, 1.2, 1.9)
    .add(new T.IcosahedronGeometry(1, 0), 0.5, 4.4, 0.3, 0x2f7a2c, 0, 0, 0, 1.3, 0.9, 1.3)
    .build();
}

/**
 * Vegetação e pedras da Caveira, em malhas instanciadas (uma chamada de desenho por tipo): arbustos, árvores da
 * selva, mangues em volta do lago, samambaias, palmeiras e pedras (anel de pedras ao redor da caveira, encostas e
 * arrebentação). Troncos e pedras levam colisores (em `userData.colliders`, na ordem das instâncias).
 */
export function buildCaveiraVegetation(occ: Occupied, groundY: (x: number, z: number) => number): THREE.Group {
  const { rnd, R, jit } = seeded(29);
  const group = new T.Group();
  group.name = 'caveira_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });
  const free = (x: number, z: number, r: number) => caveiraFree(occ, x, z, r);
  const withColliders = (im: THREE.InstancedMesh, list: Collider[]) => {
    im.userData.colliders = list;
    group.add(im);
  };

  // Arbustos pequenos e espaçados, junto às trilhas e às margens do lago
  const GR = [0x2c7a2a, 0x3a8c30, 0x276b25, 0x4a9a35, 0x5cb43e];
  const bushes: Inst[] = [];
  const bushesAt: [number, number][] = [];
  for (let t = 0; bushes.length < CAVEIRA_VEG.bushes * 2 && t < 120000; t++) {
    const x = R(-46, 52);
    const z = R(-38, 30);
    const h = H(x, z);
    const near = caveiraTrailDistance(x, z);
    if (h < 1.9 || slope(x, z) > 0.8 || !free(x, z, 1) || near > 10 || rnd() > 0.7) continue;
    if (!spaceOut(bushesAt, x, z, 4)) continue;
    const s = R(0.55, 1.05);
    const gy = groundY(x, z);
    bushes.push({ p: [x, gy + s * 0.3, z], s: [s, s * 0.8, s], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
    bushes.push({ p: [x + R(-0.4, 0.4), gy + s * 0.7, z + R(-0.4, 0.4)], s: [s * 0.6, s * 0.55, s * 0.6], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'caveira_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  const trees: Inst[] = [];
  const treeCol: Collider[] = [];
  for (let t = 0; trees.length < CAVEIRA_VEG.jungleTrees && t < 60000; t++) {
    const x = R(-46, 52);
    const z = R(-38, 25);
    const h = H(x, z);
    if (h < 2.4 || slope(x, z) > 0.9 || !free(x, z, 2.4)) continue;
    const s = R(0.9, 1.4);
    const gy = groundY(x, z);
    trees.push({ p: [x, gy - 0.2, z], s: [s, s, s], ry: rnd() * 6, c: jit(0xffffff, 0.3) });
    treeCol.push(cylCollider(x, z, 0.4 * s, gy - 0.5, gy + 4.8 * s));
  }
  withColliders(instanced(jungleTree(), propMaterial(), trees, true, 'caveira_trees'), treeCol);

  const mang: Inst[] = [];
  const mangCol: Collider[] = [];
  for (let t = 0; mang.length < CAVEIRA_VEG.mangroves && t < 9000; t++) {
    const a = R(0, 6.28);
    const r = R(8, 13);
    const x = LAKE.x + Math.cos(a) * r;
    const z = LAKE.z + Math.sin(a) * r;
    const h = H(x, z);
    if (h <= 0.6 || h >= 3.2) continue;
    const s = R(0.8, 1.3);
    const gy = groundY(x, z);
    mang.push({ p: [x, gy, z], s: [s, s, s], ry: rnd() * 6, c: jit(0xffffff, 0.25) });
    mangCol.push(cylCollider(x, z, 0.32 * s, gy + 0.6 * s, gy + 3 * s));
  }
  withColliders(instanced(mangrove(), propMaterial(), mang, true, 'caveira_mangroves'), mangCol);

  const ferns: Inst[] = [];
  for (let t = 0; ferns.length < CAVEIRA_VEG.ferns && t < 40000; t++) {
    const x = R(-46, 52);
    const z = R(-38, 30);
    const h = H(x, z);
    if (h > 1.9 && slope(x, z) < 0.9 && free(x, z, 0.5)) ferns.push({ p: [x, groundY(x, z) + 0.35, z], s: [R(0.8, 1.4), R(0.6, 1.2), R(0.8, 1.4)], ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0x3a8c30 : 0x5cb43e, 0.15) });
  }
  group.add(instanced(new T.ConeGeometry(0.6, 1.1, 5), plain, ferns, false, 'caveira_ferns'));

  // Palmeiras: poucas, em grupos escolhidos (cauda de areia, margem do lago, trilha leste, atol)
  const PALM_SPOTS: [number, number, number, number][] = [
    [-14, 17, 3, 5],
    [-6, 8, 2, 4],
    [14, 12, 2, 4],
    [26, 8, 3, 5],
    [34, 24, 2, 5],
    [40, 34, 2, 5],
    [-22, 4, 2, 4],
    [16, -2, 2, 3],
    [-8, -14, 2, 4],
    [30, -14, 2, 4],
  ];
  const palms: Inst[] = [];
  const palmCol: Collider[] = [];
  const palmsAt: [number, number][] = [];
  for (const [cx, cz, n, spread] of PALM_SPOTS) {
    let placed = 0;
    for (let t = 0; placed < n && palms.length < CAVEIRA_VEG.palms && t < 500; t++) {
      const x = cx + R(-spread, spread);
      const z = cz + R(-spread, spread);
      const h = H(x, z);
      if (h < 0.6 || h > 6 || !free(x, z, 0.8) || slope(x, z) > 0.8 || !spaceOut(palmsAt, x, z, 3)) continue;
      const s = R(0.85, 1.45);
      const gy = groundY(x, z);
      palms.push({ p: [x, gy - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
      palmCol.push(cylCollider(x, z, 0.28 * s, gy - 0.5, gy + 4.6 * s));
      placed++;
    }
  }
  withColliders(instanced(palmGeometry(), propMaterial(), palms, true, 'caveira_palms'), palmCol);

  // Pedras: anel ao redor da caveira, encostas e arrebentação. Três formatos irregulares e tons de pedra variados.
  const TONES = [0x8a8574, 0x7d7868, 0x948b78, 0x6d6a60, 0x9a9588];
  const shapes = [rockGeometry(61), rockGeometry(67, 0.75), rockGeometry(71, 1.35)];
  const lists: Inst[][] = [[], [], []];
  const cols: Collider[][] = [[], [], []];
  let nRocks = 0;
  const rock = (x: number, y: number, z: number, s: number, sy: number, c: number) => {
    const k = (rnd() * 3) | 0;
    lists[k].push({ p: [x, y, z], s: [s, s * sy, s], ry: rnd() * 6, c });
    cols[k].push(cylCollider(x, z, 0.75 * s, y - s, y + 0.8 * s * sy));
    nRocks++;
  };
  for (let i = 0; i < 26; i++) {
    const a = R(0, 6.28);
    const r = R(12, 17);
    const x = SKULL.x + Math.cos(a) * r;
    const z = SKULL.z + Math.sin(a) * r;
    // a frente da caveira (a trilha chega por ali) fica livre
    if (z > SKULL.z + 9 && Math.abs(x - SKULL.x) < 4) continue;
    rock(x, groundY(x, z), z, R(1.2, 2.8), 0.8, jit(TONES[(rnd() * 5) | 0], 0.14));
  }
  for (let t = 0; nRocks < 90 && t < 40000; t++) {
    const x = R(-46, 52);
    const z = R(-38, 32);
    const h = H(x, z);
    const s = R(0.9, 2.6);
    if (h > 2.5 && slope(x, z) > 0.7 && free(x, z, 0) && caveiraTrailDistance(x, z) > 0.75 * s + 1) rock(x, groundY(x, z), z, s, R(0.7, 1.5), jit(TONES[(rnd() * 5) | 0], 0.14));
  }
  for (let t = 0; nRocks < CAVEIRA_VEG.rocks && t < 30000; t++) {
    const x = R(-48, 52);
    const z = R(-40, 48);
    const h = H(x, z);
    if (h > -1.2 && h < 0.5) rock(x, 0.05, z, R(0.5, 1.6), 0.6, jit(TONES[(rnd() * 5) | 0], 0.14));
  }
  shapes.forEach((g, k) => withColliders(instanced(g, plain, lists[k], true, k === 0 ? 'caveira_rocks' : `caveira_rocks_${k}`), cols[k]));

  // Espinhaços: rochedos altos e afunilados nas cristas das colinas
  const spires: Inst[] = [];
  const spireCol: Collider[] = [];
  for (let t = 0; spires.length < CAVEIRA_VEG.spires && t < 60000; t++) {
    const x = R(-46, 52);
    const z = R(-40, 20);
    const h = H(x, z);
    const s = R(1.1, 2);
    if (h > 6.5 && slope(x, z) > 0.7 && free(x, z, s * 0.8) && caveiraTrailDistance(x, z) > 3 + s) {
      const gy = groundY(x, z);
      spires.push({ p: [x, gy - 0.6, z], s: [s, s * R(0.9, 1.5), s], ry: rnd() * 6, c: jit(TONES[(rnd() * 5) | 0], 0.12) });
      spireCol.push(cylCollider(x, z, 0.8 * s, gy - 1, gy + 2.2 * s));
    }
  }
  withColliders(instanced(spireGeometry(79), propMaterial(), spires, true, 'caveira_spires'), spireCol);
  return group;
}

/**
 * Enfeites de perto da Caveira (do modelo): fêmures e caveirinhas na praia, conchas, troncos trazidos pelo mar, algas
 * e corais no raso. Só aparecem perto da ilha.
 */
export function buildCaveiraDetails(groundY: (x: number, z: number) => number): THREE.Group {
  const { rnd, R, jit } = seeded(31);
  const group = new T.Group();
  group.name = 'caveira_details';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95, metalness: 0 });
  const scatter = (n: number, x0: number, x1: number, z0: number, z1: number, ok: (h: number) => boolean, make: (x: number, z: number, h: number, gy: number) => Inst, tries = 20000) => {
    const out: Inst[] = [];
    for (let t = 0; out.length < n && t < tries; t++) {
      const x = R(x0, x1);
      const z = R(z0, z1);
      const h = H(x, z);
      if (ok(h)) out.push(make(x, z, h, groundY(x, z)));
    }
    return out;
  };
  const tag = (im: THREE.InstancedMesh) => {
    im.castShadow = false;
    group.add(im);
  };
  const beach = (h: number) => h > 0.6 && h < 1.9;

  const femur = new PropBuilder()
    .seg(-1, 0, 0, 1, 0, 0, 0.1, 0.1, 5, 0xe3dcc6)
    .add(new T.IcosahedronGeometry(0.22, 0), -1, 0, 0, 0xe3dcc6)
    .add(new T.IcosahedronGeometry(0.22, 0), 1, 0, 0.1, 0xe3dcc6)
    .add(new T.IcosahedronGeometry(0.2, 0), 1, 0, -0.12, 0xe3dcc6)
    .build();
  tag(instanced(femur, propMaterial(), scatter(CAVEIRA_DETAILS.femurs, -45, 50, -38, 45, beach, (x, z, _h, gy) => ({ p: [x, gy + 0.12, z], s: [R(1, 2.4), 1, 1], ry: rnd() * 6, c: jit(0xffffff, 0.15) })), false, 'caveira_femurs'));

  const skull = new PropBuilder()
    .add(new T.IcosahedronGeometry(0.5, 0), 0, 0.5, 0, 0xe9e3cf, 0, 0, 0, 1, 0.9, 1.1)
    .box(0.5, 0.25, 0.5, 0, 0.15, 0.3, 0xdcd5c0)
    .box(0.12, 0.12, 0.1, -0.17, 0.55, 0.45, 0x111111)
    .box(0.12, 0.12, 0.1, 0.17, 0.55, 0.45, 0x111111)
    .build();
  tag(instanced(skull, propMaterial(), scatter(CAVEIRA_DETAILS.skulls, -45, 50, -38, 45, beach, (x, z, _h, gy) => { const s = R(0.8, 1.5); return { p: [x, gy, z], s: [s, s, s], ry: rnd() * 6, c: jit(0xffffff, 0.15) }; }), false, 'caveira_skulls'));

  const SH = [0xf2a0b0, 0xf4efe0, 0xf29a4a, 0xd9473a];
  tag(instanced(new T.IcosahedronGeometry(1, 0), plain, scatter(CAVEIRA_DETAILS.shells, -45, 50, -38, 46, (h) => h > 0.6 && h < 1.7, (x, z, _h, gy) => ({ p: [x, gy + 0.1, z], s: [R(0.15, 0.35), R(0.08, 0.2), R(0.15, 0.35)], ry: rnd() * 6, c: jit(SH[(rnd() * 4) | 0], 0.1) })), false, 'caveira_shells'));
  tag(instanced(new T.CylinderGeometry(0.2, 0.25, 1, 6).rotateZ(Math.PI / 2), plain, scatter(CAVEIRA_DETAILS.logs, -45, 50, -38, 46, (h) => h > 0.7 && h < 1.7, (x, z, _h, gy) => ({ p: [x, gy + 0.2, z], s: [R(1.5, 3.6), 1, 1], ry: rnd() * 6, c: jit(0x8b7a60, 0.25) })), false, 'caveira_logs'));

  const coral = new PropBuilder();
  for (let i = 0; i < 6; i++) coral.add(new T.ConeGeometry(0.16, 1, 5), R(-0.4, 0.4), 0.5, R(-0.4, 0.4), 0xffffff, R(-0.5, 0.5), 0, R(-0.5, 0.5));
  const CL = [0xe86a8a, 0xf29a4a, 0xb05ac0, 0xd9473a, 0xf2c14e];
  tag(instanced(coral.build(), propMaterial(), scatter(CAVEIRA_DETAILS.corals, -48, 52, -40, 48, (h) => h > -2.2 && h < -0.3, (x, z, h) => { const s = R(0.9, 1.6); return { p: [x, h, z], s: [s, s, s], ry: rnd() * 6, c: jit(CL[(rnd() * 5) | 0], 0.1) }; }, 30000), false, 'caveira_corals'));
  return group;
}

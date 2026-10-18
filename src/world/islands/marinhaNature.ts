import * as THREE from 'three';
import { cylCollider, type Collider } from './colliders';
import { hyp } from './islandMath';
import { BASIN, marinhaHeight as H, NAVY_PIER, polySd, WALL } from './marinhaIsland';
import { PIERS } from './marinhaTown';
import type { Ctx } from './marinhaKit';
import { instanced, palmGeometry, type Inst } from './pirateVegetation';
import { propMaterial, PropBuilder } from './propMesh';

const T = THREE;

/** Quantidades (densidade cheia; o nível de detalhe mostra uma fração). */
export const MARINHA_VEG = { bushes: 420, palms: 38, jungle: 62, cliffRocks: 70, shoreRocks: 90 };
export const MARINHA_DETAILS = { shells: 140, pebbles: 90, corals: 230, logs: 14 };

/** Contorno do platô (mesmo de `marinhaIsland.ts`), para não plantar nada no pátio. */
const PLATEAU: [number, number][] = [...WALL, [41, -25], [-26, -27], [-39, -17]];
const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
const inYard = (x: number, z: number) => polySd(PLATEAU, x, z) < 2.5;
/** Terraço do cais e a enseada: livres de plantas e pedras. */
const onTerrace = (x: number, z: number) => x > -28 && x < 47 && z > 0 && z < 36 && H(x, z) < 2.4;
const inNavyDock = (x: number, z: number) =>
  (x > NAVY_PIER.walk.x0 - 3 && x < NAVY_PIER.walk.x1 + 3 && z > NAVY_PIER.walk.z - 5 && z < 68) ||
  (Math.abs(x - NAVY_PIER.bridge.x) < 4 && z > NAVY_PIER.bridge.z0 - 2 && z < NAVY_PIER.walk.z);
const nearPier = (x: number, z: number) => inNavyDock(x, z) || PIERS.some((p) => p.pts.some(([px, pz], i) => i < p.pts.length - 1 && distSeg(x, z, px, pz, p.pts[i + 1][0], p.pts[i + 1][1]) < 4));
const inBasin = (x: number, z: number) => hyp((x - BASIN.x) / BASIN.rx, (z - BASIN.z) / BASIN.rz) < 1.35;

function distSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
  return hyp(x - ax - t * vx, z - az - t * vz);
}

const isFree = (c: Ctx, x: number, z: number, r: number) => {
  for (const [ox, oz, or] of c.occ) if (hyp(x - ox, z - oz) < or + r) return false;
  return true;
};

/** Árvore da mata: tronco e três copas de cores diferentes (as copas redondas escuras do modelo). */
function jungleTreeGeometry(): THREE.BufferGeometry {
  const b = new PropBuilder();
  b.cyl(0.3, 0.42, 3.6, 5, 0, 1.8, 0, 0x6b4a2c);
  b.add(new T.IcosahedronGeometry(2.4, 0), 0, 4.6, 0, 0x2c7a2a, 0, 0, 0, 1, 0.85, 1);
  b.add(new T.IcosahedronGeometry(1.8, 0), 1.0, 6.2, 0.4, 0x3a8c30);
  b.add(new T.IcosahedronGeometry(1.5, 0), -1.1, 5.7, -0.5, 0x276b25);
  return b.build();
}

/** Mata, palmeiras, arbustos e pedras (instanciados; só as palmeiras e árvores projetam sombra). */
export function buildMarinhaVegetation(c: Ctx): THREE.Group {
  const { rnd, R, jit, groundY } = c;
  const group = new T.Group();
  group.name = 'marinha_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });
  const GR = [0x3f9a30, 0x4aa638, 0x358a2b, 0x5cb43e, 0x2f7a27];

  const bushes: Inst[] = [];
  for (let t = 0; bushes.length < MARINHA_VEG.bushes * 2 && t < 120000; t++) {
    const x = R(-66, 66);
    const z = R(-52, 40);
    const h = H(x, z);
    if (h < 1.2 || inYard(x, z) || onTerrace(x, z) || slope(x, z) > 1 || !isFree(c, x, z, 1) || rnd() > Math.min(1, 0.25 + h / 9)) continue;
    const s = R(1.4, 2.6);
    const gy = groundY(x, z);
    bushes.push({ p: [x, gy + s * 0.4, z], s: [s, s * 0.85, s], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
    bushes.push({ p: [x + R(-1, 1), gy + s * 0.95, z + R(-1, 1)], s: [s * 0.65, s * 0.6, s * 0.65], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'marinha_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  const trees: Inst[] = [];
  const treeCol: Collider[] = [];
  for (let t = 0; trees.length < MARINHA_VEG.jungle && t < 80000; t++) {
    const x = R(-64, 64);
    const z = R(-52, -6);
    const h = H(x, z);
    if (h < 3 || inYard(x, z) || slope(x, z) > 0.9 || !isFree(c, x, z, 1.4) || rnd() > 0.7) continue;
    const s = R(0.9, 1.5);
    const gy = groundY(x, z);
    trees.push({ p: [x, gy - 0.2, z], s: [s, s * R(0.9, 1.25), s], ry: rnd() * 6.28, c: jit(0xffffff, 0.3) });
    treeCol.push(cylCollider(x, z, 0.4 * s, gy - 0.5, gy + 3.8 * s));
  }
  const treeMesh = instanced(jungleTreeGeometry(), propMaterial(), trees, true, 'marinha_jungle');
  treeMesh.userData.colliders = treeCol;
  group.add(treeMesh);

  const palms: Inst[] = [];
  const palmCol: Collider[] = [];
  for (let t = 0; palms.length < MARINHA_VEG.palms && t < 80000; t++) {
    const x = R(-66, 66);
    const z = R(-40, 40);
    const h = H(x, z);
    if (h < 0.5 || h > 5 || inYard(x, z) || (x < 42 && polySd(PLATEAU, x, z) < 10 && !onTerrace(x, z)) || (onTerrace(x, z) && rnd() > 0.15) || inBasin(x, z) || nearPier(x, z) || slope(x, z) > 0.7 || !isFree(c, x, z, 0.8)) continue;
    const s = R(0.8, 1.45);
    const gy = groundY(x, z);
    palms.push({ p: [x, gy - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
    palmCol.push(cylCollider(x, z, 0.28 * s, gy - 0.5, gy + 4.6 * s));
  }
  const palmMesh = instanced(palmGeometry(), propMaterial(), palms, true, 'marinha_palms');
  palmMesh.userData.colliders = palmCol;
  group.add(palmMesh);

  // Rochas do penhasco (com capa de musgo) e da arrebentação
  const rocks: Inst[] = [];
  const caps: Inst[] = [];
  const rockCol: Collider[] = [];
  for (let t = 0; rocks.length < MARINHA_VEG.cliffRocks && t < 30000; t++) {
    const x = R(-62, 62);
    const z = R(-50, 30);
    const h = H(x, z);
    const s = R(1.6, 4.2);
    if (h > 2 && slope(x, z) > 0.55 && !inYard(x, z) && isFree(c, x, z, 0.75 * s)) {
      const gy = groundY(x, z);
      const ry = rnd() * 6;
      rocks.push({ p: [x, gy, z], s: [s, s * R(0.8, 1.5), s], ry, c: jit(0x9a8e7c, 0.2) });
      caps.push({ p: [x, gy + s * 0.78, z], s: [s * 0.8, s * 0.25, s * 0.8], ry, c: jit(0x5fa83a, 0.15) });
      rockCol.push(cylCollider(x, z, 0.75 * s, gy - s, gy + 0.65 * s));
    }
  }
  const nCliff = rocks.length;
  for (let t = 0; rocks.length < nCliff + MARINHA_VEG.shoreRocks && t < 40000; t++) {
    const x = R(-84, 84);
    const z = R(-62, 56);
    const h = H(x, z);
    const s = R(0.8, 2.6);
    if (h > -2.6 && h < 0.5 && !onTerrace(x, z) && !inBasin(x, z) && !nearPier(x, z) && hyp(x - 40, z - 38) > 9) {
      rocks.push({ p: [x, 0.05, z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x9a8e7c, 0.2) });
      caps.push({ p: [x, 0.05 + s * 0.42, z], s: [0.001, 0.001, 0.001], ry: 0, c: 0x5fa83a });
      rockCol.push(cylCollider(x, z, 0.75 * s, -3, 0.05 + 0.5 * s));
    }
  }
  const rockMesh = instanced(new T.DodecahedronGeometry(1, 0), plain, rocks, false, 'marinha_rocks');
  rockMesh.userData.colliders = rockCol;
  group.add(rockMesh);
  group.add(instanced(new T.IcosahedronGeometry(1, 0), plain, caps, false, 'marinha_rock_moss'));
  return group;
}

/** Enfeites de perto: conchas, pedrinhas, troncos na praia e corais no raso. */
export function buildMarinhaDetails(c: Ctx): THREE.Group {
  const { rnd, R, jit, groundY } = c;
  const group = new T.Group();
  group.name = 'marinha_details';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95, metalness: 0 });
  const add = (im: THREE.InstancedMesh) => {
    im.castShadow = false;
    group.add(im);
  };
  const logs: Inst[] = [];
  for (let t = 0; logs.length < MARINHA_DETAILS.logs && t < 6000; t++) {
    const x = R(-66, 66);
    const z = R(-30, 36);
    const h = H(x, z);
    if (h > 0.5 && h < 1.5 && !onTerrace(x, z) && !inYard(x, z)) logs.push({ p: [x, groundY(x, z) + 0.2, z], s: [R(1.5, 3.2), 1, 1], ry: rnd() * 6, c: jit(0x8b7a60, 0.25) });
  }
  add(instanced(new T.CylinderGeometry(0.2, 0.25, 1, 6).rotateZ(Math.PI / 2), plain, logs, false, 'marinha_logs'));
  const SH = [0xf2a0b0, 0xf4efe0, 0xf29a4a, 0xd9473a];
  const shells: Inst[] = [];
  for (let t = 0; shells.length < MARINHA_DETAILS.shells && t < 8000; t++) {
    const x = R(-66, 66);
    const z = R(-30, 38);
    const h = H(x, z);
    if (h > 0.4 && h < 1.5 && !inYard(x, z) && !nearPier(x, z) && isFree(c, x, z, 0)) shells.push({ p: [x, groundY(x, z) + 0.1, z], s: [R(0.15, 0.35), R(0.08, 0.2), R(0.15, 0.35)], ry: rnd() * 6, c: jit(SH[(rnd() * 4) | 0], 0.1) });
  }
  add(instanced(new T.IcosahedronGeometry(1, 0), plain, shells, false, 'marinha_shells'));
  const pebbles: Inst[] = [];
  for (let t = 0; pebbles.length < MARINHA_DETAILS.pebbles && t < 9000; t++) {
    const x = R(-66, 66);
    const z = R(-30, 38);
    const h = H(x, z);
    if (h > 0.5 && h < 1.7 && !inYard(x, z) && !nearPier(x, z) && isFree(c, x, z, 0)) {
      const s = R(0.3, 0.7);
      pebbles.push({ p: [x, groundY(x, z), z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x9a8e7c, 0.2) });
    }
  }
  add(instanced(new T.DodecahedronGeometry(1, 0), plain, pebbles, false, 'marinha_pebbles'));
  const coral = new PropBuilder();
  for (let i = 0; i < 6; i++) coral.add(new T.ConeGeometry(0.16, 1, 5), R(-0.4, 0.4), 0.5, R(-0.4, 0.4), 0xffffff, R(-0.5, 0.5), 0, R(-0.5, 0.5));
  const CL = [0xe86a8a, 0xf29a4a, 0xb05ac0, 0xd9473a, 0xf2c14e];
  const corals: Inst[] = [];
  for (let t = 0; corals.length < MARINHA_DETAILS.corals && t < 40000; t++) {
    const x = R(-84, 84);
    const z = R(-60, 56);
    const h = H(x, z);
    if (h > -2.4 && h < -0.3 && !nearPier(x, z)) {
      const s = R(0.9, 1.7);
      corals.push({ p: [x, h, z], s: [s, s, s], ry: rnd() * 6, c: jit(CL[(rnd() * 5) | 0], 0.1) });
    }
  }
  add(instanced(coral.build(), propMaterial(), corals, false, 'marinha_corals'));
  return group;
}

/** Torres de rocha do penhasco oeste (os pináculos do modelo): prismas afunilados em camadas com capa de musgo. */
export function cliffSpires(c: Ctx): void {
  const { out, R, groundY } = c;
  const spots: [number, number, number][] = [[-45, -27, 17], [-39, -19, 11], [-53, -15, 12], [-34, -32, 10], [-48, -6, 8], [-57, -24, 7], [-42, -34, 9]];
  for (const [x, z, h] of spots) {
    const y = groundY(x, z) - 1.5;
    const b = new PropBuilder();
    const w = R(3.2, 4.4);
    b.seg(0, 0, 0, R(-0.5, 0.5), h * 0.55, R(-0.5, 0.5), w, w * 0.62, 6, 0x9a8e7c);
    b.seg(0, h * 0.55, 0, R(-0.4, 0.4), h, R(-0.4, 0.4), w * 0.62, w * 0.4, 5, 0xa89c88);
    b.add(new T.IcosahedronGeometry(w * 0.46, 0), 0, h + 0.1, 0, 0x5fa83a, 0, 0, 0, 1.15, 0.5, 1.15);
    b.collideCyl(w * 0.75, y - 2, y + h * 0.5, 0, 0);
    out.group(b, x, y, z, R(0, 6));
    c.occ.push([x, z, w + 1]);
  }
}

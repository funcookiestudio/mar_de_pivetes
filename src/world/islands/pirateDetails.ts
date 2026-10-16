import * as THREE from 'three';
import { hyp } from './islandMath';
import type { Collider } from './colliders';
import { FORT, groundY, isFree, type Occupied } from './pirateOutpost';
import { pathDistance, pirateHeight as H } from './pirateIsland';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';

const T = THREE;

/**
 * Detalhes de perto da Ilha Pirata, além do modelo: capim, flores, conchas, estrelas-do-mar, troncos trazidos pelo mar,
 * caranguejos, algas na beira d'água, pedrinhas nas trilhas, e peças do posto (barcos a remo, canhões no forte,
 * lanternas, poço, varal de redes, placa). Só aparecem perto da ilha (ver `IslandProps`).
 */
export const DETAIL_BUDGET = { tufts: 1800, flowers: 500, shells: 220, starfish: 60, logs: 26, crabs: 14, kelp: 160, pebbles: 380 };

const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
const sandLine = (x: number, z: number) => 1 + 1.8 * Math.min(1, Math.max(0, (x - 14) / 16)) * Math.min(1, Math.max(0, (z + 16) / 10));

interface Inst {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  rz?: number;
  c: number;
}

function instanced(g: THREE.BufferGeometry, mat: THREE.Material, list: Inst[], name: string): THREE.InstancedMesh {
  const im = new T.InstancedMesh(g, mat, list.length);
  const d = new T.Object3D();
  const c = new T.Color();
  list.forEach((a, i) => {
    d.position.set(a.x, a.y, a.z);
    d.rotation.set(0, a.ry, a.rz ?? 0);
    d.scale.set(a.sx, a.sy, a.sz);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, c.setHex(a.c));
  });
  im.receiveShadow = true;
  im.computeBoundingSphere();
  im.name = name;
  im.userData.total = list.length;
  return im;
}

/** Barco a remo emborcado na areia (popa, proa em cunha, bancos e remos). */
function rowboat(b: PropBuilder, x: number, z: number, ry: number) {
  const y = Math.max(groundY(x, z), 0.05);
  const p = new PropBuilder()
    .collideBox(1.5, 0.75, 3.8, 0, 0.3, 0.2)
    .box(1.3, 0.12, 3.2, 0, 0.1, 0, 0x6b4a2c)
    .box(0.1, 0.55, 3.2, 0.62, 0.35, 0, 0x7a5532, 0, 0, -0.18)
    .box(0.1, 0.55, 3.2, -0.62, 0.35, 0, 0x7a5532, 0, 0, 0.18)
    .box(1.4, 0.55, 0.1, 0, 0.35, -1.6, 0x5b412a)
    .add(new T.ConeGeometry(0.75, 1.1, 4), 0, 0.35, 2.05, 0x7a5532, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.55)
    .box(1.2, 0.08, 0.3, 0, 0.45, -0.4, 0x8b6a43)
    .box(1.2, 0.08, 0.3, 0, 0.45, 0.7, 0x8b6a43);
  for (const s of [-1, 1]) p.box(0.08, 0.05, 2.4, s * 0.9, 0.12, 0.2, 0xa88a5a, s * 0.3);
  b.group(p, x, y, z, ry);
}

/** Canhão com carreta e rodas, cano apontando para +z local. */
function cannon(b: PropBuilder, x: number, y: number, z: number, ry: number) {
  const p = new PropBuilder().box(0.8, 0.35, 1.3, 0, 0.3, 0, 0x4e3826).collideBox(1.1, 0.9, 1.6, 0, 0.45, 0.2);
  p.add(new T.CylinderGeometry(0.17, 0.24, 1.7, 8), 0, 0.62, 0.35, 0x2a2a2c, Math.PI / 2 - 0.12);
  for (const s of [-1, 1]) for (const zz of [-0.4, 0.45]) p.add(new T.CylinderGeometry(0.22, 0.22, 0.1, 8), s * 0.45, 0.22, zz, 0x3a2818, 0, 0, Math.PI / 2);
  b.group(p, x, y, z, ry);
}

/** Poste com lanterna de vidro amarelado. */
function lantern(b: PropBuilder, x: number, y: number, z: number) {
  b.solidCyl(0.07, 0.09, 2.4, 5, x, y + 1.2, z, 0x3b2b1c)
    .box(0.5, 0.06, 0.06, x + 0.22, y + 2.35, z, 0x3b2b1c)
    .box(0.24, 0.32, 0.24, x + 0.42, y + 2.12, z, 0xffd36a)
    .add(new T.ConeGeometry(0.2, 0.16, 4), x + 0.42, y + 2.36, z, 0x2a2118, 0, Math.PI / 4, 0);
}

/** `fortY`: altura do pátio do forte (onde ficam os canhões). Os colisores das peças do posto saem em `colliders`. */
export function buildPirateDetails(occ: Occupied, fortY: number): { group: THREE.Group; colliders: Collider[] } {
  const { rnd, R, jit } = seeded(37);
  const group = new T.Group();
  group.name = 'pirate_details';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95, metalness: 0 });
  const scatter = (n: number, ok: (x: number, z: number, h: number) => boolean, make: (x: number, z: number, h: number) => Inst, tries = 60000) => {
    const out: Inst[] = [];
    for (let t = 0; out.length < n && t < tries; t++) {
      const x = R(-64, 62);
      const z = R(-54, 40);
      const h = H(x, z);
      if (ok(x, z, h)) out.push(make(x, z, groundY(x, z)));
    }
    return out;
  };

  // Capim alto em tufos sobre a grama (não na praia, nem nas encostas de pedra)
  const tufts = scatter(
    DETAIL_BUDGET.tufts,
    (x, z, h) => h > sandLine(x, z) + 0.2 && h < 14 && slope(x, z) < 0.8 && isFree(occ, x, z, 0.3),
    (x, z, h) => ({ x, y: h + 0.25, z, sx: R(0.5, 1), sy: R(0.6, 1.2), sz: R(0.5, 1), ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0x9ab04a : 0x7ea23e, 0.15) }),
  );
  group.add(instanced(new T.ConeGeometry(0.35, 1, 5), plain, tufts, 'pirate_tufts'));

  // Flores pelos campos
  const FL = [0xf2d14e, 0xe86a8a, 0xf4efe0, 0xb05ac0, 0xf29a4a];
  const flowers = scatter(
    DETAIL_BUDGET.flowers,
    (x, z, h) => h > sandLine(x, z) + 0.3 && h < 10 && slope(x, z) < 0.6 && isFree(occ, x, z, 0.2),
    (x, z, h) => ({ x, y: h + 0.18, z, sx: 1, sy: 0.8, sz: 1, ry: rnd() * 6, c: jit(FL[(rnd() * FL.length) | 0], 0.1) }),
  );
  group.add(instanced(new T.IcosahedronGeometry(0.13, 0), plain, flowers, 'pirate_flowers'));

  // Praia: conchas, estrelas-do-mar, troncos, caranguejos
  const onSand = (x: number, z: number, h: number) => h > 0.15 && h < sandLine(x, z) && !(z > 21 && x > -15 && x < 13) && isFree(occ, x, z, 0.2);
  const SH = [0xf2a0b0, 0xf4efe0, 0xf29a4a, 0xd9473a];
  group.add(instanced(new T.IcosahedronGeometry(1, 0), plain, scatter(DETAIL_BUDGET.shells, onSand, (x, z, h) => ({ x, y: h + 0.06, z, sx: R(0.15, 0.32), sy: R(0.07, 0.16), sz: R(0.15, 0.32), ry: rnd() * 6, c: jit(SH[(rnd() * 4) | 0], 0.1) })), 'pirate_shells'));
  group.add(instanced(new T.CylinderGeometry(0.4, 0.4, 0.07, 5), plain, scatter(DETAIL_BUDGET.starfish, onSand, (x, z, h) => ({ x, y: h + 0.04, z, sx: 1, sy: 1, sz: 1, ry: rnd() * 6, c: jit(0xf08a3a, 0.2) })), 'pirate_starfish'));
  const logGeo = new T.CylinderGeometry(0.2, 0.25, 1, 6).rotateZ(Math.PI / 2);
  group.add(instanced(logGeo, plain, scatter(DETAIL_BUDGET.logs, (x, z, h) => h > 0.4 && h < sandLine(x, z) + 0.3 && isFree(occ, x, z, 1.5), (x, z, h) => ({ x, y: h + 0.18, z, sx: R(1.5, 3.4), sy: 1, sz: 1, ry: rnd() * 6, c: jit(0x8b7a60, 0.25) })), 'pirate_logs'));
  group.add(instanced(new T.IcosahedronGeometry(1, 0), plain, scatter(DETAIL_BUDGET.crabs, onSand, (x, z, h) => ({ x, y: h + 0.1, z, sx: 0.3, sy: 0.18, sz: 0.24, ry: rnd() * 6, c: jit(0xd9473a, 0.2) })), 'pirate_crabs'));
  // Algas jogadas na beira d'água
  group.add(instanced(new T.BoxGeometry(1, 1, 1), plain, scatter(DETAIL_BUDGET.kelp, (x, z, h) => h > -0.05 && h < 0.6 && !(z > 21 && x > -15 && x < 13), (x, z, h) => ({ x, y: Math.max(h, 0) + 0.03, z, sx: R(0.4, 1.2), sy: 0.04, sz: R(0.1, 0.3), ry: rnd() * 6, c: jit(0x3c4a2a, 0.3) })), 'pirate_kelp'));

  // Pedrinhas soltas ao longo das trilhas
  const pebbles = scatter(
    DETAIL_BUDGET.pebbles,
    (x, z, h) => h > 0.2 && pathDistance(x, z) < 1.6 && pathDistance(x, z) > 0.7,
    (x, z, h) => ({ x, y: h + 0.04, z, sx: R(0.15, 0.35), sy: R(0.06, 0.12), sz: R(0.15, 0.3), ry: rnd() * 6, c: jit(0x8d8e86, 0.25) }),
    120000,
  );
  group.add(instanced(new T.DodecahedronGeometry(1, 0), plain, pebbles, 'pirate_pebbles'));

  // Peças do posto: barcos a remo na praia, canhões no forte, lanternas, poço, varal de redes, placa
  const b = new PropBuilder();
  rowboat(b, 14, 16.5, 0.6);
  rowboat(b, -22, 18, -0.9);
  {
    // Canhões no pátio do forte (posições locais do forte, giradas com ele)
    const c = Math.cos(FORT.ry);
    const s = Math.sin(FORT.ry);
    for (const [lx, lz, ry] of [[-3.4, 3.6, 0], [3.4, 3.6, 0], [3.6, 1.2, Math.PI / 2], [-3.6, 1.2, -Math.PI / 2]]) {
      cannon(b, FORT.x + lx * c + lz * s, fortY, FORT.z - lx * s + lz * c, ry + FORT.ry);
    }
  }
  // Lanternas na beira da passarela (fora do pé da rampa)
  for (const x of [-12, -6, 2.6, 6]) lantern(b, x, 0.9, 24.9);
  for (const x of [-2.8, 2.8]) {
    const lx = x + (x < 0 ? -1.2 : 0.6);
    lantern(b, lx, groundY(lx, 14.5) - 0.05, 14.5);
  }
  {
    const wx = 5.5;
    const wz = 8;
    const wy = groundY(wx, wz) - 0.1;
    b.solidCyl(0.85, 0.95, 1.1, 8, wx, wy + 0.4, wz, 0x8d8e86).cyl(0.65, 0.65, 0.05, 8, wx, wy + 0.78, wz, 0x2a4a6a);
    for (const s of [-1, 1]) b.box(0.12, 1.6, 0.12, wx + s * 0.75, wy + 1.4, wz, 0x5b4128);
    b.box(1.7, 0.12, 0.12, wx, wy + 2.2, wz, 0x5b4128).roof(2, 1.4, 0.5, wx, wy + 2.25, wz, 0x7a4a2b).box(0.35, 0.4, 0.35, wx + 0.3, wy + 1.4, wz, 0x6b4a2c);
  }
  {
    const nx = -19;
    const nz = 16.5;
    const ny = Math.max(groundY(nx, nz), 0.1) - 0.05;
    b.collideBox(3.4, 2, 0.4, nx, ny + 1, nz);
    for (const s of [-1.6, 0, 1.6]) b.cyl(0.08, 0.1, 2, 5, nx + s, ny + 1, nz, 0x5b4128);
    b.box(3.4, 0.08, 0.08, nx, ny + 1.9, nz, 0x5b4128);
    for (let i = 0; i < 6; i++) b.box(0.5, 1.2 + rnd() * 0.3, 0.04, nx - 1.3 + i * 0.52, ny + 1.25, nz + (i % 2) * 0.05, jit(0x9a8a64, 0.15));
  }
  {
    const sx = -18;
    const sz = 8;
    const sy = groundY(sx, sz) - 0.1;
    b.solidCyl(0.08, 0.1, 2.2, 5, sx, sy + 1.1, sz, 0x5b4128)
      .box(1.1, 0.28, 0.06, sx + 0.35, sy + 1.9, sz, 0x8b6a43, 0.3)
      .box(1, 0.26, 0.06, sx - 0.3, sy + 1.5, sz, 0x7a5b39, -0.5);
  }
  const props = new T.Mesh(b.build(), propMaterial());
  props.name = 'pirate_detail_props';
  props.castShadow = true;
  props.receiveShadow = true;
  group.add(props);
  return { group, colliders: b.colliders };
}


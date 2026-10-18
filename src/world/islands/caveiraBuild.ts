import * as THREE from 'three';
import type { Collider } from './colliders';
import { buildCaveiraDetails, buildCaveiraVegetation, type Occupied } from './caveiraNature';
import { caveiraHeight as H, LAKE, SKULL } from './caveiraIsland';
import { buildSkull } from './caveiraSkull';
import { landmarkGroundY } from './groundMesh';
import type { IslandBuild } from './islandProps';
import { CAVEIRA } from './landmarks';
import { PropBuilder, propMaterial } from './propMesh';
import { scale, seeded } from './seeded';

const T = THREE;
const PI = Math.PI;

/** Totens com caveira e tocha ao longo da trilha que sobe até a caveira (do modelo). */
export const TOTEMS: [number, number][] = [[5, -8], [11, -8], [5.4, -2], [10.6, -2], [5, 4], [11, 4]];

/**
 * Costela gigante (do modelo): arcos ao longo de uma espinha, vértebras e o crânio na ponta. Dá para andar por dentro,
 * entre as costelas; as pontas dos arcos bloqueiam.
 */
function ribcage(s: number): PropBuilder {
  const b = new PropBuilder();
  for (let i = 0; i < 8; i++) {
    const r = (1.2 + 2.2 * Math.sin((i / 7) * PI * 0.9 + 0.2)) * s;
    const zz = (i - 3.5) * 1.1 * s;
    b.add(new T.TorusGeometry(r, 0.2 * s, 4, 10, PI), 0, 0, zz, 0xe3dcc6);
    b.add(new T.IcosahedronGeometry(0.3 * s, 0), 0, 0.1 * s, zz, 0xd6cfb8);
    for (const sx of [-1, 1]) b.collideCyl(0.25 * s, -0.5, Math.min(r, 1.6), sx * r, zz);
  }
  b.seg(0, 0.2, -4.2 * s, 0, 0.2, 4.2 * s, 0.14 * s, 0.14 * s, 5, 0xd6cfb8);
  b.add(new T.IcosahedronGeometry(0.5 * s, 0), 0, 0.2 * s, -4.6 * s, 0xe3dcc6, 0, 0, 0, 1, 0.8, 1.3);
  b.collideCyl(0.6 * s, -0.5, 0.75 * s, 0, -4.6 * s);
  return b;
}

/**
 * Naufrágio meio enterrado na areia: quilha, cavernas (costelas do casco), costado inteiro de um lado e arrombado do
 * outro (é por ali que se entra), restos do convés, mastro quebrado e carga espalhada lá dentro.
 */
function wreck(rnd: () => number): PropBuilder {
  const b = new PropBuilder();
  const L = 11;
  const wood = 0x5b4128;
  const plank = 0x6e5234;
  b.solidBox(0.4, 0.5, L, 0, 0.1, 0, 0x3e2d1c);
  // Cavernas: pares de esteios em "V" ao longo do casco
  for (let i = 0; i < 9; i++) {
    const z = -L / 2 + 0.8 + i * ((L - 1.6) / 8);
    const w = 1.9 * Math.sin(((i + 0.6) / 9.2) * PI);
    for (const s of [-1, 1]) b.box(0.2, 2.6, 0.22, s * (w * 0.75), 1.2, z, wood, 0, 0, -s * 0.28);
  }
  // Costado: tábuas inteiras a bombordo (−x) e só algumas a boreste (+x), deixando o rombo de entrada
  for (let k = 0; k < 5; k++) {
    const y = 0.35 + k * 0.48;
    for (const s of [-1, 1]) {
      const segs = s < 0 ? [[-L / 2 + 0.6, L / 2 - 0.6]] : [[-L / 2 + 0.6, -1.4], [2.6, L / 2 - 0.6]];
      for (const [z0, z1] of segs) {
        const x = s * (1.35 + k * 0.14);
        b.solidBox(0.12, 0.44, z1 - z0, x, y, (z0 + z1) / 2, k % 2 ? plank : scale(plank, 0.9));
      }
    }
  }
  // Popa (fechada) e proa em cunha
  b.solidBox(3.4, 2.4, 0.15, 0, 1.2, -L / 2 + 0.55, scale(plank, 0.85));
  for (const s of [-1, 1]) b.solidBox(0.15, 2.4, 1.6, s * 0.75, 1.2, L / 2 - 0.1, plank, s * 0.55);
  // Restos do convés (tábuas soltas no alto, só por cima de metade do casco)
  for (let i = 0; i < 6; i++) b.box(3.2, 0.08, 0.3, 0, 2.55, -L / 2 + 1.2 + i * 0.75, plank, rnd() * 0.08);
  // Mastro quebrado e caído
  b.seg(0, 0.2, -0.5, 0.4, 3.6, -0.2, 0.22, 0.18, 6, 0x4a3520);
  b.seg(1.2, 0.3, 3, 4.6, 0.6, 5.2, 0.18, 0.14, 6, 0x4a3520);
  b.collideCyl(0.3, -0.5, 3.4, 0.2, -0.35);
  // Carga lá dentro
  b.solidBox(0.8, 0.8, 0.8, -0.4, 0.4, -2.6, 0x9a7648, 0.3).solidBox(0.6, 0.6, 0.6, 0.3, 0.3, -3.4, 0x8a6a40, -0.2);
  b.solidCyl(0.35, 0.35, 0.9, 8, 0.5, 0.45, 1.2, 0x6b4a2c);
  b.box(0.85, 0.06, 0.06, -0.6, 0.02, 0.4, 0x8b6a43, 0.7);
  return b;
}

/** Baú do tesouro aberto, com pilha de moedas. */
function treasure(): PropBuilder {
  const b = new PropBuilder();
  b.solidBox(1.2, 0.7, 0.8, 0, 0.35, 0, 0x6b4a2c).box(1.24, 0.1, 0.84, 0, 0.62, 0, 0x3a2818);
  b.box(1.2, 0.5, 0.08, 0, 0.95, -0.45, 0x6b4a2c, 0, -0.5);
  b.box(1.1, 0.12, 0.7, 0, 0.66, 0, 0xd9a441);
  for (let i = 0; i < 9; i++) b.cyl(0.12, 0.12, 0.03, 8, -0.9 + (i % 3) * 0.25 + (i > 5 ? 2 : 0), 0.02 + (i % 2) * 0.03, 0.6 - (i % 4) * 0.1, 0xe2b440);
  b.add(new T.ConeGeometry(0.45, 0.35, 7), 0.9, 0.17, 0.5, 0xe2b440);
  return b;
}

/** Urubu do modelo: corpo e asas abertas (anima voando em círculos sobre a caveira). */
function vultureGeometry(): THREE.BufferGeometry {
  return new PropBuilder()
    .add(new T.IcosahedronGeometry(0.5, 0), 0, 0, 0, 0x2a2a2e, 0, 0, 0, 0.6, 0.5, 1.2)
    .box(2.4, 0.06, 0.7, -1.3, 0.1, 0, 0x2a2a2e, 0, 0, 0.25)
    .box(2.4, 0.06, 0.7, 1.3, 0.1, 0, 0x2a2a2e, 0, 0, -0.25)
    .box(0.3, 0.05, 0.6, 0, 0, -0.9, 0x2a2a2e)
    .build();
}

/**
 * Ilha da Caveira montada em coordenadas locais: a caveira, totens, ossadas, naufrágio, baú, rochedos no mar, lago,
 * vegetação, enfeites e urubus. Tudo com colisão (menos a água do lago e os enfeites pequenos).
 */
export function buildCaveiraIsland(): IslandBuild {
  const { rnd, R } = seeded(41);
  const groundY = landmarkGroundY(CAVEIRA);
  const out = new PropBuilder();
  const occ: Occupied = [];
  const root = new T.Group();
  root.name = 'island_caveira';

  const skull = buildSkull(groundY);
  root.add(skull.mesh, skull.plants, skull.glow);

  // ---- totens com caveira e tocha ----
  const flames = new T.InstancedMesh(new T.ConeGeometry(0.28, 0.8, 5), new T.MeshBasicMaterial({ color: 0xff8a2a }), TOTEMS.length);
  flames.name = 'caveira_torches';
  const flameY: number[] = [];
  for (const [x, z] of TOTEMS) {
    const y = groundY(x, z) - 0.1;
    const b = new PropBuilder()
      .solidCyl(0.15, 0.2, 3.4, 5, 0, 1.6, 0, 0x4e3826)
      .box(1.4, 0.12, 0.12, 0, 2.8, 0, 0x4e3826)
      .add(new T.IcosahedronGeometry(0.4, 0), 0, 2.3, 0.3, 0xe9e3cf, 0, 0, 0, 1, 1.1, 1)
      .box(0.12, 0.12, 0.12, -0.15, 2.35, 0.62, 0x111111)
      .box(0.12, 0.12, 0.12, 0.15, 2.35, 0.62, 0x111111)
      .seg(0, 3.1, 0, 0, 3.55, 0, 0.18, 0.3, 6, 0x3a2a1a);
    // Caveiras viradas para a trilha
    out.group(b, x, y, z, x < 8 ? PI / 2 : -PI / 2);
    occ.push([x, z, 1]);
    flameY.push(y + 3.9);
  }
  root.add(flames);

  // ---- ossadas gigantes ----
  for (const [x, z, ry, s] of [[14, 6, 0.5, 1.3], [-18, 22, -0.4, 0.9], [34, 41.4, 0.2, 0.7]]) {
    out.group(ribcage(s), x, Math.max(groundY(x, z), 0.5) - 0.05, z, ry);
    occ.push([x, z, 5 * s]);
  }

  // ---- naufrágio na cauda de areia, alinhado com ela ----
  {
    const x = -25;
    const z = 21;
    let lo = Infinity;
    for (const [a, c] of [[0, 0], [2, -2], [-2, 2], [3.5, -3.5], [-3.5, 3.5]]) lo = Math.min(lo, groundY(x + a, z + c));
    out.group(wreck(rnd), x, lo - 0.25, z, -PI / 4 + 0.15);
    occ.push([x, z, 6.5]);
  }

  // ---- baú do tesouro ao lado da trilha, diante da caveira ----
  out.group(treasure(), 11.6, groundY(11.6, -13.4) - 0.05, -13.4, -0.4);
  occ.push([11.6, -13.4, 1.5]);

  // ---- rochedos no mar ----
  for (const [x, z, h] of [[-30, -28, 9], [-12, -40, 7], [44, -12, 8], [52, 6, 6], [-48, 10, 7]]) {
    const b = new PropBuilder().seg(0, 0, 0, 0.3, h + 2, 0, 2.4, 1, 5, 0x6d6a66).seg(0.3, h + 2, 0, 0.1, h + 4.2, 0, 1, 0.01, 5, 0x7a7771);
    b.collideCyl(2.3, -6, h + 1, 0, 0);
    out.group(b, x, Math.min(-2, H(x, z) + 0.5), z, rnd() * 6);
  }

  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'caveira_props';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);

  // ---- lago-pântano (água própria, acima do mar) ----
  const lake = new T.Mesh(new T.CircleGeometry(LAKE.r, 24), new T.MeshStandardMaterial({ color: 0x3a8f7a, transparent: true, opacity: 0.85, roughness: 0.25, metalness: 0 }));
  lake.rotation.x = -PI / 2;
  lake.position.set(LAKE.x, LAKE.y, LAKE.z);
  lake.name = 'caveira_lake';
  lake.receiveShadow = true;
  root.add(lake);

  // ---- urubus ----
  const birds = Array.from({ length: 7 }, (_, i) => ({ o: (i / 7) * 6.28, r: R(16, 24), h: R(30, 38), sp: R(0.5, 0.9) }));
  const vultures = new T.InstancedMesh(vultureGeometry(), propMaterial(), birds.length);
  vultures.name = 'caveira_vultures';
  vultures.userData.perfKind = 'fauna';
  vultures.castShadow = true;
  vultures.frustumCulled = false;
  root.add(vultures);

  const vegetation = buildCaveiraVegetation(occ, groundY);
  const details = buildCaveiraDetails(groundY);
  root.add(vegetation, details);

  const colliders: Collider[] = [...skull.colliders, ...out.colliders];
  const o = new T.Object3D();

  return {
    landmark: CAVEIRA,
    root,
    vegetation,
    details,
    colliders,
    animate(t) {
      skull.animate(t);
      TOTEMS.forEach(([x, z], i) => {
        o.position.set(x, flameY[i], z);
        o.rotation.set(0, 0, 0);
        o.scale.set(1, 1 + 0.3 * Math.sin(t * 15 + i * 2), 1);
        o.updateMatrix();
        flames.setMatrixAt(i, o.matrix);
      });
      flames.instanceMatrix.needsUpdate = true;
      birds.forEach((b, i) => {
        const a = t * 0.3 * b.sp + b.o;
        o.position.set(SKULL.x + Math.cos(a) * b.r, b.h + Math.sin(t * 2 + b.o) * 1.2, SKULL.z + Math.sin(a) * b.r);
        o.rotation.set(0, -a, 0.25);
        o.scale.set(1, 1, 1);
        o.updateMatrix();
        vultures.setMatrixAt(i, o.matrix);
      });
      vultures.instanceMatrix.needsUpdate = true;
    },
  };
}


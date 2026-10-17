import * as THREE from 'three';
import { cylCollider, type Collider } from './colliders';
import { landmarkGroundY } from './groundMesh';
import { hyp } from './islandMath';
import type { IslandBuild } from './islandProps';
import { VOLCANO } from './landmarks';
import { instanced, palmGeometry, type Inst, spaceOut } from './pirateVegetation';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';
import { buildHouse, DOOR_H, DOOR_W, stairs, wall, type Opening } from './structures';
import { TiltBuilder } from './tilted';
import { CRATER, lavaDistance, volcanoHeight as H } from './volcanoIsland';

const T = THREE;
const PI = Math.PI;

/** Quantidades do modelo (densidade cheia; o nível de detalhe mostra uma fração). */
export const VOLCANO_VEG = { bushes: 180, palms: 30, rocks: 220 };
export const VOLCANO_DETAILS = { logs: 18, shells: 90, pebbles: 40, corals: 170 };

/** Farol: centro, apótema da torre octogonal, altura das paredes e da galeria no alto. */
export const LIGHTHOUSE = { x: -37, z: -7, a: 2.4, wallH: 7.6, steps: 25, rise: 0.3 };
/** Ponte de corda sobre o canal (de x0 a x1, em z), com a curva do modelo. */
export const BRIDGE = { x0: -8, x1: 9, z: 2.3, width: 2.2 };
export const bridgeY = (u: number) => 3.4 - 1.3 * (1 - (2 * u - 1) ** 2);

type Occupied = [number, number, number][];
type Ground = (x: number, z: number) => number;

/** Chão local de uma peça em (x, z) girada `ry`. */
const localGround = (g: Ground, x: number, z: number, ry: number): Ground => {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return (lx, lz) => g(x + lx * c + lz * s, z - lx * s + lz * c);
};

/**
 * Farol listrado do modelo, oco: base de pedra com degraus, torre octogonal em faixas vermelhas e brancas com porta
 * e janelas, escada em caracol por dentro em volta de um mastro central até a galeria no alto (com guarda-corpo) e a
 * casa da lanterna com a luz âmbar e o telhado vermelho. Sobe-se andando pelos degraus.
 */
function lighthouse(g: Ground): { b: PropBuilder; top: number; glow: THREE.Mesh } {
  const { a, wallH, steps, rise } = LIGHTHOUSE;
  const b = new PropBuilder();
  const sides = 8;
  const side = 2 * a * Math.tan(PI / sides);
  const R = a / Math.cos(PI / sides);
  // Terreno sob a base
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < 16; i++) {
    const v = g(Math.sin((i / 16) * 6.283) * (R + 0.6), Math.cos((i / 16) * 6.283) * (R + 0.6));
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  hi = Math.max(hi, g(0, 0));
  const floor = hi + 0.3;
  const prism = (r: number, h: number) => new T.CylinderGeometry(r, r, h, sides).rotateY(PI / sides);
  // Base de pedra até o chão e piso
  b.add(prism(R + 0.5, floor - lo + 0.5), 0, (floor + lo - 0.5) / 2, 0, 0x8b8576);
  b.collideCyl(R + 0.5, lo - 0.5, floor, 0, 0);
  // Dentro da torre: os olhos se adaptam ao escuro
  b.interior(2 * a - 0.5, 2 * a - 0.5, floor, floor + wallH, 0, 0);
  b.add(prism(R - 0.2, 0.05), 0, floor + 0.02, 0, 0x7a6a56);
  // Paredes em faixas vermelhas e brancas; porta (+z) e janelas que giram com a altura
  const band = 1.2;
  const nb = Math.ceil(wallH / band);
  for (let k = 0; k < nb; k++) {
    const y0 = k * band;
    const h = Math.min(band, wallH - y0);
    const col = k % 2 ? 0xc2362b : 0xf2efe6;
    for (let sIdx = 0; sIdx < sides; sIdx++) {
      const phi = (sIdx / sides) * PI * 2;
      const ops: Opening[] = [];
      if (sIdx === 0 && y0 < DOOR_H) ops.push({ x: 0, w: DOOR_W, y0: 0, y1: Math.min(h, DOOR_H - y0) });
      if (sIdx !== 0 && (k === 2 || k === 4) && sIdx === (k === 2 ? 3 : 6)) ops.push({ x: 0, w: 0.55, y0: 0.3, y1: 0.95, window: true });
      b.group(wall(side + 0.02, h, 0.25, col, 0x3a3a3a, ops), Math.sin(phi) * (a - 0.125), floor + y0, Math.cos(phi) * (a - 0.125), phi);
    }
  }
  // Mastro central e escada em caracol (cada degrau um pouco mais alto, uma volta a cada 14 degraus: 4,2 m de folga)
  b.solidCyl(0.32, 0.32, wallH, 8, 0, floor + wallH / 2, 0, 0xd8d2c4);
  const inner = 0.35;
  const outer = a - 0.3;
  for (let i = 1; i <= steps; i++) {
    const ang = (i / 14) * PI * 2 + PI; // começa do lado oposto à porta
    const len = outer - inner;
    const cx = Math.sin(ang) * (inner + len / 2);
    const cz = Math.cos(ang) * (inner + len / 2);
    const top = floor + i * rise;
    b.solidBox(len, 0.1, 0.62, cx, top - 0.05, cz, i % 2 ? 0x7a5a36 : 0x6a4c2c, ang + PI / 2);
  }
  // Galeria no alto: balcão em volta, por fora das paredes (a escada chega ao topo da parede e passa-se por cima dela),
  // com guarda-corpo
  const top = floor + wallH;
  for (let sIdx = 0; sIdx < sides; sIdx++) {
    const phi = (sIdx / sides) * PI * 2;
    const w = 2 * (a + 0.9) * Math.tan(PI / sides);
    b.solidBox(w, 0.22, 0.9, Math.sin(phi) * (a + 0.45), top + 0.11, Math.cos(phi) * (a + 0.45), 0x6b6a66, phi);
    b.box(w, 0.08, 0.08, Math.sin(phi) * (a + 0.85), top + 1.05, Math.cos(phi) * (a + 0.85), 0x3a3a3a, phi);
    b.collideBox(w, 1.1, 0.12, Math.sin(phi) * (a + 0.85), top + 0.6, Math.cos(phi) * (a + 0.85), phi);
    b.cyl(0.04, 0.04, 1.05, 4, Math.sin(phi + PI / sides) * (R + 0.95), top + 0.55, Math.cos(phi + PI / sides) * (R + 0.95), 0x3a3a3a);
  }
  // Tampo de ferro sobre a borda das paredes (por onde se passa da escada ao balcão)
  for (let sIdx = 0; sIdx < sides; sIdx++) {
    const phi = (sIdx / sides) * PI * 2;
    b.box(side + 0.05, 0.06, 0.3, Math.sin(phi) * (a - 0.125), top + 0.03, Math.cos(phi) * (a - 0.125), 0x3a3a3a, phi);
  }
  // Casa da lanterna no centro (estreita, para a escada passar em volta): base, vidros (brilho), telhado vermelho
  b.solidCyl(0.72, 0.72, 0.3, 8, 0, top + 0.15, 0, 0x6b6a66);
  b.collideCyl(0.7, top, top + 2.6, 0, 0);
  for (let k = 0; k < 8; k++) {
    const ph = (k / 8) * PI * 2;
    b.cyl(0.035, 0.035, 1.2, 4, Math.sin(ph) * 0.68, top + 0.9, Math.cos(ph) * 0.68, 0x2a2a2a);
  }
  b.add(new T.ConeGeometry(1.0, 1.0, 8), 0, top + 2.0, 0, 0xc2362b, 0, PI / 8);
  b.add(new T.SphereGeometry(0.12, 6, 4), 0, top + 2.6, 0, 0xd9a441);
  // Escadinha da base até a porta
  stairs(b, 0, R + 0.5, 1.6, floor, g, 0x8b8576);
  // Vidros iluminados (malha à parte, sem luz real)
  const glow = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 1.15, 8), new T.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 }));
  glow.position.set(0, top + 0.9, 0);
  return { b, top, glow };
}

/** Ponte de corda do modelo: tábuas que seguem a curva, cordas de mão, estacas e pórticos nas cabeceiras. */
function bridge(): TiltBuilder {
  const { x0, x1, z, width } = BRIDGE;
  const t = new TiltBuilder();
  const n = 34;
  for (let i = 0; i < n; i++) {
    const u0 = i / n;
    const u1 = (i + 1) / n;
    const xa = x0 + (x1 - x0) * u0;
    const xb = x0 + (x1 - x0) * u1;
    const ya = bridgeY(u0);
    const yb = bridgeY(u1);
    const ang = Math.atan2(yb - ya, xb - xa);
    const L = hyp(xb - xa, yb - ya) + 0.02;
    const mx = (xa + xb) / 2;
    const my = (ya + yb) / 2;
    t.box(L, 0.12, width, mx, my, z, i % 2 ? 0x8b6a43 : 0x7a5b39, 0, 0, ang);
    for (const s of [-1, 1]) {
      t.box(L, 0.07, 0.07, mx, my + 1.1, z + (s * width) / 2, 0x9a8a64, 0, 0, ang);
      t.deco(L, 0.06, 0.06, mx, my + 0.15, z + (s * width) / 2, 0x9a8a64, 0, 0, ang);
      if (i % 3 === 0) t.b.cyl(0.05, 0.05, 1.1, 4, xa, ya + 0.55, z + (s * width) / 2, 0x5b4128);
    }
  }
  for (const x of [x0 - 0.3, x1 + 0.3]) {
    for (const s of [-1, 1]) {
      t.post(x, -1, z + s * 1.5, x, 5.6, z + s * 1.5, 0.26, 0.22, 5, 0x5b4128);
      t.deco(0.3, 0.3, 1.8, x, 5.3, z + s * 1.5, 0x6d4d2e);
    }
    t.deco(0.35, 0.35, 3.6, x, 5.5, z, 0x6d4d2e);
  }
  return t;
}

/**
 * Ilha do Vulcão montada em coordenadas locais: vila (casas ocas, duas em palafitas), passarela, farol oco com escada
 * em caracol, ponte de corda sobre o canal com escadas nas cabeceiras, carga na praia, tartarugas, espinhas de rocha
 * no mar, lago de lava na cratera, fumaça e bombas vulcânicas, vapor no fim dos rios de lava, vegetação e enfeites.
 */
export function buildVolcanoIsland(): IslandBuild {
  const { rnd, R, jit } = seeded(5);
  const groundY = landmarkGroundY(VOLCANO);
  const out = new PropBuilder();
  const occ: Occupied = [];
  const root = new T.Group();
  root.name = 'island_volcano';
  const colliders: Collider[] = [];

  // ---- farol ----
  // Porta virada para a vila (leste)
  const lhRy = PI / 2;
  const lh = lighthouse(localGround(groundY, LIGHTHOUSE.x, LIGHTHOUSE.z, lhRy));
  out.group(lh.b, LIGHTHOUSE.x, 0, LIGHTHOUSE.z, lhRy);
  lh.glow.position.x += LIGHTHOUSE.x;
  lh.glow.position.z += LIGHTHOUSE.z;
  root.add(lh.glow);
  occ.push([LIGHTHOUSE.x, LIGHTHOUSE.z, 5]);

  // ---- vila ----
  const house = (x: number, z: number, w: number, d: number, h: number, rc: number, wc: number, ry: number, lift = 0) => {
    const b = buildHouse({ w, d, h: h + 0.4, wall: wc, roof: rc, ground: localGround(groundY, x, z, ry), lift: lift || undefined, rnd });
    out.group(b, x, 0, z, ry);
    occ.push([x, z, Math.max(w, d) / 2 + 1.6]);
  };
  house(-25, -5, 4.2, 3.6, 2.4, 0xc4a35a, 0x7a5a36, 0.3);
  house(-21, -6, 4.2, 3.6, 2.4, 0xb89a52, 0x6b4a2c, -0.2);
  house(-17, -5, 4.4, 3.6, 2.5, 0xc4a35a, 0x7a5a36, 0.5);
  house(-13, -3, 4, 3.4, 2.3, 0xb89a52, 0x6b4a2c, -0.4, 1.1);
  // (porta virada para a vila, a oeste: a frente dá para a cabeceira da ponte)
  house(-10.5, 0.2, 3.6, 3.2, 2.2, 0xc4a35a, 0x7a5a36, -1.37, 1.1);

  // ---- passarela de tábuas da vila até o canal (acompanha o chão) ----
  for (let i = 0; i < 14; i++) {
    const x = -24 + i;
    const z = -2.6 + i * 0.12;
    out.solidBox(1, 0.12, 1.6, x, groundY(x, z) + 0.05, z, i % 2 ? 0x8b6a43 : 0x7a5b39);
  }

  // ---- ponte de corda, com escadas descendo das cabeceiras ----
  colliders.push(...bridge().place(out, new T.Matrix4()));
  for (const [x, ry] of [[BRIDGE.x0 - 0.6, -PI / 2], [BRIDGE.x1 + 0.6, PI / 2]] as const) {
    const b = new PropBuilder();
    const top = bridgeY(x < 0 ? 0 : 1) + 0.06;
    b.solidBox(2.4, 0.2, 1.2, 0, top - 0.1, -0.3, 0x7a5b39); // patamar sob o pórtico
    stairs(b, 0, 0.3, 2.2, top, localGround(groundY, x, BRIDGE.z, ry), 0x7a5b39);
    out.group(b, x, 0, BRIDGE.z, ry);
  }
  occ.push([BRIDGE.x0, BRIDGE.z, 4], [BRIDGE.x1, BRIDGE.z, 4]);

  // ---- carga na praia ----
  for (const [x, z] of [[-40, 9], [-30, 17], [-25, 20], [-46, 14]]) {
    const y = groundY(x, z) - 0.05;
    out.solidBox(0.9, 0.9, 0.9, x, y + 0.45, z, jit(0x7a5a38, 0.3), rnd() * 3);
    out.solidBox(0.72, 0.72, 0.72, x + 1, y + 0.36, z + 0.4, jit(0x7a5a38, 0.3), rnd() * 3);
    out.solidBox(0.63, 0.63, 0.63, x + 0.4, y + 0.9 + 0.31, z, jit(0x7a5a38, 0.3), rnd() * 3);
    out.solidCyl(0.4, 0.4, 1, 8, x - 1.3, y + 0.5, z + 0.5, jit(0x5b4128, 0.2));
    if (rnd() > 0.4) out.solidCyl(0.4, 0.4, 1, 8, x + 2, y + 0.5, z - 0.6, jit(0x5b4128, 0.2));
    occ.push([x, z, 3]);
  }

  // ---- tartarugas na areia ----
  for (const [x, z, r] of [[22, 15, 0.5], [30, 16, 2.4], [-14, 19, 1], [-34, 22, -0.7]]) {
    const b = new PropBuilder()
      .add(new T.IcosahedronGeometry(1, 0), 0, 0.5, 0, 0x4a7a38, 0, 0, 0, 1.15, 0.55, 0.95)
      .box(0.55, 0.35, 0.5, 1.3, 0.4, 0, 0x7b8f4a)
      .box(0.9, 0.12, 0.4, 0.5, 0.2, 0.9, 0x6b8040, 0.5)
      .box(0.9, 0.12, 0.4, 0.5, 0.2, -0.9, 0x6b8040, -0.5)
      .box(0.7, 0.12, 0.35, -0.6, 0.2, 0.8, 0x6b8040, -0.4)
      .box(0.7, 0.12, 0.35, -0.6, 0.2, -0.8, 0x6b8040, 0.4)
      .collideCyl(1.1, 0, 1.0, 0, 0);
    out.group(b, x, Math.max(groundY(x, z), 1.2) - 0.05, z, r);
    occ.push([x, z, 2]);
  }

  // ---- espinhas de rocha no mar ----
  for (const [x, z, h] of [[-1, -26, 9], [3, -28, 7], [56, -6, 8], [55, -14, 10], [52, 18, 6], [58, 8, 5], [53, -22, 5]]) {
    const b = new PropBuilder().seg(0, 0, 0, 0, h + 2, 0, 2.6, 1, 5, 0x6d6a66).seg(0, h + 2, 0, 0, h + 4.4, 0, 1, 0.01, 5, 0x7a7771).collideCyl(2.4, -6, h + 1.5, 0, 0);
    out.group(b, x, Math.min(-2, H(x, z) + 0.5), z, rnd() * 3);
  }

  // ---- cratera: lago de lava (zona de perigo: quem pisa nele é jogado para fora, ver `hazards`) ----
  const lavaMat = new T.MeshBasicMaterial({ color: 0xffa030 });
  const lava = new T.Mesh(new T.CircleGeometry(CRATER.lavaR, 10), lavaMat);
  lava.rotation.x = -PI / 2;
  lava.position.set(CRATER.x, CRATER.lavaY, CRATER.z);
  lava.name = 'volcano_lava';
  root.add(lava);

  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'volcano_props';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  colliders.push(...out.colliders);

  // ---- fumaça e bombas vulcânicas (instanciadas, animadas) e vapor no fim dos rios de lava ----
  const smoke = Array.from({ length: 14 }, (_, i) => ({ o: i / 14, dx: R(-1.5, 1.5), dz: R(-1.5, 1.5), sc: R(1.6, 2.6) }));
  const bombs = Array.from({ length: 7 }, (_, i) => ({ o: i / 7 + 0.05, dx: R(-2, 2), dz: R(-2, 2), sc: R(0.6, 1.2) }));
  const smokeMesh = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: 0xeeeeee, transparent: true, opacity: 0.55, roughness: 1, depthWrite: false }), smoke.length);
  smokeMesh.name = 'volcano_smoke';
  smokeMesh.frustumCulled = false;
  const bombMesh = new T.InstancedMesh(new T.DodecahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: 0x8d8680, flatShading: true }), bombs.length);
  bombMesh.name = 'volcano_bombs';
  bombMesh.frustumCulled = false;
  bombMesh.castShadow = true;
  root.add(smokeMesh, bombMesh);
  const steam: Inst[] = [];
  for (const [x, z, y] of [[26, 13.5, 3.2], [37, 13, 3], [8, -9, 3], [24, 12, 3.2]]) {
    for (let i = 0; i < 5; i++) {
      const s = R(1, 2.1);
      steam.push({ p: [x + R(-1.8, 1.8), y + R(0, 1.8), z + R(-1.8, 1.8)], s: [s, s, s], ry: rnd() * 6, c: 0xf4f4f4 });
    }
  }
  root.add(instanced(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, roughness: 1, depthWrite: false }), steam, false, 'volcano_steam'));

  const vegetation = buildVolcanoVegetation(occ, groundY, rnd, R, jit);
  const details = buildVolcanoDetails(occ, groundY, rnd, R, jit);
  root.add(vegetation, details);

  const o = new T.Object3D();
  const baseLava = new T.Color(0xffa030);
  return {
    landmark: VOLCANO,
    root,
    vegetation,
    details,
    colliders,
    interiors: out.interiors,
    hazards: [{ x: CRATER.x, z: CRATER.z, r: CRATER.lavaR, y: CRATER.lavaY, label: 'Lava!' }],
    animate(t) {
      smoke.forEach((q, i) => {
        const u = (t * 0.05 + q.o) % 1;
        o.position.set(CRATER.x + u * 8 + q.dx, 17 + u * 18, CRATER.z - u * 4 + q.dz);
        // Cresce subindo e some no fim (sem opacidade por instância: encolhe)
        o.scale.setScalar(q.sc * (1 + u * 2.2) * Math.min(1, (1 - u) * 3));
        o.rotation.set(0, u * 2, 0);
        o.updateMatrix();
        smokeMesh.setMatrixAt(i, o.matrix);
      });
      smokeMesh.instanceMatrix.needsUpdate = true;
      bombs.forEach((q, i) => {
        const u = (t * 0.05 + q.o) % 1;
        o.position.set(CRATER.x + u * 8 + q.dx, 17 + u * 18, CRATER.z - u * 4 + q.dz);
        o.scale.setScalar(q.sc);
        o.rotation.set(u * 6, u * 4, 0);
        o.updateMatrix();
        bombMesh.setMatrixAt(i, o.matrix);
      });
      bombMesh.instanceMatrix.needsUpdate = true;
      lavaMat.color.copy(baseLava).multiplyScalar(0.9 + 0.12 * Math.sin(t * 6) * Math.sin(t * 2.3));
    },
  };
}

type Rng = () => number;
type Range = (a: number, b: number) => number;
type Jit = (hex: number, v?: number) => number;
const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
const isFree = (occ: Occupied, x: number, z: number, r: number) => {
  if (lavaDistance(x, z) < 3 || hyp(x - CRATER.x, z - CRATER.z) < 6) return false;
  for (const [ox, oz, or] of occ) if (hyp(x - ox, z - oz) < or + r) return false;
  return true;
};

function buildVolcanoVegetation(occ: Occupied, groundY: Ground, rnd: Rng, R: Range, jit: Jit): THREE.Group {
  const group = new T.Group();
  group.name = 'volcano_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });

  const GR = [0x2c7a2a, 0x3a8c30, 0x276b25, 0x4a9a35];
  const bushes: Inst[] = [];
  const bushesAt: [number, number][] = [];
  for (let t = 0; bushes.length < VOLCANO_VEG.bushes * 2 && t < 90000; t++) {
    const x = R(-64, 58);
    const z = R(-34, 30);
    const h = H(x, z);
    if (h < 1.7 || h > 11 || slope(x, z) > 1 || !isFree(occ, x, z, 1.2) || rnd() > 0.75) continue;
    if (!spaceOut(bushesAt, x, z, 3.5)) continue;
    const s = R(1.3, 2.5);
    const gy = groundY(x, z);
    bushes.push({ p: [x, gy + s * 0.4, z], s: [s, s * 0.85, s], ry: rnd() * 6, c: jit(GR[(rnd() * 4) | 0], 0.12) });
    bushes.push({ p: [x + R(-1, 1), gy + s * 0.95, z + R(-1, 1)], s: [s * 0.65, s * 0.6, s * 0.65], ry: rnd() * 6, c: jit(GR[(rnd() * 4) | 0], 0.12) });
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'volcano_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  const palms: Inst[] = [];
  const palmCol: Collider[] = [];
  const palmsAt: [number, number][] = [];
  for (let t = 0; palms.length < VOLCANO_VEG.palms && t < 80000; t++) {
    const x = R(-64, 58);
    const z = R(-34, 30);
    const h = H(x, z);
    if (h < 0.6 || h > 9 || !isFree(occ, x, z, 0.8) || slope(x, z) > 0.8 || rnd() > (h > 1.6 ? 0.8 : 0.03)) continue;
    if (!spaceOut(palmsAt, x, z, 6)) continue;
    const s = R(0.8, 1.4);
    const gy = groundY(x, z);
    palms.push({ p: [x, gy - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
    palmCol.push(cylCollider(x, z, 0.28 * s, gy - 0.5, gy + 4.6 * s));
  }
  const palmMesh = instanced(palmGeometry(), propMaterial(), palms, true, 'volcano_palms');
  palmMesh.userData.colliders = palmCol;
  group.add(palmMesh);

  const rocks: Inst[] = [];
  const rockCol: Collider[] = [];
  for (let t = 0; rocks.length < 90 && t < 20000; t++) {
    const x = R(-40, 56);
    const z = R(-34, 26);
    const h = H(x, z);
    if (h > 1.5 && h < 12 && slope(x, z) > 0.7 && isFree(occ, x, z, 0)) {
      const s = R(1.2, 3);
      const gy = groundY(x, z);
      rocks.push({ p: [x, gy, z], s: [s, s * 0.8, s], ry: rnd() * 6, c: jit(0x5d5650, 0.25) });
      rockCol.push(cylCollider(x, z, 0.75 * s, gy - s, gy + 0.65 * s));
    }
  }
  for (let t = 0; rocks.length < VOLCANO_VEG.rocks && t < 30000; t++) {
    const x = R(-62, 60);
    const z = R(-34, 36);
    const h = H(x, z);
    if (h > -1.2 && h < 0.5 && !(Math.abs(x) < 7 && z > -4 && z < 9)) {
      const s = R(0.6, 1.7);
      rocks.push({ p: [x, 0.05, z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x8d8e86, 0.2) });
      rockCol.push(cylCollider(x, z, 0.75 * s, -3, 0.05 + 0.5 * s));
    }
  }
  const rockMesh = instanced(new T.DodecahedronGeometry(1, 0), plain, rocks, false, 'volcano_rocks');
  rockMesh.userData.colliders = rockCol;
  group.add(rockMesh);
  return group;
}

function buildVolcanoDetails(occ: Occupied, groundY: Ground, rnd: Rng, R: Range, jit: Jit): THREE.Group {
  const group = new T.Group();
  group.name = 'volcano_details';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95, metalness: 0 });
  const add = (im: THREE.InstancedMesh) => {
    im.castShadow = false;
    group.add(im);
  };
  const logs: Inst[] = [];
  for (let t = 0; logs.length < VOLCANO_DETAILS.logs && t < 4000; t++) {
    const x = R(-56, -4);
    const z = R(-12, 26);
    const y = H(x, z);
    if (y > 0.9 && y < 1.5) logs.push({ p: [x, groundY(x, z) + 0.2, z], s: [R(1.5, 3.5), 1, 1], ry: rnd() * 6, c: jit(0x8b7a60, 0.25) });
  }
  add(instanced(new T.CylinderGeometry(0.2, 0.25, 1, 6).rotateZ(PI / 2), plain, logs, false, 'volcano_logs'));
  // Pegadas na areia ao longo de três trilhas da praia
  const steps: Inst[] = [];
  for (const L of [[[-26, 10], [-18, 8], [-8, 6]], [[-40, 12], [-30, 15], [-24, 20]], [[-12, 14], [-4, 10]]]) {
    for (let i = 0; i < L.length - 1; i++) {
      const [a, b] = L[i];
      const [c, d] = L[i + 1];
      const n = Math.floor(hyp(c - a, d - b) / 0.8);
      for (let j = 0; j < n; j++) {
        const x = a + ((c - a) * j) / n + (j % 2 ? 0.3 : -0.3);
        const z = b + ((d - b) * j) / n;
        steps.push({ p: [x, groundY(x, z) + 0.04, z], s: [0.3, 0.06, 0.18], ry: Math.atan2(c - a, d - b), c: jit(0xa88e58, 0.1) });
      }
    }
  }
  add(instanced(new T.BoxGeometry(1, 1, 1), plain, steps, false, 'volcano_footprints'));
  const SH = [0xf2a0b0, 0xf4efe0, 0xf29a4a, 0xd9473a];
  const shells: Inst[] = [];
  for (let t = 0; shells.length < VOLCANO_DETAILS.shells && t < 5000; t++) {
    const x = R(-56, 50);
    const z = R(-14, 26);
    const y = H(x, z);
    if (y > 1 && y < 1.6 && isFree(occ, x, z, 0)) shells.push({ p: [x, groundY(x, z) + 0.1, z], s: [R(0.15, 0.35), R(0.08, 0.2), R(0.15, 0.35)], ry: rnd() * 6, c: jit(SH[(rnd() * 4) | 0], 0.1) });
  }
  add(instanced(new T.IcosahedronGeometry(1, 0), plain, shells, false, 'volcano_shells'));
  const pebbles: Inst[] = [];
  for (let t = 0; pebbles.length < VOLCANO_DETAILS.pebbles && t < 9000; t++) {
    const x = R(-56, -4);
    const z = R(-12, 26);
    const h = H(x, z);
    if (h > 1 && h < 1.6) {
      const s = R(0.3, 0.7);
      pebbles.push({ p: [x, groundY(x, z), z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x8d8e86, 0.2) });
    }
  }
  add(instanced(new T.DodecahedronGeometry(1, 0), plain, pebbles, false, 'volcano_pebbles'));
  const coral = new PropBuilder();
  for (let i = 0; i < 6; i++) coral.add(new T.ConeGeometry(0.16, 1, 5), R(-0.4, 0.4), 0.5, R(-0.4, 0.4), 0xffffff, R(-0.5, 0.5), 0, R(-0.5, 0.5));
  const CL = [0xe86a8a, 0xf29a4a, 0xb05ac0, 0xd9473a, 0xf2c14e];
  const corals: Inst[] = [];
  for (let t = 0; corals.length < VOLCANO_DETAILS.corals && t < 30000; t++) {
    const x = R(-62, 60);
    const z = R(-34, 36);
    const h = H(x, z);
    if (h > -2.2 && h < -0.3) {
      const s = R(0.9, 1.6);
      corals.push({ p: [x, h, z], s: [s, s, s], ry: rnd() * 6, c: jit(CL[(rnd() * 5) | 0], 0.1) });
    }
  }
  add(instanced(coral.build(), propMaterial(), corals, false, 'volcano_corals'));
  return group;
}


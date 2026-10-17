import * as THREE from 'three';
import { cylCollider, type Collider } from './colliders';
import { landmarkGroundY } from './groundMesh';
import { hyp, ss } from './islandMath';
import type { IslandBuild } from './islandProps';
import { HUB, krakenHeight as H, krakenShoreRadius, pitWeight, SKULL, tentacleClearance } from './krakenIsland';
import { BONE, buildRibcage, buildSkull, buildTentacles, mix } from './krakenSkeleton';
import { KRAKEN } from './landmarks';
import { instanced, palmGeometry, type Inst } from './pirateVegetation';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';
import { TiltBuilder } from './tilted';

const T = THREE;
const PI = Math.PI;

/** Quantidades (densidade cheia; o nível de detalhe mostra uma fração). */
export const KRAKEN_VEG = { palms: 22, bushes: 420, rocks: 70, cliffRocks: 120, shoreRocks: 100 };
export const KRAKEN_DETAILS = { shells: 90, pebbles: 60, tufts: 300, bones: 50, seaweed: 50, kelp: 260, corals: 150, reefRocks: 140 };

/**
 * Os dois naufrágios: a chalupa tombada na praia sudoeste (popa arrancada, mastro quebrado) e a que afundou a leste,
 * deitada no recife com o mastro para fora d'água. Posição local, giro, adernamento, inclinação e quanto afunda.
 */
export const WRECKS = {
  beach: { x: -40, z: 25, ry: 0.56, rx: 0.55, rz: 0.06, sink: 0.5 },
  sunk: { x: 64, z: -15, ry: 2.2, rx: 0.7, rz: -0.08, sink: 0.8 },
};
/** Comprimento da chalupa (m) e altura do convés. */
export const SLOOP = { len: 13, deck: 2.9 };
/** Baú dentro da caveira. */
export const CHEST = { x: SKULL.x + 2.2, z: SKULL.z - 1 };

const WC = [0x6b4d32, 0x5b412a, 0x7d6a52, 0x4e3826, 0x8a7660];

type Ground = (x: number, z: number) => number;
type Rng = () => number;
type Range = (a: number, b: number) => number;
type Jit = (hex: number, v?: number) => number;
type Occupied = [number, number, number][];

/**
 * Chalupa de 13 m (popa em x = 0, proa em x = 13): costado de tábuas seguindo a curva do casco, com falhas, cavernas
 * à mostra, quilha, assoalho e convés com buracos, roda de proa, gurupés e amuradas. `broken`: a popa arrancada (por
 * onde se entra) e o mastro quebrado; senão o mastro inteiro com cesto da gávea, verga e vela rasgada.
 */
function sloop(rnd: Rng, R: Range, broken: boolean): TiltBuilder {
  const t = new TiltBuilder();
  const { len: L, deck } = SLOOP;
  const pick = () => WC[(rnd() * 5) | 0];
  const rows = 7;
  const rowH = 0.4;
  const bw = (u: number) => 2.0 * (u < 0.3 ? 0.78 + 0.22 * ss(0, 0.3, u) : u < 0.62 ? 1 : 1 - 0.88 * ss(0.62, 1, u));
  const zr = (b: number, f: number) => b * (0.35 + 0.65 * Math.sin(f * 1.45));
  const cut = Array.from({ length: rows }, () => (broken ? 3 + R(-1.4, 1.6) : -1));
  const n = Math.round(L / 0.9);
  for (let i = 0; i < n; i++) {
    const x = 0.45 + i * 0.9;
    const b = bw(x / L);
    for (const sg of [-1, 1]) {
      for (let j = 0; j < rows; j++) {
        const f = (j + 0.5) / rows;
        const z = zr(b, f) * sg;
        const a = sg * Math.atan2(zr(b, f + 0.5 / rows) - zr(b, f - 0.5 / rows), rowH);
        const y = 0.2 + j * rowH;
        if (x > cut[j] && rnd() > 0.07 + (j > 4 ? 0.1 : 0)) t.box(0.88, 0.44, 0.13, x, y, z, pick(), a);
        if (i % 2 === 0 && x > cut[j] - 1.2) t.deco(0.18, 0.46, 0.18, x, y, z * 0.93, 0x3a2818, a);
      }
      // Amurada
      if (x > cut[rows - 1] + 0.5 && rnd() > 0.15) t.box(0.9, 0.1, 0.1, x, deck + 0.8, zr(b, 1) * sg * 0.98, 0x5b412a);
      if (i % 2 === 0 && x > cut[rows - 1]) t.post(x, deck, zr(b, 1) * sg * 0.98, x, deck + 0.8, zr(b, 1) * sg * 0.98, 0.05, 0.05, 4, 0x5b412a);
    }
    if (x > cut[0] - 0.5) t.box(0.88, 0.12, 2 * zr(b, 0.06), x, 0.1, 0, 0x4e3826);
    const zd = zr(b, 0.95);
    for (let k = -1; k <= 1; k++) if (x > cut[rows - 2] && rnd() > 0.25) t.box(0.85, 0.08, (2 * zd) / 3 - 0.06, x, deck, (k * 2 * zd) / 3, pick());
    if (i % 2 === 0 && x > cut[rows - 2]) t.deco(0.14, 0.18, 2 * zd, x, deck - 0.15, 0, 0x3a2818);
  }
  // Quilha, roda de proa e gurupés
  t.b.seg(broken ? 2.5 : 0, -0.1, 0, L, 0.05, 0, 0.16, 0.16, 5, 0x4e3826);
  t.b.seg(L, 0.05, 0, L + 0.5, deck + 0.6, 0, 0.18, 0.14, 5, 0x5b412a);
  t.b.seg(L - 0.6, deck + 0.3, 0, L + 4.2, deck + 1.6, 0, 0.18, 0.08, 6, 0x6b4d32);
  const mx = L * 0.52;
  if (broken) {
    t.post(mx, 0.2, 0, mx, deck + 1.8, 0, 0.3, 0.26, 7, 0x5b412a);
    for (let k = 0; k < 5; k++) t.b.seg(mx, deck + 1.7, 0, mx + 0.18 * Math.cos(k * 1.26), deck + 2.4 + (k % 2) * 0.45, 0.18 * Math.sin(k * 1.26), 0.15, 0.02, 4, 0x7d6a52);
  } else {
    const top = 12;
    t.post(mx, 0.2, 0, mx, top, 0, 0.3, 0.2, 7, 0x5b412a);
    for (let k = 0; k < 5; k++) t.b.seg(mx, top - 0.1, 0, mx + 0.14 * Math.cos(k * 1.26), top + 0.6 + (k % 2) * 0.35, 0.14 * Math.sin(k * 1.26), 0.12, 0.02, 4, 0x7d6a52);
    // Cesto da gávea
    t.b.cyl(0.75, 0.6, 0.5, 8, mx, top - 2.2, 0, 0x5b412a);
    // Verga e vela rasgada
    t.b.seg(mx, top - 3.4, -2.6, mx, top - 3.4, 2.6, 0.1, 0.1, 6, 0x4e3826);
    const s = new T.Shape();
    s.moveTo(-2.4, 0);
    s.lineTo(2.4, 0);
    for (let i = 0; i <= 8; i++) s.lineTo(2.4 - (4.8 * i) / 8, -3.6 * (0.35 + 0.65 * rnd()));
    s.closePath();
    t.b.add(new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), mx + 0.15, top - 3.4, 0, 0xcfc3a2, 0.12, PI / 2, 0);
    // Enxárcias
    for (const sg of [-1, 1]) for (const x of [mx - 2, mx, mx + 2]) t.b.seg(mx, top - 2.5, 0, x, deck + 0.7, sg * 1.9, 0.03, 0.03, 4, 0x9a8a64);
  }
  return t;
}

/** Transformação de um naufrágio: centra a chalupa, inclina (proa, adernamento) e gira; afunda na areia/recife. */
function wreckMatrix(w: (typeof WRECKS)['beach'], gy: Ground): THREE.Matrix4 {
  const m = new T.Matrix4().compose(
    new T.Vector3(w.x, gy(w.x, w.z) - w.sink, w.z),
    new T.Quaternion().setFromEuler(new T.Euler(w.rx, w.ry, w.rz, 'YXZ')),
    new T.Vector3(1, 1, 1)
  );
  return m.multiply(new T.Matrix4().makeTranslation(-SLOOP.len / 2, 0, 0));
}

/** Barril com aros; deitado ou em pé. */
function barrel(b: PropBuilder, x: number, y: number, z: number, lying: boolean, ry: number, c: number): void {
  if (lying) {
    const dx = Math.cos(ry) * 0.5;
    const dz = -Math.sin(ry) * 0.5;
    b.seg(x - dx, y + 0.4, z - dz, x + dx, y + 0.4, z + dz, 0.4, 0.4, 8, c);
    for (const f of [-0.8, 0, 0.8]) b.seg(x - dx * (f + 0.06), y + 0.4, z - dz * (f + 0.06), x - dx * (f - 0.06), y + 0.4, z - dz * (f - 0.06), 0.43, 0.43, 8, 0x3a3a38);
    b.collideBox(1, 0.8, 0.8, x, y + 0.4, z, ry);
  } else {
    b.solidCyl(0.38, 0.38, 1, 8, x, y + 0.5, z, c);
    for (const h of [0.12, 0.5, 0.88]) b.cyl(0.41, 0.41, 0.08, 8, x, y + h, z, 0x3a3a38);
  }
}

/**
 * Ilha do Kraken montada em coordenadas locais: o esqueleto (caveira oca com órbitas vazadas e a boca por baixo do
 * focinho, costelas, bico e oito tentáculos em arcos e laçadas, quatro mar adentro), os dois naufrágios, destroços na
 * praia, o baú dentro da caveira, vegetação e enfeites de praia e recife.
 */
export function buildKrakenIsland(): IslandBuild {
  const { rnd, R, jit } = seeded(31);
  const gy = landmarkGroundY(KRAKEN);
  const out = new PropBuilder();
  const occ: Occupied = [];
  const root = new T.Group();
  root.name = 'island_kraken';
  const colliders: Collider[] = [];

  // ---- esqueleto ----
  out.group(buildSkull(rnd), 0, 0, 0);
  out.group(buildRibcage(gy), 0, 0, 0);
  out.group(buildTentacles(gy, jit, rnd), 0, 0, 0);
  occ.push([SKULL.x, SKULL.z - 1, 11], [SKULL.x, SKULL.z - 13, 6], [SKULL.x, -3, 8], [HUB.x, HUB.z, HUB.r + 1.5]);

  // ---- naufrágios ----
  colliders.push(...sloop(rnd, R, true).place(out, wreckMatrix(WRECKS.beach, gy)));
  colliders.push(...sloop(rnd, R, false).place(out, wreckMatrix(WRECKS.sunk, gy)));
  occ.push([WRECKS.beach.x, WRECKS.beach.z, 9], [WRECKS.sunk.x, WRECKS.sunk.z, 9]);
  // Mastro caído ao lado da chalupa da praia, com a vela rasgada estendida na areia
  {
    const [ax, az, bx, bz] = [-46, 30, -35, 35];
    out.seg(ax, gy(ax, az) + 0.25, az, bx, gy(bx, bz) + 0.25, bz, 0.26, 0.2, 7, 0x5b412a);
    out.collideBox(hyp(bx - ax, bz - az), 0.5, 0.55, (ax + bx) / 2, (gy(ax, az) + gy(bx, bz)) / 2 + 0.25, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax));
    const s = new T.Shape();
    s.moveTo(0, 0);
    s.lineTo(6, 0);
    for (let i = 0; i <= 7; i++) s.lineTo(6 - (6 * i) / 7, -3 * (0.45 + 0.55 * rnd()));
    s.closePath();
    const sx = -44;
    const sz = 31.5;
    out.add(new T.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }), sx, gy(sx, sz) + 0.1, sz, 0xcfc3a2, -PI / 2 + 0.06, -Math.atan2(bz - az, bx - ax), 0);
    occ.push([-40, 33, 6]);
  }

  // ---- destroços na praia: barris, caixotes, tábuas, cordas e um remo ----
  for (const [x, z] of [[-30, 36], [-18, 41], [22, 37], [-46, 18], [4, 42], [33, 28]]) {
    const y = gy(x, z) - 0.05;
    barrel(out, x, y, z, rnd() > 0.5, rnd() * 3, jit(0x6b4a2c, 0.2));
    if (rnd() > 0.3) barrel(out, x + 1.2, gy(x + 1.2, z + 0.6) - 0.05, z + 0.6, true, rnd() * 3, jit(0x5b4128, 0.2));
    if (rnd() > 0.4) out.solidBox(0.85, 0.85, 0.85, x - 1.1, y + 0.4, z - 0.5, jit(0x7a5a38, 0.3), rnd() * 3);
    out.add(new T.TorusGeometry(0.45, 0.1, 5, 10), x + 0.4, y + 0.1, z - 1.3, 0x9a8a64, PI / 2);
    for (let k = 0; k < 3; k++) {
      const px = x + R(-2.5, 2.5);
      const pz = z + R(-2.5, 2.5);
      out.box(R(1.6, 2.8), 0.08, 0.26, px, gy(px, pz) + 0.05, pz, pick(rnd), rnd() * 3, 0, R(-0.05, 0.05));
    }
    occ.push([x, z, 3.5]);
  }
  {
    const x = 26;
    const z = 34;
    out.seg(x, gy(x, z) + 0.08, z, x + 2.6, gy(x + 2.6, z + 1) + 0.08, z + 1, 0.05, 0.05, 4, 0x8a6a43);
    out.box(0.6, 0.06, 0.25, x + 2.9, gy(x + 2.9, z + 1.1) + 0.06, z + 1.1, 0x8a6a43, -Math.atan2(1, 2.6));
  }

  // ---- baú com moedas dentro da caveira ----
  {
    const y = SKULL.y;
    const b = new PropBuilder()
      .solidBox(1.3, 0.75, 0.85, 0, 0.37, 0, 0x6b4a2c)
      .box(1.36, 0.08, 0.9, 0, 0.62, 0, 0xb08a3a)
      .box(1.32, 0.1, 0.8, 0, 0.9, -0.38, 0x5b412a, 0, -1.1)
      .box(0.16, 0.2, 0.08, 0, 0.6, 0.45, 0xd9a441);
    for (let k = 0; k < 7; k++) b.add(new T.IcosahedronGeometry(0.2, 0), R(-0.45, 0.45), 0.78, R(-0.25, 0.25), 0xe8b534);
    for (let k = 0; k < 18; k++) b.cyl(0.07, 0.07, 0.025, 6, R(-1.6, 1.6), 0.02, R(-1.2, 1.4), 0xe8b534);
    out.group(b, CHEST.x, y, CHEST.z, 0.4);
  }

  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'kraken_props';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  colliders.push(...out.colliders);

  const vegetation = buildKrakenVegetation(occ, gy, rnd, R, jit);
  const details = buildKrakenDetails(occ, gy, rnd, R, jit);
  root.add(vegetation, details);

  return { landmark: KRAKEN, root, vegetation, details, colliders, animate() {} };
}

const pick = (rnd: Rng) => WC[(rnd() * 5) | 0];
const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
const isFree = (occ: Occupied, x: number, z: number, r: number) => {
  if (tentacleClearance(x, z) < r + 0.6) return false;
  for (const [ox, oz, or] of occ) if (hyp(x - ox, z - oz) < or + r) return false;
  return true;
};

function buildKrakenVegetation(occ: Occupied, gy: Ground, rnd: Rng, R: Range, jit: Jit): THREE.Group {
  const group = new T.Group();
  group.name = 'kraken_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });

  // Palmeiras em volta da borda do platô e na praia, espaçadas
  const palms: Inst[] = [];
  const palmCol: Collider[] = [];
  const placed: [number, number][] = [];
  for (let t = 0; palms.length < KRAKEN_VEG.palms && t < 40000; t++) {
    const x = R(-60, 60);
    const z = R(-48, 48);
    const r = krakenShoreRadius(x, z);
    const h = H(x, z);
    if (r < 0.7 || r > 0.93 || h < 0.9 || slope(x, z) > 0.7 || !isFree(occ, x, z, 1.6)) continue;
    if (placed.some(([px, pz]) => hyp(x - px, z - pz) < 7)) continue;
    placed.push([x, z]);
    const s = R(0.9, 1.35);
    const g = gy(x, z);
    palms.push({ p: [x, g - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
    palmCol.push(cylCollider(x, z, 0.28 * s, g - 0.5, g + 4.6 * s));
  }
  const palmMesh = instanced(palmGeometry(), propMaterial(), palms, true, 'kraken_palms');
  palmMesh.userData.colliders = palmCol;
  group.add(palmMesh);

  // Arbustos baixos e secos espalhados pelo platô
  const GR = [0x6b7a35, 0x7d8a3c, 0x5a6b2e, 0x8a8a40, 0x4f6a2a];
  const bushes: Inst[] = [];
  for (let t = 0; bushes.length < KRAKEN_VEG.bushes * 2 && t < 60000; t++) {
    const x = R(-56, 56);
    const z = R(-44, 44);
    const h = H(x, z);
    if (h < 1.6 || slope(x, z) > 0.6 || pitWeight(x, z) > 0.2 || !isFree(occ, x, z, 0.8) || rnd() > 0.5) continue;
    const s = R(0.5, 1.2);
    const g = gy(x, z);
    bushes.push({ p: [x, g + s * 0.3, z], s: [s, s * 0.7, s], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
    bushes.push({ p: [x + R(-0.5, 0.5), g + s * 0.75, z + R(-0.5, 0.5)], s: [s * 0.6, s * 0.5, s * 0.6], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'kraken_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  // Pedras escuras no platô, blocos no pé e na face dos penhascos e pedras da arrebentação
  const rocks: Inst[] = [];
  const rockCol: Collider[] = [];
  const rock = (x: number, z: number, s: number, y: number, c: number, sy = 0.75) => {
    rocks.push({ p: [x, y, z], s: [s, s * sy, s], ry: rnd() * 6, c });
    rockCol.push(cylCollider(x, z, 0.75 * s, y - s, y + 0.85 * s * sy));
  };
  for (let t = 0; rocks.length < KRAKEN_VEG.rocks && t < 20000; t++) {
    const x = R(-50, 50);
    const z = R(-40, 40);
    if (H(x, z) < 3.2 || slope(x, z) > 0.5 || !isFree(occ, x, z, 1.5)) continue;
    rock(x, z, R(0.5, 1.4), gy(x, z), jit(rnd() > 0.5 ? 0x4a3f36 : 0x5a4b3e, 0.25), 0.6);
  }
  for (let t = 0; rocks.length < KRAKEN_VEG.rocks + KRAKEN_VEG.cliffRocks && t < 40000; t++) {
    const x = R(-62, 62);
    const z = R(-50, 50);
    const h = H(x, z);
    if (h < 0.3 || h > 4.4 || slope(x, z) < 0.65 || !isFree(occ, x, z, 1)) continue;
    rock(x, z, R(1, 2.6), gy(x, z), jit(rnd() > 0.4 ? 0x7a5236 : 0x6a4a34, 0.22));
  }
  for (let t = 0; rocks.length < KRAKEN_VEG.rocks + KRAKEN_VEG.cliffRocks + KRAKEN_VEG.shoreRocks && t < 40000; t++) {
    const x = R(-66, 66);
    const z = R(-54, 54);
    const h = H(x, z);
    const r = krakenShoreRadius(x, z);
    if (h < -1.6 || h > 0.5 || r < 0.9 || !isFree(occ, x, z, 1) || rnd() > 0.35 + 0.65 * ss(0.3, 0.8, Math.abs(x) / 56)) continue;
    rock(x, z, R(0.6, 1.8), Math.max(h, -1.2) + 0.1, jit(0x5d5048, 0.22), 0.6);
  }
  const rockMesh = instanced(new T.DodecahedronGeometry(1, 0), plain, rocks, false, 'kraken_rocks');
  rockMesh.userData.colliders = rockCol;
  group.add(rockMesh);
  return group;
}

function buildKrakenDetails(occ: Occupied, gy: Ground, rnd: Rng, R: Range, jit: Jit): THREE.Group {
  const group = new T.Group();
  group.name = 'kraken_details';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95, metalness: 0 });
  const add = (im: THREE.InstancedMesh) => {
    im.castShadow = false;
    group.add(im);
  };
  const scatter = (n: number, ok: (x: number, z: number, h: number) => boolean, put: (x: number, z: number, h: number) => Inst, tries = 20000): Inst[] => {
    const list: Inst[] = [];
    for (let t = 0; list.length < n && t < tries; t++) {
      const x = R(-70, 70);
      const z = R(-58, 58);
      const h = H(x, z);
      if (ok(x, z, h)) list.push(put(x, z, h));
    }
    return list;
  };
  const SH = [0xf2a0b0, 0xf4efe0, 0xf29a4a, 0xe8d8c0];
  add(instanced(new T.IcosahedronGeometry(1, 0), plain, scatter(KRAKEN_DETAILS.shells, (x, z, h) => h > 0.2 && h < 1.6 && isFree(occ, x, z, 0), (x, z) => ({ p: [x, gy(x, z) + 0.08, z], s: [R(0.12, 0.3), R(0.06, 0.16), R(0.12, 0.3)], ry: rnd() * 6, c: jit(SH[(rnd() * 4) | 0], 0.1) })), false, 'kraken_shells'));
  add(instanced(new T.DodecahedronGeometry(1, 0), plain, scatter(KRAKEN_DETAILS.pebbles, (x, z, h) => h > 0.3 && h < 5.5 && isFree(occ, x, z, 0), (x, z) => {
    const s = R(0.2, 0.5);
    return { p: [x, gy(x, z), z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x6a5a4a, 0.25) };
  }), false, 'kraken_pebbles'));
  // Capim seco em tufos (três folhas finas)
  const tuft = new PropBuilder();
  for (let i = 0; i < 3; i++) tuft.add(new T.ConeGeometry(0.06, 1, 3), R(-0.12, 0.12), 0.45, R(-0.12, 0.12), 0xffffff, R(-0.35, 0.35), 0, R(-0.35, 0.35));
  add(instanced(tuft.build(), propMaterial(), scatter(KRAKEN_DETAILS.tufts, (x, z, h) => h > 2.5 && slope(x, z) < 0.6 && isFree(occ, x, z, 0), (x, z) => {
    const s = R(0.5, 0.9);
    return { p: [x, gy(x, z) - 0.05, z], s: [s, s, s], ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0xb9a45a : 0x8f8a44, 0.15) };
  }, 40000), false, 'kraken_tufts'));
  // Pedaços de osso soltos (vértebras e lascas caídas do esqueleto)
  add(instanced(new T.CylinderGeometry(0.12, 0.16, 1, 5).rotateZ(PI / 2), plain, scatter(KRAKEN_DETAILS.bones, (x, z, h) => h > 0.4 && tentacleClearance(x, z) > 0.8 && tentacleClearance(x, z) < 7, (x, z) => ({ p: [x, gy(x, z) + 0.1, z], s: [R(0.4, 1.3), R(0.6, 1.4), R(0.6, 1.4)], ry: rnd() * 6, c: jit(mix(BONE.dry, BONE.grime, rnd() * 0.5), 0.08) }), 40000), false, 'kraken_bone_bits'));
  // Alga trazida pelo mar na areia molhada
  add(instanced(new T.BoxGeometry(1, 1, 1), plain, scatter(KRAKEN_DETAILS.seaweed, (x, z, h) => h > -0.1 && h < 0.6 && isFree(occ, x, z, 0), (x, z) => ({ p: [x, gy(x, z) + 0.02, z], s: [R(0.6, 1.6), 0.04, R(0.2, 0.5)], ry: rnd() * 6, c: jit(0x3e5a2a, 0.2) })), false, 'kraken_seaweed'));
  // Recife: kelp, corais e pedras no anel raso
  const kelp = new PropBuilder();
  for (let i = 0; i < 3; i++) kelp.add(new T.ConeGeometry(0.11, 1, 4), R(-0.2, 0.2), 0.5, R(-0.2, 0.2), 0xffffff, R(-0.2, 0.2), i * 2.1, R(-0.2, 0.2));
  add(instanced(kelp.build(), propMaterial(), scatter(KRAKEN_DETAILS.kelp, (x, z, h) => h > -8 && h < -0.9, (x, z, h) => {
    const sy = Math.min(R(1.2, 3.6), -h - 0.4);
    return { p: [x, h - 0.05, z], s: [R(0.8, 1.3), sy, R(0.8, 1.3)], ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0x3f6a2c : 0x5a6a2a, 0.2) };
  }, 60000), false, 'kraken_kelp'));
  const coral = new PropBuilder();
  for (let i = 0; i < 6; i++) coral.add(new T.ConeGeometry(0.16, 1, 5), R(-0.4, 0.4), 0.5, R(-0.4, 0.4), 0xffffff, R(-0.5, 0.5), 0, R(-0.5, 0.5));
  const CL = [0xe86a8a, 0xf29a4a, 0xb05ac0, 0xd9473a, 0xf2c14e];
  add(instanced(coral.build(), propMaterial(), scatter(KRAKEN_DETAILS.corals, (x, z, h) => h > -3.2 && h < -0.6, (x, z, h) => {
    const s = R(0.8, 1.5);
    return { p: [x, h, z], s: [s, s, s], ry: rnd() * 6, c: jit(CL[(rnd() * 5) | 0], 0.1) };
  }, 60000), false, 'kraken_corals'));
  add(instanced(new T.DodecahedronGeometry(1, 0), plain, scatter(KRAKEN_DETAILS.reefRocks, (x, z, h) => h > -6 && h < -1, (x, z, h) => {
    const s = R(0.6, 2);
    return { p: [x, h, z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0x5a5a4a : 0x4a5a48, 0.2) };
  }, 60000), false, 'kraken_reef_rocks'));
  return group;
}

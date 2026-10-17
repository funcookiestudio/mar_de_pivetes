import * as THREE from 'three';
import { cylCollider, type Collider } from './colliders';
import { landmarkGroundY } from './groundMesh';
import { hyp, ss } from './islandMath';
import type { IslandBuild } from './islandProps';
import { LUA } from './landmarks';
import { luaHeight as H } from './luaIsland';
import { instanced, palmGeometry, type Inst, spaceOut } from './pirateVegetation';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';
import { TiltBuilder } from './tilted';

const T = THREE;
const PI = Math.PI;

/** Quantidades do modelo (densidade cheia; o nível de detalhe mostra uma fração). */
export const LUA_VEG = { bushes: 140, tufts: 0, palms: 30, rocks: 150 };
export const LUA_DETAILS = { planks: 50, logs: 22, shells: 140, beach: 190, seaweed: 140, corals: 150 };

/** As duas metades do galeão: popa tombada na água da baía e proa encalhada na praia (posição, giro, inclinação). */
export const WRECK = {
  stern: { x: -15, z: 7, y: -0.9, cx: 6.5, rx: 0.28, ry: PI - 0.3, rz: -0.1 },
  bow: { x: -21, z: -6, y: 0.15, cx: 20, rx: -0.35, ry: PI - 0.6, rz: 0.1 },
};

const WC = [0x6b4d32, 0x5b412a, 0x7d6a52, 0x4e3826, 0x8a7660];

/**
 * Metade do galeão do modelo, de x0 a x1 ao longo da quilha (26 m de navio). Costado de tábuas que seguem a curva do
 * casco, com falhas e a quebra irregular no meio (por onde se entra), cavernas, porão com assoalho, convés com buracos
 * e, na popa, tombadilho, painel de popa com janelas, leme, timão, amuradas, mastro quebrado, verga com vela rasgada
 * e canhões; na proa, gurupés, mastro de vante, cabeços e molinete.
 */
function hull(x0: number, x1: number, stern: boolean, rnd: () => number, R: (a: number, b: number) => number): TiltBuilder {
  const t = new TiltBuilder();
  const pick = () => WC[(rnd() * 5) | 0];
  const JG = [0, 1].map(() => Array.from({ length: 8 }, () => R(-1.2, 1.2)));
  const bw = (u: number) => (u < 0.2 ? 3.2 + ss(0, 0.2, u) : u < 0.7 ? 4.2 : 4.2 * (1 - ss(0.7, 1, u)) + 0.25);
  const zr = (b: number, f: number) => b * (0.35 + 0.65 * Math.sin(f * 1.45));
  const cut = (j: number, s: number) => (stern ? 12.2 + JG[s][j] : 14.6 - JG[s][j]);
  const ok = (x: number, c: number) => (stern ? x < c : x > c);
  const rope = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => t.b.seg(ax, ay, az, bx, by, bz, 0.035, 0.035, 4, 0x9a8a64);
  const sail = (x: number, y: number, z: number, w: number, h: number, ry: number, c = 0xd9cfb2) => {
    const s = new T.Shape();
    s.moveTo(0, 0);
    s.lineTo(w, 0);
    for (let i = 0; i <= 7; i++) s.lineTo(w - (w * i) / 7, -h * (0.55 + 0.45 * rnd()));
    s.closePath();
    t.b.add(new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), x, y, z, c, 0.15, ry, 0);
  };
  const cannon = (x: number, s: number) => {
    t.box(1.2, 0.3, 0.6, x, 2.55, s * 2.9, 0x4e3826);
    t.b.seg(x, 2.85, s * 2.4, x, 2.85, s * 3.9, 0.26, 0.2, 7, 0x2a2a2c);
  };

  const n = Math.round((x1 - x0) / 0.9);
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.45 + i * 0.9;
    const b = bw(x / 26);
    for (let s = 0; s < 2; s++) {
      const sg = s ? -1 : 1;
      for (let j = 0; j < 8; j++) {
        const f = (j + 0.5) / 8;
        const z = zr(b, f) * sg;
        const a = sg * Math.atan2(zr(b, f + 0.0625) - zr(b, f - 0.0625), 0.425);
        const y = 0.25 + j * 0.425;
        const c = cut(j, s);
        if (ok(x, c) && rnd() > 0.07 + (j > 5 ? 0.1 : 0)) t.box(0.88, 0.46, 0.14, x, y, z, pick(), a);
        if (i % 2 === 0 && ok(x, stern ? c + 1.3 : c - 1.3)) t.deco(0.2, 0.5, 0.2, x, y, z * 0.94, 0x3a2818, a);
      }
    }
    if (ok(x, cut(0, 0) + (stern ? 2 : -2))) t.box(0.88, 0.12, 2 * zr(b, 0.06), x, 0.1, 0, 0x4e3826);
    const zd = zr(b, 0.69);
    for (let k = -1; k <= 1; k++) if (ok(x, cut(3, 0) - (stern ? 0.2 : -0.2)) && rnd() > 0.22) t.box(0.85, 0.08, (2 * zd) / 3 - 0.06, x, 2.3, (k * 2 * zd) / 3, pick());
    if (i % 2 === 0 && ok(x, cut(3, 0))) t.deco(0.14, 0.2, 2 * zd, x, 2.1, 0, 0x3a2818);
    if (stern && x < 5.4) for (let k = -1; k <= 1; k++) t.box(0.85, 0.08, (2 * zd) / 3 - 0.06, x, 3.6, (k * 2 * zd) / 3, pick());
  }

  if (stern) {
    t.box(0.28, 3.6, 6.6, 0, 1.8, 0, 0x5b412a).deco(0.12, 0.15, 6.6, -0.18, 3.3, 0, 0xb08a3a).deco(0.2, 3, 0.6, -0.35, 0.6, 0, 0x4e3826, 0, 0, 0.1);
    for (const z of [-2, 0, 2]) t.deco(0.06, 0.55, 0.7, -0.16, 2.6, z, 0x1a1410);
    for (const x of [1, 4.4]) for (const z of [-2.8, 0, 2.8]) t.post(x, 2.3, z, x, 3.6, z, 0.1, 0.1, 5, 0x5b412a);
    for (const s of [-1, 1]) {
      t.box(5.4, 0.1, 0.1, 2.7, 4.3, s * 3.6, 0x5b412a);
      for (let x = 0.4; x < 5.4; x += 1.2) if (rnd() > 0.2) t.b.seg(x, 3.6, s * 3.6, x, 4.3, s * 3.6, 0.05, 0.05, 4, 0x5b412a);
    }
    // Timão
    t.post(3.2, 3.6, 0, 3.2, 4.1, 0, 0.12, 0.12, 5, 0x4e3826);
    t.b.add(new T.TorusGeometry(0.55, 0.07, 5, 12), 3.2, 4.5, 0, 0x6b4d32);
    t.deco(0.06, 1.1, 0.06, 3.2, 4.5, 0, 0x4e3826).deco(0.06, 0.06, 1.1, 3.2, 4.5, 0, 0x4e3826).deco(0.06, 1.1, 0.06, 3.2, 4.5, 0, 0x4e3826, 0.78);
    // Mastro principal quebrado, lascas, enxárcias, verga com vela rasgada e verga caída
    t.post(7, 2.3, 0, 7, 6.6, 0, 0.5, 0.38, 8, 0x5b412a);
    for (let k = 0; k < 5; k++) t.b.seg(7, 6.5, 0, 7 + 0.25 * Math.cos(k * 1.26), 7.4 + (k % 2) * 0.5, 0.25 * Math.sin(k * 1.26), 0.2, 0.02, 4, 0x7d6a52);
    for (const s of [-1, 1]) for (const x of [4, 6, 8, 10]) rope(7, 6.4, 0, x, 3.4, s * 4.1);
    t.b.seg(9, 3.3, -3.6, 9, 3.3, 3.6, 0.15, 0.15, 6, 0x4e3826);
    sail(9, 3.3, 1.8, 3.6, 2, PI / 2);
    t.b.seg(10, 3.4, 4, 12, 0.2, 9, 0.2, 0.28, 7, 0x4e3826);
    for (const x of [2.6, 4.6]) for (const s of [-1, 1]) if (rnd() > 0.15) cannon(x, s);
    t.b.seg(0.2, 0.1, 0, 13, -0.1, 0, 0.18, 0.18, 5, 0x4e3826);
  } else {
    t.b.seg(14.6, -0.1, 0, 25.4, 0.1, 0, 0.18, 0.18, 5, 0x4e3826);
    t.b.seg(25.4, 0.2, 0, 26.4, 3.8, 0, 0.18, 0.15, 5, 0x5b412a);
    t.b.seg(24, 3.4, 0, 31, 4.8, 0, 0.3, 0.18, 7, 0x6b4d32);
    for (const s of [-1, 1]) {
      rope(30, 4.7, 0, 24.5, 2.5, s * 1.2);
      rope(30, 4.7, 0, 26, 3.6, s * 0.1);
    }
    t.post(19, 2.3, 0, 19, 7.2, 0, 0.45, 0.34, 8, 0x5b412a);
    for (let k = 0; k < 5; k++) t.b.seg(19, 7.1, 0, 19 + 0.25 * Math.cos(k * 1.26), 8 + (k % 2) * 0.5, 0.25 * Math.sin(k * 1.26), 0.2, 0.02, 4, 0x7d6a52);
    t.b.seg(19, 6, -3, 19, 6, 3, 0.12, 0.12, 6, 0x4e3826);
    sail(19.1, 6, 3, 6, 3.6, PI / 2, 0xc9bf9f);
    for (const s of [-1, 1]) {
      for (const x of [17, 18.5, 20, 21.5]) rope(19, 6.8, 0, x, 3.4, s * 4.3);
      t.box(0.3, 0.9, 0.12, 16.6, 2.8, s * 4, 0x5b412a);
    }
    for (const x of [16, 18.4]) for (const s of [-1, 1]) cannon(x, s);
    t.post(24.6, 2.3, 0, 24.6, 3.4, 0, 0.25, 0.25, 6, 0x5b412a);
    t.box(0.8, 0.3, 1.8, 23, 2.5, 0, 0x4e3826);
  }
  return t;
}

/** Transformação de uma metade do casco: como `put` do modelo (recentra em cx, inclina e posiciona). */
function wreckMatrix(w: (typeof WRECK)['stern']): THREE.Matrix4 {
  const m = new T.Matrix4().compose(new T.Vector3(w.x, w.y, w.z), new T.Quaternion().setFromEuler(new T.Euler(w.rx, w.ry, w.rz)), new T.Vector3(1, 1, 1));
  return m.multiply(new T.Matrix4().makeTranslation(-w.cx, 0, 0));
}

/**
 * Ilha da Lua Minguante montada em coordenadas locais: o galeão partido (explorável por dentro, pela quebra do casco),
 * destroços, baú com ouro e joias, âncora com corrente, canhão na areia, rochedos, vegetação e enfeites da praia.
 */
export function buildLuaIsland(): IslandBuild {
  const { rnd, R, jit } = seeded(9);
  const groundY = landmarkGroundY(LUA);
  const out = new PropBuilder();
  const root = new T.Group();
  root.name = 'island_lua';
  const colliders: Collider[] = [];

  // ---- galeão partido ----
  colliders.push(...hull(0, 13.6, true, rnd, R).place(out, wreckMatrix(WRECK.stern)));
  colliders.push(...hull(12.6, 26, false, rnd, R).place(out, wreckMatrix(WRECK.bow)));

  // ---- baú aberto com ouro e joias ----
  {
    const x = -24.5;
    const z = -4.5;
    const b = new PropBuilder()
      .solidBox(1.3, 0.6, 0.85, 0, 0.3, 0, 0x6b4a2c)
      .box(1.34, 0.1, 0.9, 0, 0.62, 0, 0x3a2a18)
      .box(1.3, 0.12, 0.85, 0, 0.95, -0.6, 0x7a5532, 0, -1.1)
      .box(1.36, 0.14, 0.1, 0, 0.4, 0.43, 0x8a7a3a);
    out.group(b, x, groundY(x, z) - 0.1, z, 0.5);
  }
  // ---- âncora caída e corrente ----
  {
    const x = -27;
    const z = -11;
    const a = new PropBuilder()
      .seg(0, 0, 0, 0, 3, 0, 0.12, 0.12, 6, 0x4a4a4c)
      .box(1.5, 0.14, 0.14, 0, 2.7, 0, 0x5b412a)
      .add(new T.TorusGeometry(0.2, 0.05, 5, 8), 0, 3.15, 0, 0x4a4a4c)
      .seg(0, 0.1, 0, 0.9, 0.55, 0, 0.1, 0.06, 5, 0x4a4a4c)
      .seg(0, 0.1, 0, -0.9, 0.55, 0, 0.1, 0.06, 5, 0x4a4a4c)
      .add(new T.ConeGeometry(0.22, 0.4, 3), 0.95, 0.6, 0, 0x4a4a4c, 0, 0, -0.9)
      .add(new T.ConeGeometry(0.22, 0.4, 3), -0.95, 0.6, 0, 0x4a4a4c, 0, 0, 0.9);
    const m = new T.Matrix4().compose(new T.Vector3(x, groundY(x, z) + 0.1, z), new T.Quaternion().setFromEuler(new T.Euler(1.45, 0.4, 0)), new T.Vector3(1, 1, 1));
    out.groupMatrix(a, m);
    for (let i = 0; i < 16; i++) {
      const cx = x + i * 0.3;
      const cz = z + Math.sin(i * 0.6) * 0.4;
      out.add(new T.TorusGeometry(0.14, 0.04, 4, 6), cx, groundY(cx, cz) + 0.05, cz, 0x4a4a4c, i % 2 ? 1.57 : 0);
    }
  }
  // ---- canhão caído na areia ----
  {
    const x = -22;
    const z = -1.5;
    const c = new PropBuilder().seg(0, 0, 0, 2, 0, 0, 0.3, 0.22, 7, 0x2a2a2c).box(1, 0.3, 0.6, 0.4, -0.2, 0, 0x4e3826).collideBox(2.2, 0.7, 0.7, 1, 0, 0);
    out.group(c, x, groundY(x, z) + 0.4, z, 0.8);
  }
  // ---- barris, caixotes e um barril caído ----
  for (const [x, z] of [[-24, -2], [-25.5, -8], [-18, -12], [-23, -14], [-17, 1]]) {
    const y = groundY(x, z);
    out.solidCyl(0.4, 0.4, 0.8, 8, x, y + 0.4, z, jit(0x6b4a2c, 0.2));
    if (rnd() > 0.4) out.solidBox(0.8, 0.8, 0.8, x + 1, y + 0.4, z + 0.5, jit(0x7a5a38, 0.3), rnd() * 3);
  }
  out.add(new T.CylinderGeometry(0.5, 0.5, 1, 8), -16, Math.max(groundY(-16, -1), -0.3) + 0.2, -1, 0x6b4a2c, 0, 0, 1.4);
  // ---- rochedos no mar ----
  for (const [x, z, h] of [[-50, -8, 8], [-47, 14, 6], [42, -26, 7]]) {
    const b = new PropBuilder().seg(0, 0, 0, 0.3, h + 2, 0, 2.4, 1, 5, 0x6d6a66).seg(0.3, h + 2, 0, 0.2, h + 4, 0, 1, 0.01, 5, 0x7a7771).collideCyl(2.3, -6, h + 1, 0, 0);
    out.group(b, x, Math.min(-2, H(x, z) + 0.5), z, rnd() * 6);
  }

  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'lua_props';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  colliders.push(...out.colliders);

  // ---- ouro e joias no baú e espalhados ----
  {
    const gold: Inst[] = [];
    for (let i = 0; i < 45; i++) {
      const a = R(0, 6.28);
      const r = i < 28 ? R(0, 0.5) : R(0.7, 2.6);
      const x = -24.5 + Math.cos(a) * r;
      const z = -4.5 + Math.sin(a) * r;
      gold.push({ p: [x, i < 28 ? groundY(-24.5, -4.5) + 0.6 + R(0, 0.12) : groundY(x, z) + 0.05, z], s: [1, 1, 1], ry: rnd() * 3, c: jit(0xf2c14e, 0.15) });
    }
    const coins = instanced(new T.CylinderGeometry(0.14, 0.14, 0.04, 8), new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.6 }), gold, false, 'lua_gold');
    const gy = groundY(-24.5, -4.5);
    const gems = instanced(new T.IcosahedronGeometry(0.1, 0), new T.MeshStandardMaterial({ roughness: 0.2 }), [0xe34a4a, 0x4a8ae3, 0x4ae38a].map((c, i) => ({ p: [-24.5 + i * 0.3 - 0.3, gy + 0.68, -4.4] as [number, number, number], s: [1, 1, 1] as [number, number, number], ry: 0, c })), false, 'lua_gems');
    root.add(coins, gems);
  }

  const vegetation = buildLuaVegetation(groundY, rnd, R, jit);
  const details = buildLuaDetails(groundY, rnd, R, jit);
  root.add(vegetation, details);

  return { landmark: LUA, root, vegetation, details, colliders, animate: () => {} };
}

type Rng = () => number;
type Range = (a: number, b: number) => number;
type Jit = (hex: number, v?: number) => number;
const slope = (x: number, z: number) => hyp(H(x + 1, z) - H(x - 1, z), H(x, z + 1) - H(x, z - 1)) / 2;
/** Longe do galeão e dos destroços (para nada nascer dentro do casco). */
const nearWreck = (x: number, z: number, r: number) => hyp(x + 15, z - 7) < 8 + r || hyp(x + 21, z + 6) < 8 + r || hyp(x + 24.5, z + 4.5) < 3 + r;

function buildLuaVegetation(groundY: (x: number, z: number) => number, rnd: Rng, R: Range, jit: Jit): THREE.Group {
  const group = new T.Group();
  group.name = 'lua_vegetation';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.9, metalness: 0 });

  const GR = [0x3f9a30, 0x4aa638, 0x358a2b, 0x5cb43e, 0x2f7a27];
  const bushes: Inst[] = [];
  const bushesAt: [number, number][] = [];
  for (let t = 0; bushes.length < LUA_VEG.bushes * 2 && t < 70000; t++) {
    const x = R(-42, 40);
    const z = R(-36, 30);
    const h = H(x, z);
    if (h < 2.1 || slope(x, z) > 1 || rnd() > 0.8 || nearWreck(x, z, 1)) continue;
    if (!spaceOut(bushesAt, x, z, 3.5)) continue;
    const s = R(1.2, 2.4);
    const gy = groundY(x, z);
    bushes.push({ p: [x, gy + s * 0.4, z], s: [s, s * 0.85, s], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
    bushes.push({ p: [x + R(-1, 1), gy + s * 0.95, z + R(-1, 1)], s: [s * 0.65, s * 0.6, s * 0.65], ry: rnd() * 6, c: jit(GR[(rnd() * 5) | 0], 0.12) });
  }
  const bushMesh = instanced(new T.IcosahedronGeometry(1, 0), plain, bushes, false, 'lua_bushes');
  bushMesh.userData.step = 2;
  group.add(bushMesh);

  const tufts: Inst[] = [];
  for (let t = 0; tufts.length < LUA_VEG.tufts && t < 40000; t++) {
    const x = R(-42, 40);
    const z = R(-36, 30);
    const h = H(x, z);
    if (h > 1.3 && h < 2.6 && rnd() > 0.3 && !nearWreck(x, z, 0)) tufts.push({ p: [x, groundY(x, z) + 0.3, z], s: [R(0.6, 1.2), R(0.7, 1.3), R(0.6, 1.2)], ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0x9ab04a : 0x7ea23e, 0.15) });
  }
  group.add(instanced(new T.ConeGeometry(0.4, 1, 5), plain, tufts, false, 'lua_tufts'));

  const palms: Inst[] = [];
  const palmCol: Collider[] = [];
  const palmsAt: [number, number][] = [];
  for (let t = 0; palms.length < LUA_VEG.palms && t < 60000; t++) {
    const x = R(-42, 40);
    const z = R(-36, 30);
    const h = H(x, z);
    if (h < 1.3 || h > 6 || slope(x, z) > 0.8 || rnd() > (h > 2 ? 0.7 : 0.1) || nearWreck(x, z, 1)) continue;
    if (!spaceOut(palmsAt, x, z, 6)) continue;
    const s = R(0.8, 1.4);
    const gy = groundY(x, z);
    palms.push({ p: [x, gy - 0.15, z], s: [s, s, s], ry: rnd() * 6.28, c: jit(0xffffff, 0.25) });
    palmCol.push(cylCollider(x, z, 0.28 * s, gy - 0.5, gy + 4.6 * s));
  }
  const palmMesh = instanced(palmGeometry(), propMaterial(), palms, true, 'lua_palms');
  palmMesh.userData.colliders = palmCol;
  group.add(palmMesh);

  const rocks: Inst[] = [];
  const rockCol: Collider[] = [];
  for (const [cx, cz] of [[17, -34], [30, 24], [-36, -15], [-38, 16]]) {
    for (let i = 0; i < 14; i++) {
      const x = cx + R(-4, 4);
      const z = cz + R(-4, 4);
      const s = R(1, 3.2);
      const y = Math.max(groundY(x, z), 0) + s * 0.1;
      rocks.push({ p: [x, y, z], s: [s, s * 0.8, s], ry: rnd() * 6, c: jit(0x7d7e76, 0.25) });
      rockCol.push(cylCollider(x, z, 0.75 * s, y - s, y + 0.65 * s));
    }
  }
  for (let t = 0; rocks.length < LUA_VEG.rocks && t < 30000; t++) {
    const x = R(-48, 46);
    const z = R(-40, 36);
    const h = H(x, z);
    if (h > -1.2 && h < 0.5 && !nearWreck(x, z, 1)) {
      const s = R(0.5, 1.5);
      rocks.push({ p: [x, 0.05, z], s: [s, s * 0.6, s], ry: rnd() * 6, c: jit(0x8d8e86, 0.2) });
      rockCol.push(cylCollider(x, z, 0.75 * s, -3, 0.05 + 0.5 * s));
    }
  }
  const rockMesh = instanced(new T.DodecahedronGeometry(1, 0), plain, rocks, false, 'lua_rocks');
  rockMesh.userData.colliders = rockCol;
  group.add(rockMesh);
  return group;
}

function buildLuaDetails(groundY: (x: number, z: number) => number, rnd: Rng, R: Range, jit: Jit): THREE.Group {
  const group = new T.Group();
  group.name = 'lua_details';
  const plain = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.95, metalness: 0 });
  const add = (im: THREE.InstancedMesh) => group.add(im);

  // Tábuas do naufrágio espalhadas em volta das duas metades
  const planks: Inst[] = [];
  for (let t = 0; planks.length < LUA_DETAILS.planks && t < 999; t++) {
    const a = R(0, 6.28);
    const r = R(2, 13);
    const [cx, cz] = rnd() < 0.5 ? [-15, 7] : [-21, -6];
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const h = H(x, z);
    if (h < -1.2) continue;
    planks.push({ p: [x, Math.max(h < 0 ? h : groundY(x, z), -0.02) + 0.08, z], s: [R(1, 3.6), 1, 1], ry: rnd() * 6, c: jit(WC[(rnd() * 5) | 0], 0.2) });
  }
  add(instanced(new T.BoxGeometry(1, 0.12, 0.28), plain, planks, false, 'lua_planks'));

  const sand = (n: number, lo: number, hi: number, make: (x: number, z: number, gy: number, h: number) => Inst | null, tries = 8000) => {
    const outL: Inst[] = [];
    for (let t = 0; outL.length < n && t < tries; t++) {
      const x = R(-42, 40);
      const z = R(-36, 30);
      const h = H(x, z);
      if (h > lo && h < hi) {
        const it = make(x, z, groundY(x, z), h);
        if (it) outL.push(it);
      }
    }
    return outL;
  };
  add(instanced(new T.CylinderGeometry(0.2, 0.25, 1, 6).rotateZ(PI / 2), plain, sand(LUA_DETAILS.logs, 0.8, 1.8, (x, z, gy) => ({ p: [x, gy + 0.2, z], s: [R(1.5, 3.6), 1, 1], ry: rnd() * 6, c: jit(0x8b7a60, 0.25) })), false, 'lua_logs'));
  const SH = [0xf2a0b0, 0xf4efe0, 0xf29a4a, 0xd9473a];
  add(instanced(new T.IcosahedronGeometry(1, 0), plain, sand(LUA_DETAILS.shells, 0.7, 1.8, (x, z, gy) => ({ p: [x, gy + 0.1, z], s: [R(0.15, 0.35), R(0.08, 0.2), R(0.15, 0.35)], ry: rnd() * 6, c: jit(SH[(rnd() * 4) | 0], 0.1) })), false, 'lua_shells'));

  // Estrelas-do-mar, algas jogadas e caranguejos na areia
  const star: Inst[] = [];
  const kelp: Inst[] = [];
  const crab: Inst[] = [];
  sand(LUA_DETAILS.beach, 0.6, 1.7, (x, z, gy, h) => {
    const k = rnd();
    if (k < 0.3) star.push({ p: [x, gy + 0.06, z], s: [1, 1, 1], ry: rnd() * 6, c: jit(0xf08a3a, 0.2) });
    else if (k < 0.75 && h < 1.1) kelp.push({ p: [x, gy + 0.04, z], s: [R(0.4, 1.2), 0.04, R(0.1, 0.3)], ry: rnd() * 6, c: jit(0x3c4a2a, 0.3) });
    else if (crab.length < 10) crab.push({ p: [x, gy + 0.12, z], s: [0.3, 0.2, 0.25], ry: rnd() * 6, c: jit(0xd9473a, 0.2) });
    else return null;
    return { p: [0, 0, 0], s: [1, 1, 1], ry: 0, c: 0 };
  }, 12000);
  add(instanced(new T.CylinderGeometry(0.4, 0.4, 0.07, 5), plain, star, false, 'lua_starfish'));
  add(instanced(new T.BoxGeometry(1, 1, 1), plain, kelp, false, 'lua_kelp'));
  add(instanced(new T.IcosahedronGeometry(1, 0), plain, crab, false, 'lua_crabs'));

  const sea = (n: number, lo: number, hi: number, make: (x: number, z: number, h: number) => Inst) => {
    const outL: Inst[] = [];
    for (let t = 0; outL.length < n && t < 30000; t++) {
      const x = R(-48, 46);
      const z = R(-40, 36);
      const h = H(x, z);
      if (h > lo && h < hi) outL.push(make(x, z, h));
    }
    return outL;
  };
  add(instanced(new T.ConeGeometry(0.14, 1.1, 4), plain, sea(LUA_DETAILS.seaweed, -2, -0.2, (x, z, h) => ({ p: [x, h + 0.5, z], s: [1, R(0.7, 1.5), 1], ry: rnd() * 6, c: jit(rnd() > 0.5 ? 0x2f5a2a : 0x3d6f2e, 0.2) })), false, 'lua_seaweed'));
  const coral = new PropBuilder();
  for (let i = 0; i < 6; i++) coral.add(new T.ConeGeometry(0.16, 1, 5), R(-0.4, 0.4), 0.5, R(-0.4, 0.4), 0xffffff, R(-0.5, 0.5), 0, R(-0.5, 0.5));
  const CL = [0xe86a8a, 0xf29a4a, 0xb05ac0, 0xd9473a, 0xf2c14e];
  add(instanced(coral.build(), propMaterial(), sea(LUA_DETAILS.corals, -2.2, -0.3, (x, z, h) => { const s = R(0.9, 1.6); return { p: [x, h, z], s: [s, s, s], ry: rnd() * 6, c: jit(CL[(rnd() * 5) | 0], 0.1) }; }), false, 'lua_corals'));
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = false;
  });
  return group;
}

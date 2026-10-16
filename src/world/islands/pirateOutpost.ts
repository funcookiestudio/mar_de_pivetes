import * as THREE from 'three';
import { hyp } from './islandMath';
import { pathDistance, pirateHeight as H } from './pirateIsland';
import { PropBuilder, propMaterial } from './propMesh';
import { scale, seeded } from './seeded';

const T = THREE;
const PI = Math.PI;

/** Áreas ocupadas por construções (x, z, raio), para a vegetação não nascer dentro delas. */
export type Occupied = [number, number, number][];

/**
 * Construções do posto pirata, portadas do modelo "Ilha Pirata Low Poly": paliçada com torres e portão, casas da vila,
 * barracas, tendas, fogueira, caixotes e barris, cabanas na floresta e na praia (palafitas), torre redonda, forte no
 * platô e a casa do píer. Coordenadas locais da ilha; tudo numa malha só.
 */
export function buildPirateOutpost(): { mesh: THREE.Mesh; fire: THREE.Mesh; occupied: Occupied } {
  const { rnd, R, jit } = seeded(11);
  const out = new PropBuilder();
  const occ: Occupied = [];

  /** Coloca um conjunto montado em coordenadas locais (como `put` do modelo). */
  const put = (b: PropBuilder, x: number, z: number, o: { y?: number; ry?: number; r?: number } = {}) => {
    out.group(b, x, o.y ?? H(x, z) - 0.15, z, o.ry ?? 0);
    if (o.r) occ.push([x, z, o.r]);
  };
  const flag = (b: PropBuilder, x: number, y: number, z: number) =>
    b.cyl(0.07, 0.07, 3.4, 5, x, y + 1.7, z, 0x3b2b1c).box(1.5, 0.95, 0.06, x + 0.8, y + 2.8, z, 0x161616).box(0.34, 0.34, 0.07, x + 0.8, y + 2.85, z, 0xf0f0f0);

  function house(x: number, z: number, w: number, d: number, h: number, rc: number, wc: number, ry: number, o: { lift?: number; chim?: boolean; y?: number } = {}) {
    const L = o.lift ?? 0;
    const b = new PropBuilder()
      .box(w, h, d, 0, h / 2 + L, 0, wc)
      .roof(w + 1, d + 1, h * 0.65, 0, h + L, 0, rc)
      .box(1.1, 1.8, 0.15, 0, 0.9 + L, d / 2, 0x3e2918)
      .box(0.9, 0.8, 0.15, w / 2 - 1, h * 0.62 + L, d / 2, 0x241a12)
      .box(0.9, 0.8, 0.15, -w / 2 + 1, h * 0.62 + L, d / 2, 0x241a12)
      .box(0.15, 0.8, 0.9, w / 2, h * 0.62 + L, 0, 0x241a12);
    if (L) {
      b.box(w + 1, 0.25, d + 1, 0, L - 0.1, 0, 0x6b4d2d).box(2, 0.2, 2.4, 0, L - 0.1, d / 2 + 1.4, 0x7a5a36);
      for (const a of [-1, 1]) for (const c of [-1, 1]) b.cyl(0.2, 0.24, L + 2.6, 5, (a * w) / 2, (L - 2.6) / 2, (c * d) / 2, 0x4f3822);
    }
    if (o.chim) b.box(0.8, h * 0.5, 0.8, w / 4, h + L + h * 0.15, -d / 4, 0x8a8478);
    put(b, x, z, { ry, r: Math.max(w, d) / 2 + 1.2, y: o.y ?? (L ? Math.max(H(x, z), 0.3) : undefined) });
  }
  const tent = (x: number, z: number, c: number) =>
    put(new PropBuilder().cyl(0, 1.7, 2.3, 4, 0, 1.15, 0, c, PI / 4).box(0.8, 1.2, 0.1, 0, 0.6, 0.95, 0x2a2118), x, z);
  function stall(x: number, z: number, c: number, ry: number) {
    const b = new PropBuilder()
      .box(2.4, 0.9, 1.1, 0, 0.45, 0, 0x6a4c2c)
      .box(2.8, 0.12, 1.4, 0, 0.95, 0, 0x8b6a43)
      .roof(3.2, 2.4, 0.6, 0, 2.6, 0, c)
      .box(0.4, 0.3, 0.4, -0.7, 1.15, 0, 0xc7b28a)
      .box(0.4, 0.3, 0.4, 0.2, 1.15, 0.1, 0xb5412f)
      .box(0.3, 0.3, 0.3, 0.8, 1.15, -0.1, 0xd9a441);
    for (const a of [-1, 1]) for (const e of [-1, 1]) b.cyl(0.07, 0.07, 2.6, 5, a * 1.4, 1.3, e * 0.9, 0x5b4128);
    put(b, x, z, { ry });
  }
  function tower(x: number, z: number) {
    const b = new PropBuilder();
    for (const a of [-1, 1]) for (const c of [-1, 1]) b.cyl(0.22, 0.28, 5.3, 5, a * 1.1, 2.6, c * 1.1, 0x5b4128);
    b.box(3.1, 0.3, 3.1, 0, 5.3, 0, 0x6d4d2e);
    for (const a of [-1, 1]) {
      b.box(3.1, 0.7, 0.15, 0, 5.9, a * 1.5, 0x6d4d2e).box(0.15, 0.7, 3.1, a * 1.5, 5.9, 0, 0x6d4d2e);
      for (const c of [-1, 1]) b.cyl(0.1, 0.1, 1.9, 4, a * 1.4, 6.4, c * 1.4, 0x5b4128);
    }
    b.cyl(0, 2.5, 1.9, 4, 0, 8.3, 0, 0x8a5a32, PI / 4);
    flag(b, 1.2, 7.3, -1.2);
    put(b, x, z, { r: 2.6 });
  }
  const crate = (x: number, y: number, z: number, s = 1) =>
    out.add(new T.BoxGeometry(1, 1, 1), x, y + 0.45 * s, z, jit(0x9a7648, 0.25), 0, rnd() * 3, 0, 0.9 * s, 0.9 * s, 0.9 * s);
  const barrel = (x: number, y: number, z: number) =>
    out.add(new T.CylinderGeometry(0.5, 0.5, 1, 8), x, y + 0.5, z, jit(0x6b4a2c, 0.2), 0, 0, 0, 0.8, 1, 0.8);

  // ---------- vila e paliçada ----------
  const PP: [number, number][] = [[-2.8, 13], [-9, 13], [-14, 7], [-15.5, 0], [-13, -7], [-6, -9.5], [0, -10], [6, -9.5], [13, -7], [15.5, 0], [14, 7], [9, 13], [2.8, 13]];
  for (let i = 0; i < PP.length - 1; i++) {
    const [a, b] = PP[i];
    const [c, d] = PP[i + 1];
    const n = Math.ceil(hyp(c - a, d - b) / 0.8);
    for (let j = 0; j <= n; j++) {
      const x = a + ((c - a) * j) / n;
      const z = b + ((d - b) * j) / n;
      const y = H(x, z) - 0.2;
      const sy = R(0.85, 1.15);
      const ry = rnd() * 3;
      const k = 1 + (rnd() - 0.5) * 0.3; // mesma variação de tom para o tronco e a ponta
      out.add(new T.BoxGeometry(0.75, 3.6, 0.75), x, y + 1.8 * sy, z, scale(0x7a5733, k), 0, ry, 0, 1, sy, 1);
      out.add(new T.ConeGeometry(0.53, 0.9, 4), x, y + 4.05 * sy, z, scale(0x5f4125, k), 0, ry + PI / 4, 0, 1, sy, 1);
    }
  }
  for (const [x, z] of [[-2.8, 13], [2.8, 13], [-13, -7], [13, -7], [15.5, 1]]) tower(x, z);
  put(new PropBuilder().box(4.6, 0.45, 0.6, 0, 4.6, 0, 0x5b4128), 0, 13, { y: H(0, 13) });
  house(0, -5, 9, 6, 3.8, 0x8d6b3c, 0x5c4229, 0, { chim: true });
  house(-10.5, -3, 5, 4, 2.8, 0x7b5a34, 0x5a4028, 0.5);
  house(10.5, -2.5, 5.5, 4, 3, 0x6a4c2c, 0x4c3722, -0.4, { chim: true });
  house(-11, 6, 4.5, 4, 2.6, 0x8a6a3a, 0x5e452a, PI / 2);
  house(11, 7, 4.5, 4, 2.6, 0x7a5a36, 0x57402a, -PI / 2);
  house(-6.5, -8, 3, 3, 2.2, 0x6b5a46, 0x59422a, 0);
  tent(-5, 3, 0xd8c9a0);
  tent(-3, 6.5, 0xc9b98c);
  tent(4.5, 4, 0xd8c9a0);
  stall(-7, 0.5, 0xb5412f, PI / 2);
  stall(7, 1, 0x2f6aa8, -PI / 2);
  stall(1.5, 9, 0xd9902f, 0);
  stall(-6.5, 9.5, 0x3d8a4a, 0);

  // fogueira: pedras e lenha (a chama é uma malha à parte, animada)
  {
    const b = new PropBuilder();
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785;
      b.box(0.5, 0.35, 0.5, Math.cos(a), 0.18, Math.sin(a), 0x8d8e86, i);
    }
    b.box(1.4, 0.2, 0.25, 0, 0.3, 0, 0x4a2f1a, 0.5).box(1.4, 0.2, 0.25, 0, 0.3, 0, 0x3a2414, -0.5);
    put(b, 0, 3);
  }
  for (let i = 0; i < 16; i++) {
    const a = R(0, 6.28);
    const r = R(9.5, 12.5);
    const x = Math.cos(a) * r;
    const z = 2 + Math.sin(a) * r * 0.9;
    if (z > 9 && Math.abs(x) < 5) continue;
    const y = H(x, z);
    crate(x, y, z);
    crate(x + 1, y, z + 0.3, 0.8);
    crate(x + 0.4, y + 0.9, z, 0.7);
    barrel(x - 1, y, z + 0.4);
  }

  // ---------- cabanas na floresta, palafitas da praia, casa grande e torre redonda ----------
  house(-12.5, -16, 3.6, 3, 2.3, 0x7a5a36, 0x5a4028, 0.3);
  house(16, -17, 3.6, 3, 2.3, 0x6a4c2c, 0x4c3722, -0.5);
  house(-27, 6, 3.8, 3.2, 2.4, 0x8a6a3a, 0x5e452a, 1.2);
  house(24, -5, 3.6, 3, 2.3, 0x7a5a36, 0x57402a, -1);
  house(24, 13, 4.2, 3.6, 2.4, 0x8a6a3a, 0x6b4a2c, -0.6, { lift: 1.1 });
  house(30, 10, 4.2, 3.6, 2.4, 0x7a5a36, 0x5a4028, -0.9, { lift: 1.1 });
  house(36, 7, 4.4, 3.6, 2.5, 0x6a4c2c, 0x4c3722, -1.1, { lift: 1.1 });
  house(21, 19, 4, 3.4, 2.4, 0x8a6a3a, 0x5e452a, -0.2, { lift: 1.1 });
  house(-17, 20, 6, 4.5, 3, 0x6b5a46, 0x59422a, 0.4);
  {
    const b = new PropBuilder()
      .cyl(2, 2.4, 5, 6, 0, 2.5, 0, 0x8b8576)
      .cyl(2.4, 2.4, 0.5, 6, 0, 5.2, 0, 0x7a7466)
      .cyl(0, 2.7, 2, 6, 0, 6.5, 0, 0x7a4a2b)
      .box(1, 1.6, 0.2, 0, 0.8, 2.1, 0x3e2918);
    flag(b, 1.6, 7, 0);
    put(b, -28, 14, { r: 3.5 });
  }

  // ---------- forte no platô ----------
  {
    const st = 0x9b9484;
    const b = new PropBuilder()
      .box(10, 3.4, 1.2, 0, 1.7, -5, st)
      .box(1.2, 3.4, 10, 5, 1.7, 0, st)
      .box(1.2, 3.4, 10, -5, 1.7, 0, st)
      .box(3.8, 3.4, 1.2, -3.1, 1.7, 5, st)
      .box(3.8, 3.4, 1.2, 3.1, 1.7, 5, st);
    for (const t of [-4.2, -2.5, -0.8, 0.8, 2.5, 4.2]) {
      b.box(0.9, 0.8, 0.9, t, 3.8, -5, st).box(0.9, 0.8, 0.9, 5, 3.8, t, st).box(0.9, 0.8, 0.9, -5, 3.8, t, st);
      if (Math.abs(t) > 1.9) b.box(0.9, 0.8, 0.9, t, 3.8, 5, st);
    }
    for (const a of [-1, 1]) for (const c of [-1, 1]) b.cyl(1.5, 1.7, 5, 7, a * 5, 2.5, c * 5, 0xa8a090).cyl(1.8, 1.8, 0.5, 7, a * 5, 5.2, c * 5, 0x8b8576);
    b.box(4, 4, 4, 0, 2, -1.5, 0xa8a090).box(4.6, 0.4, 4.6, 0, 4.2, -1.5, 0x7a7466).roof(4.6, 4.6, 1.4, 0, 4.4, -1.5, 0x8a4a2b);
    flag(b, 2, 4.4, -3.2);
    b.box(2.2, 2.6, 0.3, 0, 1.3, 5.2, 0x3e2918);
    put(b, 30, -22, { y: 9.3, r: 8 });
  }

  // ---------- casa do píer e carga no cais ----------
  house(-11.5, 26.5, 3.6, 3.2, 2.3, 0x7a5a36, 0x6a4a2c, 0, { y: 0.9 });
  for (const [x, z] of [[-8, 26], [-6.8, 25.5], [-2, 27], [0, 25.6], [5, 26.4], [8, 25.8], [-11, 31], [3, 32], [10, 35], [-4, 36]]) {
    // No dedo leste (onde o navio atraca) a carga fica do lado de dentro, longe do casco.
    const side = x >= 10 ? -1 : 1;
    crate(x, 0.9, z);
    if (rnd() > 0.4) crate(x + side * 0.9, 0.9, z + 0.2, 0.8);
    barrel(x + side * 1.5, 0.9, z - 0.4);
  }

  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'pirate_outpost';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Chama da fogueira (anima em `animateFire`)
  const fire = new T.Mesh(new T.ConeGeometry(0.5, 1.4, 5), new T.MeshBasicMaterial({ color: 0xff8a2a }));
  fire.name = 'pirate_campfire';
  fire.position.set(0, H(0, 3) + 0.9, 3);

  // Praça e trilhas também ficam livres de vegetação
  occ.push([0, 2, 17]);
  return { mesh, fire, occupied: occ };
}

/** A vegetação não nasce sobre construções, na praça nem nas trilhas. */
export function isFree(occ: Occupied, x: number, z: number, r: number): boolean {
  if (pathDistance(x, z) < r + 0.8) return false;
  for (const [ox, oz, or] of occ) if (hyp(x - ox, z - oz) < or + r) return false;
  return true;
}

/** Chama tremulando (t em segundos). */
export function animateFire(fire: THREE.Mesh, t: number): void {
  fire.scale.y = 1 + 0.25 * Math.sin(t * 13);
}

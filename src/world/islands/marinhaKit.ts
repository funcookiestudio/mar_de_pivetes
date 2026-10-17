import * as THREE from 'three';
import { PropBuilder } from './propMesh';
import { scale } from './seeded';

const T = THREE;
export const PI = Math.PI;

/** Cores do Posto da Marinha (pedra clara, madeira, palha, azul da bandeira). */
export const C = {
  stone: 0xa39c8d,
  stoneDark: 0x7e776a,
  stoneLight: 0xb5ae9f,
  cornice: 0xbcb5a6,
  wood: 0x7a5232,
  woodDark: 0x4e3320,
  woodLight: 0x94703f,
  plank: 0x8b6a43,
  thatch: 0xd2a94a,
  thatchDark: 0xb8903e,
  cream: 0xd9c9a0,
  navy: 0x1f3f8f,
  navyDark: 0x16306e,
  gold: 0xe0b240,
  white: 0xefece2,
  black: 0x1d1d20,
  iron: 0x2a2d33,
  red: 0xb8452c,
  awningBlue: 0x3a78c8,
  skin: 0xd9a77e,
};

export type Occupied = [number, number, number][];
export type Ground = (x: number, z: number) => number;
export type Rng = () => number;
export type Range = (a: number, b: number) => number;
export type Jit = (hex: number, v?: number) => number;

/** Tudo que as peças da ilha compartilham ao serem montadas. */
export interface Ctx {
  out: PropBuilder;
  occ: Occupied;
  groundY: Ground;
  rnd: Rng;
  R: Range;
  jit: Jit;
}

/** Chão local de uma peça em (x, z) girada `ry` (mesma regra de `PropBuilder.group`). */
export const localGround = (g: Ground, x: number, z: number, ry: number): Ground => {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return (lx, lz) => g(x + lx * c + lz * s, z - lx * s + lz * c);
};

/** Giro (ry) para que o x local acompanhe o vetor (dx, dz) do mundo; o +z local aponta para a direita dele (sul, ao longo da muralha). */
export const alongRy = (dx: number, dz: number) => Math.atan2(-dz, dx);

/** Giro para o +z local apontar para (dx, dz). */
export const facingRy = (dx: number, dz: number) => Math.atan2(dx, dz);

/** Ameias ao longo do x local, no lado z = `zOff`, de `x0` a `x1`; `gaps` (centros) deixam um vão (canhão). */
export function merlons(b: PropBuilder, x0: number, x1: number, y: number, zOff: number, color: number, gaps: number[] = [], w = 1.0, h = 1.1, d = 0.9, step = 1.7): void {
  const n = Math.max(1, Math.floor((x1 - x0) / step));
  const s = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + s * (i + 0.5);
    if (gaps.some((g) => Math.abs(g - x) < 0.9)) continue;
    b.box(w, h, d, x, y + h / 2, zOff, i % 2 ? color : scale(color, 0.94));
  }
}

/** Posição de uma ameia-vão: centros dos vãos entre as ameias, no mesmo passo de `merlons`. */
export function merlonGaps(x0: number, x1: number, step = 1.7): number[] {
  const n = Math.max(1, Math.floor((x1 - x0) / step));
  const s = (x1 - x0) / n;
  return Array.from({ length: n - 1 }, (_, i) => x0 + s * (i + 1));
}

/** Estaca de paliçada: tronco com ponta. */
export function stake(b: PropBuilder, x: number, y0: number, z: number, h: number, color: number, r = 0.2): void {
  b.cyl(r, r * 1.05, h, 5, x, y0 + h / 2, z, color);
  b.add(new T.ConeGeometry(r, 0.55, 5), x, y0 + h + 0.27, z, scale(color, 1.1));
}

/**
 * Paliçada ao longo de uma polilinha: estacas de alturas variadas, com travessas; colisor contínuo fino.
 * `base` dá o y do pé de cada estaca (chão ou fundo do mar).
 */
export function palisade(c: Ctx, pts: [number, number][], base: (x: number, z: number) => number, h = 3.2, wet = false): void {
  const { out, R, jit } = c;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(L / 0.5));
    const ang = Math.atan2(bx - ax, bz - az);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      const y0 = wet ? -3.4 : base(x, z) - 0.4;
      const top = wet ? 1.6 + h : base(x, z) + h;
      stake(out, x + R(-0.04, 0.04), y0, z + R(-0.04, 0.04), top - y0 - R(0, 0.5), jit(C.wood, 0.25));
    }
    // Travessas
    for (const dy of [0.7, 2.0]) {
      const yy = wet ? 0.2 + dy : base((ax + bx) / 2, (az + bz) / 2) + dy;
      out.box(0.1, 0.16, L, (ax + bx) / 2, yy, (az + bz) / 2, C.woodDark, ang);
    }
    out.collideBox(0.5, wet ? 5 : h + 1, L, (ax + bx) / 2, wet ? 0.5 : base((ax + bx) / 2, (az + bz) / 2) + h / 2, (az + bz) / 2, ang);
  }
}

/** Barril e caixote para o cais e o pátio. */
export function barrel(b: PropBuilder, x: number, y: number, z: number, color = 0x6b4a2c): void {
  b.solidCyl(0.32, 0.32, 0.8, 8, x, y + 0.4, z, color).cyl(0.34, 0.34, 0.05, 8, x, y + 0.55, z, C.iron).cyl(0.34, 0.34, 0.05, 8, x, y + 0.2, z, C.iron);
}
export function crate(b: PropBuilder, x: number, y: number, z: number, s: number, color: number, ry = 0): void {
  b.solidBox(s, s, s, x, y + s / 2, z, color, ry).box(s + 0.03, s * 0.12, s * 0.12, x, y + s / 2, z, scale(color, 0.7), ry);
}

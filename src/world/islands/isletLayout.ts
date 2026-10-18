import { GROUND } from './palette';

/**
 * Ilhotas: pequenas ilhas de areia espalhadas pelo mar, só com relevo, algumas palmeiras e pedras (sem construções,
 * fora da bússola, do spawn e dos teleportes). Posições fixas e iguais no jogo e no servidor; a tabela sai de
 * `bun scripts/isletGen.ts` (semente fixa: ≥ 900 m do centro das 6 ilhas e entre si, folga da emenda do mundo).
 */
export interface IsletDef {
  /** Centro no mundo (canônico). */
  x: number;
  z: number;
  /** Raio médio da costa (m). */
  r: number;
  /** Altura do pico (m). */
  peak: number;
  palms: number;
  rocks: number;
  seed: number;
}

export const ISLET_DEFS: readonly IsletDef[] = [
  { x: 384, z: 2592, r: 35, peak: 5.1, palms: 3, rocks: 6, seed: 100 },
  { x: -1136, z: -2008, r: 29, peak: 5.4, palms: 2, rocks: 2, seed: 137 },
  { x: -1888, z: 560, r: 43, peak: 5.6, palms: 3, rocks: 2, seed: 174 },
  { x: -1792, z: 1856, r: 49, peak: 5.7, palms: 2, rocks: 2, seed: 211 },
  { x: 2744, z: -2104, r: 46, peak: 3.8, palms: 4, rocks: 5, seed: 248 },
  { x: 552, z: -2208, r: 28, peak: 3, palms: 4, rocks: 4, seed: 285 },
  { x: -2504, z: -824, r: 37, peak: 3.5, palms: 2, rocks: 3, seed: 322 },
  { x: -3048, z: 1664, r: 37, peak: 3.3, palms: 3, rocks: 2, seed: 359 },
  { x: 1568, z: -1224, r: 29, peak: 4.5, palms: 5, rocks: 2, seed: 396 },
];

/** Teto da altura (m) de qualquer ilhota (pico máx. 6, com folga). */
export const ISLET_MAX_Y = 7;
/** Alcance (m) além do qual a ilhota não influencia nada, em múltiplos do raio. */
export const ISLET_REACH_K = 2.5;

/** Raio de costa normalizado (1 = linha da costa), com a costa torta por 2 harmônicos. */
export function isletShore(d: IsletDef, lx: number, lz: number): number {
  const th = Math.atan2(lz, lx);
  const s = d.seed * 0.1;
  const wob = 1 + 0.12 * Math.sin(3 * th + s) + 0.06 * Math.sin(5 * th + 2 * s);
  return Math.hypot(lx, lz) / (d.r * wob);
}

/** Cúpula de areia até a costa e fundo raso que desce para o mar. */
export function isletHeight(d: IsletDef, lx: number, lz: number): number {
  const r = isletShore(d, lx, lz);
  return r < 1 ? d.peak * (1 - r * r) : -(r - 1) * 16;
}

/** Areia na beira, grama no alto. */
export function isletGround(_d: IsletDef, _lx: number, _lz: number, h: number): number {
  return h < 1.6 ? GROUND.sand : GROUND.grass;
}

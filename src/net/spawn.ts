import { wrapDelta } from '../core/torus';

/**
 * Onde cada jogador nasce: na própria vaga do píer do lado escolhido (Pirata no posto pirata, Marinha no cais da
 * Marinha), com o personagem de pé no dedo ao lado do navio. A sala dá a cada um uma vaga do lado (`PlayerInfo.berth`,
 * a primeira livre ao entrar); se já há um navio parado nela, vale a próxima livre do mesmo lado.
 */

/** Uma vaga do píer: posição do navio (m) e rumo (rad). */
export interface BerthSpot {
  x: number;
  z: number;
  heading: number;
}

/** Uma vaga está tomada se há navio a menos disto (m) dela (as vizinhas ficam a 10 m). */
export const BERTH_GAP = 5;

/**
 * Índice da vaga onde o navio nasce: a própria (`own`), ou a próxima livre do mesmo píer (nenhum navio de `occupied`
 * a menos de `BERTH_GAP`), dando a volta. Com o píer todo tomado, fica a própria.
 */
export function pickBerth(berths: readonly BerthSpot[], own: number, occupied: readonly { x: number; z: number }[]): number {
  const n = berths.length;
  if (!n) return -1;
  const first = ((Math.floor(own) % n) + n) % n;
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    const b = berths[i];
    if (!occupied.some((o) => Math.hypot(wrapDelta(b.x, o.x), wrapDelta(b.z, o.z)) < BERTH_GAP)) return i;
  }
  return first;
}

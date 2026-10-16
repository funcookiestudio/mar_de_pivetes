import type { buildBase } from './base';
import type { buildHull } from './hull';
import { CABIN } from './cabin';

/** Vão do alçapão do porão no convés principal (alinhado às faixas de tábuas: z de -1,44 a -0,48). */
export const HATCH = { x: 0.5, z0: -1.44, z1: -0.48 };

/** Conveses de tábuas: principal (com o alçapão do porão), piso da cabine e tombadilho elevado. */
export function buildDecks(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull>) {
  const { B, Bd, N, S, Z, hx } = c;

  /**
   * Convés de tábuas à altura y entre as estações i0 e i1. Cada estação vira 5 faixas de 0,24 m ao longo do navio;
   * as faixas dentro de `hole` ficam sem as tábuas do meio (|x| < hole.x), abrindo o vão.
   */
  const deck = (y: number, i0: number, i1: number, hole?: typeof HATCH) => {
    const D = Bd();
    const n = 8;
    const sub = 5;
    const h = (j: number) => hx(j, Math.max(0, Math.min(1, (y - B[j]) / (S[j] - B[j])))) * 0.985;
    const hAt = (z: number) => {
      const f = (z + 6) / 1.2;
      const i = Math.max(0, Math.min(N - 1, Math.floor(f)));
      const t = f - i;
      return h(i) * (1 - t) + h(i + 1) * t;
    };
    const plank = (m: number, i: number) => [m % 2 ? '#c99b60' : '#b98a52', ((i + m) % 3) * 0.015] as const;
    for (let i = i0; i < i1; i++) {
      for (let r = 0; r < sub; r++) {
        const za = Z(i) + (1.2 * r) / sub;
        const zb = za + 1.2 / sub;
        const a = hAt(za);
        const b = hAt(zb);
        const cut = hole && za >= hole.z0 - 1e-6 && zb <= hole.z1 + 1e-6;
        if (!cut) {
          for (let m = 0; m < n; m++) {
            const f = -1 + (2 * m) / n;
            const g = -1 + (2 * (m + 1)) / n;
            const [col, l] = plank(m, i);
            D.q([a * f, y, za], [b * f, y, zb], [b * g, y, zb], [a * g, y, za], col, l);
          }
          continue;
        }
        // Faixa do alçapão: só as tábuas de fora do vão, três de cada lado
        for (const s of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            const u0 = k / 3;
            const u1 = (k + 1) / 3;
            const xa0 = s * (hole.x + (a - hole.x) * u0);
            const xa1 = s * (hole.x + (a - hole.x) * u1);
            const xb0 = s * (hole.x + (b - hole.x) * u0);
            const xb1 = s * (hole.x + (b - hole.x) * u1);
            const [col, l] = plank(k + (s > 0 ? 5 : 0), i);
            D.q([xa0, y, za], [xb0, y, zb], [xb1, y, zb], [xa1, y, za], col, l);
          }
        }
      }
    }
    D.mesh();
  };

  const QD_Y = 2.55; // Altura do convés superior (tombadilho) 15% mais alta, ampliando a cabine

  // Convés principal (da cabine à proa, com o alçapão do porão), piso rebaixado da cabine e tombadilho na popa
  deck(0.35, 3, N, HATCH);
  deck(CABIN.floor, 0, 3);
  deck(QD_Y, 0, 3);

  return { QD_Y };
}

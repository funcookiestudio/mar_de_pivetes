import type { buildBase } from './base';
import type { buildHull } from './hull';

/** Conveses de tábuas: principal e tombadilho elevado. */
export function buildDecks(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull>) {
  const { B, Bd, N, S, Z, hx } = c;

  /* Conveses de tábuas: convés principal e tombadilho elevado */
  const deck = (y: number, i0: number, i1: number) => {
    const D = Bd(), n = 8;
    const h = (j: number) => hx(j, Math.max(0, Math.min(1, (y - B[j]) / (S[j] - B[j])))) * 0.985;
    for (let i = i0; i < i1; i++) {
      for (let m = 0; m < n; m++) {
        const f = -1 + (2 * m) / n, g = -1 + (2 * (m + 1)) / n, a = h(i), b = h(i + 1);
        D.q(
          [a * f, y, Z(i)],
          [b * f, y, Z(i + 1)],
          [b * g, y, Z(i + 1)],
          [a * g, y, Z(i)],
          m % 2 ? '#c99b60' : '#b98a52',
          ((i + m) % 3) * 0.015
        );
      }
    }
    D.mesh();
  };

  const QD_Y = 2.55; // Altura do convés superior (tombadilho) 15% mais alta, ampliando a cabine

  // Convés principal (todo o comprimento) e tombadilho elevado na popa
  deck(0.35, 0, N);
  deck(QD_Y, 0, 3);

  return { QD_Y };
}

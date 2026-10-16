import * as THREE from 'three';
import type { buildBase } from './base';

const T = THREE;

/** Meia boca do casco na amurada em cada estação (z = -6 + 1,2·i, da popa à proa). */
export const HULL_W = [1.95, 2.47, 2.73, 2.86, 2.86, 2.73, 2.40, 1.82, 1.17, 0.52, 0];
/** Altura da quilha (fundo do casco) em cada estação. */
export const HULL_B = [-1.04, -1.43, -1.69, -1.755, -1.755, -1.69, -1.56, -1.3, -0.91, -0.39, 0.13];
/**
 * Altura das laterais (borda/amurada) em cada estação: tombadilho elevado (i <= 3) com convés a y = 2,55 e amurada a
 * ~3,30-3,45 m; convés principal (i > 3) a y = 0,35 m.
 */
export const HULL_S = [3.45, 3.40, 3.35, 3.30, 1.106, 0.9695, 0.9695, 1.197, 1.47, 1.743, 2.016];

/** Casco: estações, laterais, quilha e forro. */
export function buildHull(c: ReturnType<typeof buildBase>) {
  const { add, dark, rope, vc } = c;

  /* Casco: estações ao longo do comprimento (popa -> proa) */
  const N = 10, K = 6;
  const W = HULL_W;
  const B = HULL_B;
  const S = HULL_S;

  const Z = (i: number) => -6 + 1.2 * i;
  const hx = (i: number, u: number) => W[i] * (0.2 + 0.8 * Math.pow(u, 0.6));
  const hy = (i: number, u: number) => B[i] + (S[i] - B[i]) * u;
  const L = (a: number[], z: number) => {
    const f = (z + 6) / 1.2, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    return a[i] * (1 - t) + a[i + 1] * t;
  };
  const edge = (z: number, y: number) => {
    const u = Math.max(0, Math.min(1, (y - L(B, z)) / (L(S, z) - L(B, z))));
    return L(W, z) * (0.2 + 0.8 * Math.pow(u, 0.6));
  };

  const Bd = () => {
    const p: number[] = [], c: number[] = [];
    return {
      q(a: number[], b: number[], d: number[], e: number[], col: string, l = 0) {
        const k = new T.Color(col).offsetHSL(0, 0, l);
        [a, b, d, a, d, e].forEach((v) => {
          p.push(...v);
          c.push(k.r, k.g, k.b);
        });
      },
      mesh() {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
        g.computeVertexNormals();
        return add(g, vc);
      }
    };
  };

  const HullBuilder = Bd();
  const bc = ['#7a4a28', '#8d5a33', '#7a4a28', '#8d5a33', '#a63530', '#3f2616'];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < K; k++) {
      for (const s of [1, -1]) {
        const a = k / K, b = (k + 1) / K;
        HullBuilder.q(
          [s * hx(i, a), hy(i, a), Z(i)],
          [s * hx(i + 1, a), hy(i + 1, a), Z(i + 1)],
          [s * hx(i + 1, b), hy(i + 1, b), Z(i + 1)],
          [s * hx(i, b), hy(i, b), Z(i)],
          bc[k],
          ((i + k) % 3) * 0.012
        );
      }
    }
  }

  for (let i = 0; i < N; i++) {
    HullBuilder.q(
      [-hx(i, 0), B[i], Z(i)],
      [hx(i, 0), B[i], Z(i)],
      [hx(i + 1, 0), B[i + 1], Z(i + 1)],
      [-hx(i + 1, 0), B[i + 1], Z(i + 1)],
      '#33200f'
    );
  }

  for (let k = 0; k < K; k++) {
    const a = k / K, b = (k + 1) / K;
    HullBuilder.q(
      [-hx(0, a), hy(0, a), -6],
      [hx(0, a), hy(0, a), -6],
      [hx(0, b), hy(0, b), -6],
      [-hx(0, b), hy(0, b), -6],
      k === 4 ? '#a63530' : '#654023',
      (k % 2) * 0.02
    );
  }
  HullBuilder.mesh();

  for (const s of [1, -1]) {
    for (let i = 0; i < N; i++) {
      rope([s * hx(i, 1), S[i] + 0.03, Z(i)], [s * hx(i + 1, 1), S[i + 1] + 0.03, Z(i + 1)], 0.07, dark);
    }
  }
  rope([-hx(0, 1), S[0] + 0.03, -6], [hx(0, 1), S[0] + 0.03, -6], 0.07, dark);

  return { B, Bd, L, N, S, W, Z, edge, hx };
}

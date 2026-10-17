import * as THREE from 'three';
import { boxCollider, cylCollider, type Collider } from './colliders';
import { hyp, nz, ss } from './islandMath';
import { HUB, RIBS, sampleTentacle, SKULL, TENTACLES } from './krakenIsland';
import { PropBuilder } from './propMesh';

const T = THREE;
const PI = Math.PI;

type Ground = (x: number, z: number) => number;
type Rng = () => number;
type V3 = [number, number, number];

/** Cores do osso: seco ao sol, encardido perto do chão, rachado, por dentro da caveira e coberto de alga no mar. */
export const BONE = { dry: 0xf1e7cf, joint: 0xd3c5a4, sucker: 0xc4b089, grime: 0xa8915f, crack: 0x5e5040, inner: 0x9b8a69, rim: 0xd2c6a8, algae: 0x6c7b4e, beak: 0x2e2620 };

/** Mistura duas cores hex. */
export function mix(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Caixa (giro em y) que cobre os pontos, alinhada à direção horizontal (ux, uz). */
export function boxAround(pts: V3[], ux: number, uz: number): Collider {
  const l = hyp(ux, uz) || 1;
  ux /= l;
  uz /= l;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y, z] of pts) {
    const pu = x * ux + z * uz;
    const pv = -x * uz + z * ux;
    u0 = Math.min(u0, pu);
    u1 = Math.max(u1, pu);
    v0 = Math.min(v0, pv);
    v1 = Math.max(v1, pv);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  return boxCollider(cu * ux - cv * uz, cu * uz + cv * ux, u1 - u0, v1 - v0, Math.atan2(-uz, ux), y0, y1);
}

// ---------------------------------------------------------------------------------------------------------------
// Caveira do manto
// ---------------------------------------------------------------------------------------------------------------

const NU = 52;
/** Divisões da volta inteira da seção (de −π/2, embaixo, a 3π/2; 0 = leste, π/2 = topo). */
const NA = 84;
const AS = -PI / 2;
/** No focinho (u < `MOUTH_U`) a casca só vai de A0 a A1 por cima: o arco de baixo é a boca, a entrada. */
const A0 = -0.75;
const A1 = PI + 0.75;
const MOUTH_U = 0.16;
/** Órbitas dos olhos em (u, ângulo) e os semieixos do furo. */
export const EYES: [number, number][] = [[0.2, 0.98], [0.2, PI - 0.98]];
const EYE_U = 0.062;
const EYE_A = 0.26;
const eyeD = (u: number, a: number, e: [number, number]) => hyp((u - e[0]) / EYE_U, (a - e[1]) / EYE_A);
/** Espessura da casca (fração do raio). */
const SHELL = 0.935;

/** Raio da seção do manto em u (0 = focinho, ao sul; 1 = ponta do manto, ao norte). */
export function skullProfile(u: number): number {
  const { rm } = SKULL;
  if (u < 0.42) return rm * Math.sqrt(Math.max(0, 1 - ((0.42 - u) / 0.42) ** 2));
  return rm * (1 - ((u - 0.42) / 0.58) ** 1.5);
}

/** Ponto da casca (local da ilha) em (u, a); k = 1 por fora, `SHELL` por dentro. */
export function skullPoint(u: number, a: number, k: number): V3 {
  let r = skullProfile(u);
  let bump = 0;
  for (const e of EYES) bump += 0.085 * Math.exp(-(((eyeD(u, a, e) - 1.32) / 0.34) ** 2));
  // Sobrancelhas em volta das órbitas, sulcos ao longo do manto e ondulação do osso
  r *= 1 + bump + 0.03 * Math.sin(a * 10) * ss(0.25, 0.6, u) + 0.018 * nz(u * 31, a * 7);
  r *= k;
  return [SKULL.x + r * Math.cos(a), axisY(u) + r * Math.sin(a) * 0.9, SKULL.z + SKULL.front - u * SKULL.len];
}

/** Altura do eixo: o focinho suspenso, e da metade para trás o manto deitado, a ponta enterrada na areia. */
const axisY = (u: number) => SKULL.y + (u <= 0.42 ? SKULL.axis : Math.min(SKULL.axis, 0.9 * skullProfile(u) - 0.25));

/** Eixo do manto em u (para orientar as faces). */
const skullAxis = (u: number): V3 => [SKULL.x, axisY(u), SKULL.z + SKULL.front - u * SKULL.len];

class Tris {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private readonly c = new T.Color();
  /** Triângulo com a face virada para `n`. */
  tri(a: V3, b: V3, c: V3, n: V3, color: number): void {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    this.pos.push(...a, ...(flip ? c : b), ...(flip ? b : c));
    this.c.setHex(color);
    for (let i = 0; i < 3; i++) this.col.push(this.c.r, this.c.g, this.c.b);
  }
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, color: number): void {
    this.tri(a, b, c, n, color);
    this.tri(a, c, d, n, color);
  }
  geometry(): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const avg = (...p: V3[]): V3 => {
  const o: V3 = [0, 0, 0];
  for (const q of p) for (let k = 0; k < 3; k++) o[k] += q[k] / p.length;
  return o;
};

/**
 * Caveira do manto: casca grossa (por fora e por dentro, emendadas por bordas em todo furo, sem frestas) com as duas
 * órbitas vazadas, sobrancelhas, sulcos e rachaduras; o focinho fica suspenso e a boca por baixo dele é a entrada.
 * Por dentro dá para andar: as paredes perto do chão são colisores, o resto é alto demais para tocar. Na ponta do
 * manto, as duas barbatanas de raios de osso.
 */
export function buildSkull(rnd: Rng): PropBuilder {
  const b = new PropBuilder();
  const tr = new Tris();
  const cu = (i: number) => (i + 0.5) / NU;
  const ca = (j: number) => AS + (2 * PI * (j + 0.5)) / NA;
  const wrap = (j: number) => ((j % NA) + NA) % NA;
  const eyeHole = (i: number, j: number) => EYES.some((e) => eyeD(cu(i), ca(wrap(j)), e) < 1);
  const mouth = (i: number, j: number) => {
    const a = ca(wrap(j));
    return cu(i) < MOUTH_U && (a < A0 || a > A1);
  };
  const hole = (i: number, j: number) => eyeHole(i, j) || mouth(i, j);
  // Vértices da borda das órbitas vão para cima da elipse: o furo sai redondo, não em escadinha
  const O: V3[][] = [];
  const I: V3[][] = [];
  for (let i = 0; i <= NU; i++) {
    O.push([]);
    I.push([]);
    for (let j = 0; j <= NA; j++) {
      let u = i / NU;
      let a = AS + (2 * PI * j) / NA;
      const near = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(([ci]) => ci >= 0 && ci < NU);
      if (near.some(([ci, cj]) => eyeHole(ci, cj)) && near.some(([ci, cj]) => !hole(ci, cj))) {
        const e = EYES.reduce((p, q) => (eyeD(u, a, q) < eyeD(u, a, p) ? q : p));
        const d = eyeD(u, a, e);
        u = e[0] + (u - e[0]) / d;
        a = e[1] + (a - e[1]) / d;
      }
      O[i].push(skullPoint(u, a, 1));
      I[i].push(skullPoint(u, a, SHELL));
    }
  }
  const low = (p: V3) => p[1] < SKULL.y - 0.3;
  const buried = (i: number, j: number) => low(O[i][j]) && low(O[i + 1][j]) && low(O[i][j + 1]) && low(O[i + 1][j + 1]);
  // Rachaduras: caminhadas aleatórias pela casca de cima
  const cracks = new Set<number>();
  for (let k = 0; k < 6; k++) {
    let i = 8 + Math.floor(rnd() * 34);
    let j = 22 + Math.floor(rnd() * 40);
    for (let s = 0; s < 22; s++) {
      cracks.add(i * 1000 + j);
      if (rnd() < 0.55) i += rnd() < 0.5 ? 1 : -1;
      else j += rnd() < 0.5 ? 1 : -1;
      i = Math.max(0, Math.min(NU - 1, i));
      j = wrap(j);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NA; j++) {
      if (hole(i, j) || buried(i, j)) continue;
      const o = [O[i][j], O[i + 1][j], O[i + 1][j + 1], O[i][j + 1]] as const;
      const n = [I[i][j], I[i + 1][j], I[i + 1][j + 1], I[i][j + 1]] as const;
      const mid = avg(...o);
      const out = sub(mid, skullAxis(cu(i)));
      const h = mid[1] - SKULL.y;
      let c = mix(BONE.dry, 0xf6eedb, 0.5 + 0.5 * nz(i * 0.7, j * 0.5));
      c = mix(c, BONE.grime, 0.7 * ss(1.6, 0, h));
      if (cracks.has(i * 1000 + j)) c = BONE.crack;
      tr.quad(o[0], o[1], o[2], o[3], out, c);
      tr.quad(n[0], n[1], n[2], n[3], [-out[0], -out[1], -out[2]], mix(BONE.inner, 0x7a6a50, ss(2, 8, h) * 0.5));
      // Bordas onde o vizinho é furo (órbita ou boca)
      const edges: [number, number, number, number][] = [
        [i, j, i + 1, j], // vizinho j−1
        [i, j + 1, i + 1, j + 1], // vizinho j+1
        [i, j, i, j + 1], // vizinho i−1
        [i + 1, j, i + 1, j + 1], // vizinho i+1
      ];
      const nb: [number, number][] = [[i, j - 1], [i, j + 1], [i - 1, j], [i + 1, j]];
      for (let e = 0; e < 4; e++) {
        const [ni, nj] = nb[e];
        if (ni < 0 || ni >= NU || !hole(ni, nj)) continue;
        const [pi, pj, qi, qj] = edges[e];
        const P = O[pi][pj], Q = O[qi][qj];
        if (low(P) && low(Q)) continue;
        tr.quad(P, Q, I[qi][qj], I[pi][pj], sub(avg(P, Q), mid), BONE.rim);
      }
      // Paredes perto do chão bloqueiam o jogador (a boca e as órbitas ficam livres)
      if (h > -0.6 && h < 2.4) {
        const t = sub(o[1], o[0]);
        const along = hyp(t[0], t[2]) > 0.15 ? t : sub(o[3], o[0]);
        b.colliders.push(boxAround([...o, ...n], along[0], along[2]));
      }
    }
  }
  b.addColored(tr.geometry());

  // Barbatanas: leque de raios de osso de cada lado da ponta do manto, com a borda de fora
  for (const s of [-1, 1]) {
    let prev: V3 | null = null;
    for (let k = 0; k < 7; k++) {
      const u = 0.66 + k * 0.047;
      const base = skullPoint(u, s > 0 ? 0 : PI, 0.99);
      const reach = 3.2 + 2.6 * Math.sin(((k + 0.5) / 7) * PI);
      const tip: V3 = [base[0] + s * reach, base[1] + 0.6 + k * 0.12, base[2] - 1.2 - k * 0.35];
      b.seg(...base, ...tip, 0.34 - k * 0.02, 0.08, 5, mix(BONE.dry, BONE.joint, k / 7));
      b.add(new T.IcosahedronGeometry(0.14, 0), tip[0], tip[1], tip[2], BONE.joint);
      if (prev) b.seg(...prev, ...tip, 0.09, 0.09, 4, BONE.joint);
      prev = tip;
    }
  }
  return b;
}

// ---------------------------------------------------------------------------------------------------------------
// Vértebras (tentáculos e coluna)
// ---------------------------------------------------------------------------------------------------------------

const _a = new T.Vector3();
const _b = new T.Vector3();
const _d = new T.Vector3();
const _up = new T.Vector3();
const _sd = new T.Vector3();
const _m = new T.Matrix4();
const _q = new T.Quaternion();
const _s = new T.Vector3();
const Y = new T.Vector3(0, 1, 0);

/**
 * Uma vértebra de A a B: corpo, disco da junta em A e espinho no dorso; uma sim, outra não, duas ventosas de osso
 * nos lados e, a cada três, apófises para os lados.
 */
export function vertebra(b: PropBuilder, A: V3, B: V3, rA: number, rB: number, color: number, k: number): void {
  _a.set(...A);
  _b.set(...B);
  _d.subVectors(_b, _a);
  const L = _d.length();
  if (L < 1e-3) return;
  _d.divideScalar(L);
  _up.copy(Y).addScaledVector(_d, -_d.y);
  if (_up.lengthSq() < 1e-4) _up.set(1, 0, 0);
  _up.normalize();
  _sd.crossVectors(_d, _up);
  const rM = (rA + rB) / 2;
  const M: V3 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
  b.seg(...A, ...B, rA * 0.8, rB * 0.8, 5, color, true);
  // Disco da junta (achatado ao longo do osso)
  _q.setFromUnitVectors(Y, _d);
  _m.compose(_a, _q, _s.set(rA * 1.05, Math.min(rA * 0.45, L * 0.45), rA * 1.05));
  b.addMatrix(new T.OctahedronGeometry(1, 0), _m, mix(color, BONE.joint, 0.6));
  // Espinho do dorso, inclinado para a ponta
  const sp = (f: number, sideF: number, back: number): V3 => [
    M[0] + _up.x * rM * f + _sd.x * sideF + _d.x * back,
    M[1] + _up.y * rM * f + _sd.y * sideF + _d.y * back,
    M[2] + _up.z * rM * f + _sd.z * sideF + _d.z * back,
  ];
  b.seg(...sp(0.75, 0, 0), ...sp(1.7, 0, rM * 0.45), rM * 0.24, 0.02, 4, color, true);
  // Ventosas de osso (lados, um pouco abaixo do meio), uma vértebra sim, outra não
  for (const s of [-1, 1]) {
    if (k % 2 === 0) {
      const p = sp(-0.32, s * rM * 0.84, 0);
      _m.compose(_a.set(...p), _q.setFromUnitVectors(Y, _sd), _s.set(rM * 0.32, rM * 0.17, rM * 0.32));
      b.addMatrix(new T.OctahedronGeometry(1, 0), _m, mix(color, BONE.sucker, 0.7));
    }
    if (k % 3 === 1 && rM > 0.35) b.seg(...sp(0.1, s * rM * 0.7, 0), ...sp(-0.15, s * rM * 1.55, rM * 0.25), rM * 0.17, 0.02, 4, color, true);
  }
}

/** Centros das vértebras de um tentáculo (no chão, no mar ou nos arcos). */
export function tentacleCenters(n: number, gy: Ground): { c: V3[]; r: number[] } {
  const S = sampleTentacle(n);
  return {
    c: S.map((q): V3 => [q.x, gy(q.x, q.z) + q.r * 0.55 + q.lift, q.z]),
    r: S.map((q) => q.r),
  };
}

/**
 * Os oito tentáculos de vértebras. No mar o osso fica coberto de alga, com tufos crescendo por cima. Cada vértebra é
 * um colisor (caixa ao longo dela): nos arcos, alto o bastante para passar por baixo; nas pontas finas dá para subir
 * e andar por cima.
 */
export function buildTentacles(gy: Ground, jit: (hex: number, v?: number) => number, rnd: Rng): PropBuilder {
  const b = new PropBuilder();
  for (let n = 0; n < TENTACLES.length; n++) {
    const { c, r } = tentacleCenters(n, gy);
    for (let i = 0; i < c.length - 1; i++) {
      const A = c[i];
      const B = c[i + 1];
      const wet = ss(-0.2, 2.2, -(A[1] + B[1]) / 2);
      const color = mix(jit(BONE.dry, 0.08), BONE.algae, 0.35 * wet);
      vertebra(b, A, B, r[i], r[i + 1], color, i);
      if (wet > 0.5 && i % 3 === 0) {
        for (let k = 0; k < 3; k++) {
          const h = 0.6 + rnd() * 1.1;
          const ox = (rnd() - 0.5) * r[i];
          const oz = (rnd() - 0.5) * r[i];
          b.seg(A[0] + ox, A[1] + r[i] * 0.6, A[2] + oz, A[0] + ox + (rnd() - 0.5) * 0.4, A[1] + r[i] * 0.6 + h, A[2] + oz + (rnd() - 0.5) * 0.4, 0.07, 0.02, 3, jit(0x3f6a2c, 0.2));
        }
      }
      // Colisor da vértebra
      const dx = B[0] - A[0];
      const dz = B[2] - A[2];
      const rr = Math.max(r[i], r[i + 1]);
      const lo = Math.min(A[1], B[1]) - rr * 0.8;
      const hi = Math.max(A[1], B[1]) + rr * 0.75;
      if (hyp(dx, dz) < 0.08) b.colliders.push(cylCollider((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, rr * 0.85, lo, hi));
      else b.colliders.push(boxCollider((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, hyp(dx, dz) + 0.05, rr * 1.7, Math.atan2(-dz, dx), lo, hi));
    }
    // Ponta afiada
    const P = c[c.length - 1];
    const Q = c[c.length - 2];
    const rl = r[r.length - 1];
    const d = hyp(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) || 1;
    const k = 1.1 / d;
    b.seg(...P, P[0] + (P[0] - Q[0]) * k, P[1] + (P[1] - Q[1]) * k - 0.1, P[2] + (P[2] - Q[2]) * k, rl * 0.75, 0.01, 5, mix(BONE.dry, BONE.algae, 0.35 * ss(-0.2, 2.2, -P[1])));
  }
  return b;
}

// ---------------------------------------------------------------------------------------------------------------
// Coluna, costelas e bico
// ---------------------------------------------------------------------------------------------------------------

/** Altura da coluna (local) em z: sai da boca da caveira, arqueia e desce até o bico. */
export const spineY = (z: number): number => SKULL.y + 3.0 + 2.4 * Math.sin(PI * Math.min(1, Math.max(0, (z - RIBS.z0) / (RIBS.z1 - RIBS.z0))));

/**
 * Caixa de costelas entre a boca da caveira e o centro dos tentáculos: a coluna de vértebras por cima e seis pares de
 * costelas curvas descendo até o chão (passa-se entre elas e anda-se por baixo, até a boca). Por fim, o bico do
 * kraken no centro dos tentáculos, sobre o monte de osso onde eles se juntam.
 */
export function buildRibcage(gy: Ground): PropBuilder {
  const b = new PropBuilder();
  const { z0, z1, pairs, w } = RIBS;
  const nS = Math.round((z1 - z0) / 0.7);
  for (let i = 0; i < nS; i++) {
    const za = z0 + ((z1 - z0) * i) / nS;
    const zb = z0 + ((z1 - z0) * (i + 1)) / nS;
    vertebra(b, [SKULL.x, spineY(za), za], [SKULL.x, spineY(zb), zb], 0.46, 0.46, BONE.dry, i);
  }
  for (let i = 0; i < pairs; i++) {
    const zr = z0 + 1.0 + (i * (z1 - z0 - 1.6)) / (pairs - 1);
    const ys = spineY(zr);
    const wi = w * (0.8 + 0.2 * Math.sin((PI * (i + 0.5)) / pairs));
    for (const s of [-1, 1]) {
      const pts: V3[] = [];
      const N = 11;
      const fx = SKULL.x + s * wi;
      const fz = zr + 0.8;
      const g = gy(fx, fz);
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const x = SKULL.x + s * wi * Math.pow(Math.sin((t * PI) / 2), 0.8) * (1 + 0.1 * Math.sin(PI * t));
        const y = g - 0.3 * t + (ys - g) * (1 - Math.pow(t, 1.8)) + 1.1 * Math.sin(PI * t) * (1 - t);
        pts.push([x, y, zr + 0.8 * t * t]);
      }
      for (let k = 0; k < N; k++) {
        const r1 = 0.36 - 0.13 * (k / N);
        const r2 = 0.36 - 0.13 * ((k + 1) / N);
        const A = pts[k];
        const B = pts[k + 1];
        b.seg(...A, ...B, r1, r2, 6, mix(BONE.dry, BONE.grime, ss(1.4, 0, B[1] - g) * 0.7), true);
        b.add(new T.OctahedronGeometry(r1 * 1.1, 0), A[0], A[1], A[2], BONE.joint);
        if (Math.min(A[1], B[1]) < g + 2.3) b.collideCyl(r1 + 0.04, Math.min(A[1], B[1]) - 0.3, Math.max(A[1], B[1]) + 0.1, (A[0] + B[0]) / 2, (A[2] + B[2]) / 2);
      }
    }
  }
  // Monte de osso onde os tentáculos se juntam, com nós em volta, e o bico por cima
  const g = gy(HUB.x, HUB.z);
  b.add(new T.IcosahedronGeometry(1, 1), HUB.x, g + 0.2, HUB.z, BONE.joint, 0, 0.3, 0, HUB.r, 2.3, HUB.r);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * PI * 2;
    b.add(new T.IcosahedronGeometry(1, 0), HUB.x + Math.cos(a) * HUB.r * 0.8, g + 1.2, HUB.z + Math.sin(a) * HUB.r * 0.8, BONE.dry, 0, a, 0, 1.1, 0.8, 1.1);
  }
  b.collideCyl(HUB.r - 0.3, g - 1, g + 2.3, HUB.x, HUB.z);
  // Bico: mandíbula de cima, em gancho, e a de baixo, entreabertas
  const beak = (s: number, h: number) => {
    let prev: V3 = [HUB.x + s * 0.5, g + 2.1, HUB.z];
    for (let k = 1; k <= 5; k++) {
      const t = k / 5;
      const p: V3 = [HUB.x + s * (0.5 + 0.5 * Math.sin(t * 2.4)), g + 2.1 + h * Math.sin(t * 1.4), HUB.z - 0.4 * t];
      b.seg(...prev, ...p, 0.95 * (1 - t + 0.2) + 0.08, Math.max(0.04, 0.95 * (1 - t) + 0.04), 6, BONE.beak);
      prev = p;
    }
  };
  beak(1, 2.6);
  beak(-1, 1.9);
  return b;
}

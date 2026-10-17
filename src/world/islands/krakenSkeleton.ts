import * as THREE from 'three';
import { boxCollider, cylCollider } from './colliders';
import { hyp, nz, ss } from './islandMath';
import { HEAD, sampleTentacle, TENTACLES } from './krakenIsland';
import { PropBuilder } from './propMesh';

const T = THREE;
const PI = Math.PI;

type Ground = (x: number, z: number) => number;
type V3 = [number, number, number];

/** Cores do osso: creme ao sol, juntas, ventosas, encardido embaixo, o fundo das órbitas e a alga no mar. */
export const BONE = { dry: 0xf1eadb, joint: 0xe4d9c4, sucker: 0xd8cab0, grime: 0xbca988, rim: 0xe8dfcc, inner: 0x4e463c, algae: 0x6c7b4e };

/** Mistura duas cores hex. */
export function mix(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (x: number, y: number, z: number): V3 => {
  const l = hyp(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const avg = (...p: V3[]): V3 => {
  const o: V3 = [0, 0, 0];
  for (const q of p) for (let k = 0; k < 3; k++) o[k] += q[k] / p.length;
  return o;
};
const angle = (a: V3, b: V3) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));

// ---------------------------------------------------------------------------------------------------------------
// Crânio
// ---------------------------------------------------------------------------------------------------------------

/** Direções (a partir do centro da cabeça; +z é a frente, o sul) das duas órbitas e o raio angular do furo. */
export const EYE_DIRS: V3[] = [norm(0.74, -0.12, 0.66), norm(-0.74, -0.12, 0.66)];
export const EYE_R = 0.22;
/** A cúpula do manto cresce para cima e para trás; o focinho, para a frente e para baixo, entre os olhos. */
const MANTLE = norm(0, 1, -0.6);
const SNOUT = norm(0, -0.45, 1);
const BROWS = EYE_DIRS.map((e) => norm(e[0] * 0.9, e[1] + 0.42, e[2]));
/** Divisões em θ (do topo para baixo) e em φ (em volta). */
const NT = 40;
const NP = 60;
/** Espessura da casca (fração do raio). */
const SHELL = 0.9;

/** Centro da cabeça (local). */
export const headCenter = (): V3 => [HEAD.x, HEAD.y + HEAD.cy - HEAD.sink, HEAD.z];

/** Raio do crânio na direção unitária `d`: corpo elíptico, cúpula do manto, base achatada, focinho, órbitas e testa. */
export function headRadius(d: V3): number {
  const { ax, ay, az, mantle } = HEAD;
  let r = 1 / Math.sqrt((d[0] / ax) ** 2 + (d[1] / ay) ** 2 + (d[2] / az) ** 2);
  r += mantle * Math.max(0, dot(d, MANTLE)) ** 2;
  // Base achatada, de onde saem os braços
  r *= 1 - 0.38 * ss(-0.45, -0.95, d[1]);
  r += 1.2 * Math.max(0, dot(d, SNOUT)) ** 4;
  // Borda saliente em volta de cada órbita e a testa por cima
  for (let k = 0; k < EYE_DIRS.length; k++) {
    const a = angle(d, EYE_DIRS[k]);
    r += 0.9 * Math.exp(-(((a - EYE_R - 0.07) / 0.09) ** 2));
    r += 0.7 * Math.exp(-((angle(d, BROWS[k]) / 0.2) ** 2));
  }
  return r * (1 + 0.012 * nz(d[0] * 9 + 3, d[1] * 7 + d[2] * 5));
}

class Tris {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private readonly c = new T.Color();
  /** Triângulo com a face virada para `n`. */
  tri(a: V3, b: V3, c: V3, n: V3, color: number): void {
    const e1 = sub(b, a);
    const e2 = sub(c, a);
    const cr: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const flip = dot(cr, n) < 0;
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

const dirOf = (t: number, p: number): V3 => [Math.sin(t) * Math.sin(p), Math.cos(t), Math.sin(t) * Math.cos(p)];

/**
 * Crânio de polvo em pé, como na imagem: cúpula do manto alta e inclinada para trás, focinho arredondado entre os
 * olhos e a base achatada logo acima do chão, de onde saem os braços. Casca grossa (por fora e por dentro, emendadas
 * por bordas, sem frestas) com as duas órbitas vazadas e fundas (escuras por dentro), borda saliente e testa.
 */
export function buildHead(): PropBuilder {
  const b = new PropBuilder();
  const tr = new Tris();
  const C = headCenter();
  const ct = (i: number) => (PI * (i + 0.5)) / NT;
  const cp = (j: number) => (2 * PI * ((((j % NP) + NP) % NP) + 0.5)) / NP;
  const hole = (i: number, j: number) => {
    const d = dirOf(ct(i), cp(j));
    return EYE_DIRS.some((e) => angle(d, e) < EYE_R);
  };
  const O: V3[][] = [];
  const I: V3[][] = [];
  for (let i = 0; i <= NT; i++) {
    O.push([]);
    I.push([]);
    for (let j = 0; j <= NP; j++) {
      let d = dirOf((PI * i) / NT, (2 * PI * j) / NP);
      // Vértices da borda das órbitas vão para cima do círculo: o furo sai redondo, não em escadinha
      const near = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(([ci]) => ci >= 0 && ci < NT);
      if (near.some(([ci, cj]) => hole(ci, cj)) && near.some(([ci, cj]) => !hole(ci, cj))) {
        const e = EYE_DIRS.reduce((p, q) => (angle(d, q) < angle(d, p) ? q : p));
        const k = dot(d, e);
        const px = norm(d[0] - e[0] * k, d[1] - e[1] * k, d[2] - e[2] * k);
        const cs = Math.cos(EYE_R);
        const sn = Math.sin(EYE_R);
        d = norm(e[0] * cs + px[0] * sn, e[1] * cs + px[1] * sn, e[2] * cs + px[2] * sn);
      }
      const r = headRadius(d);
      O[i].push([C[0] + d[0] * r, C[1] + d[1] * r, C[2] + d[2] * r]);
      I[i].push([C[0] + d[0] * r * SHELL, C[1] + d[1] * r * SHELL, C[2] + d[2] * r * SHELL]);
    }
  }
  for (let i = 0; i < NT; i++) {
    for (let j = 0; j < NP; j++) {
      if (hole(i, j)) continue;
      const o = [O[i][j], O[i + 1][j], O[i + 1][j + 1], O[i][j + 1]] as const;
      const n = [I[i][j], I[i + 1][j], I[i + 1][j + 1], I[i][j + 1]] as const;
      const mid = avg(...o);
      const out = sub(mid, C);
      // Creme com leve variação; mais encardido embaixo
      let c = mix(BONE.dry, 0xfaf5ea, 0.5 + 0.5 * nz(i * 0.6, j * 0.45));
      c = mix(c, BONE.grime, 0.6 * ss(C[1] - 2, C[1] - 7, mid[1]));
      tr.quad(o[0], o[1], o[2], o[3], out, c);
      tr.quad(n[0], n[1], n[2], n[3], [-out[0], -out[1], -out[2]], BONE.inner);
      // Bordas onde o vizinho é a órbita
      const edges: [number, number, number, number][] = [
        [i, j, i + 1, j],
        [i, j + 1, i + 1, j + 1],
        [i, j, i, j + 1],
        [i + 1, j, i + 1, j + 1],
      ];
      const nb: [number, number][] = [[i, j - 1], [i, j + 1], [i - 1, j], [i + 1, j]];
      for (let e = 0; e < 4; e++) {
        const [ni, nj] = nb[e];
        if (ni < 0 || ni >= NT || !hole(ni, nj)) continue;
        const [pi, pj, qi, qj] = edges[e];
        tr.quad(O[pi][pj], O[qi][qj], I[qi][qj], I[pi][pj], sub(avg(O[pi][pj], O[qi][qj]), mid), BONE.rim);
      }
    }
  }
  b.addColored(tr.geometry());
  return b;
}

// ---------------------------------------------------------------------------------------------------------------
// Braços
// ---------------------------------------------------------------------------------------------------------------

const _a = new T.Vector3();
const _d = new T.Vector3();
const _up = new T.Vector3();
const _sd = new T.Vector3();
const _m = new T.Matrix4();
const _q = new T.Quaternion();
const _s = new T.Vector3();
const Y = new T.Vector3(0, 1, 0);

/**
 * Um osso do braço de A a B: haste lisa, um pouco mais fina no meio, e duas ventosas redondas na parte de baixo
 * (alternando de lado). A junta arredondada fica em A.
 */
export function armBone(b: PropBuilder, A: V3, B: V3, rA: number, rB: number, color: number, k: number): void {
  _d.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  const L = _d.length();
  if (L < 1e-3) return;
  _d.divideScalar(L);
  _up.copy(Y).addScaledVector(_d, -_d.y);
  if (_up.lengthSq() < 1e-4) _up.set(1, 0, 0);
  _up.normalize();
  _sd.crossVectors(_d, _up);
  const rM = (rA + rB) / 2;
  const M: V3 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
  b.seg(...A, ...M, rA * 0.9, rM * 0.8, 8, color, true);
  b.seg(...M, ...B, rM * 0.8, rB * 0.9, 8, color, true);
  // Junta: esfera achatada ao longo do osso
  _q.setFromUnitVectors(Y, _d);
  _m.compose(_a.set(...A), _q, _s.set(rA * 1.06, rA * 0.82, rA * 1.06));
  b.addMatrix(new T.SphereGeometry(1, 8, 5), _m, mix(color, BONE.joint, 0.7));
  // Ventosas embaixo
  _q.setFromUnitVectors(Y, _a.copy(_up).negate());
  for (let n = 0; n < 2; n++) {
    const f = n ? 0.7 : 0.3;
    const r = rA + (rB - rA) * f;
    const side = ((n + k) % 2 ? 1 : -1) * r * 0.28;
    const dn = r * 0.72;
    const p: V3 = [
      A[0] + (B[0] - A[0]) * f - _up.x * dn + _sd.x * side,
      A[1] + (B[1] - A[1]) * f - _up.y * dn + _sd.y * side,
      A[2] + (B[2] - A[2]) * f - _up.z * dn + _sd.z * side,
    ];
    _m.compose(_a.set(...p), _q, _s.set(1, 1, 1));
    b.addMatrix(new T.CylinderGeometry(r * 0.28, r * 0.36, r * 0.36, 7), _m, mix(color, BONE.sucker, 0.8));
  }
}

/** Juntas de um braço (no chão, no mar ou nos arcos) e o raio em cada uma. */
export function armJoints(n: number, gy: Ground): { c: V3[]; r: number[] } {
  const S = sampleTentacle(n);
  return {
    c: S.map((q): V3 => [q.x, gy(q.x, q.z) + q.r * 0.6 + q.lift, q.z]),
    r: S.map((q) => q.r),
  };
}

/**
 * Os oito braços de osso liso, com juntas arredondadas e ventosas por baixo. No mar o osso fica levemente coberto de
 * alga. Cada osso é um colisor (caixa ao longo dele): nos arcos, alto o bastante para passar por baixo.
 */
export function buildArms(gy: Ground, jit: (hex: number, v?: number) => number): PropBuilder {
  const b = new PropBuilder();
  for (let n = 0; n < TENTACLES.length; n++) {
    const { c, r } = armJoints(n, gy);
    for (let i = 0; i < c.length - 1; i++) {
      const A = c[i];
      const B = c[i + 1];
      const wet = ss(-0.2, 2.2, -(A[1] + B[1]) / 2);
      armBone(b, A, B, r[i], r[i + 1], mix(jit(BONE.dry, 0.05), BONE.algae, 0.25 * wet), i);
      const dx = B[0] - A[0];
      const dz = B[2] - A[2];
      const rr = Math.max(r[i], r[i + 1]);
      const lo = Math.min(A[1], B[1]) - rr * 0.85;
      const hi = Math.max(A[1], B[1]) + rr * 0.85;
      if (hyp(dx, dz) < 0.08) b.colliders.push(cylCollider((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, rr * 0.9, lo, hi));
      else b.colliders.push(boxCollider((A[0] + B[0]) / 2, (A[2] + B[2]) / 2, hyp(dx, dz) + 0.05, rr * 1.8, Math.atan2(-dz, dx), lo, hi));
    }
    // Ponta arredondada
    const P = c[c.length - 1];
    const Q = c[c.length - 2];
    const rl = r[r.length - 1];
    const d = hyp(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) || 1;
    const k = (rl * 1.3) / d;
    const color = mix(BONE.dry, BONE.algae, 0.25 * ss(-0.2, 2.2, -P[1]));
    b.add(new T.SphereGeometry(rl * 1.02, 8, 5), P[0], P[1], P[2], mix(color, BONE.joint, 0.7));
    b.seg(...P, P[0] + (P[0] - Q[0]) * k, P[1] + (P[1] - Q[1]) * k, P[2] + (P[2] - Q[2]) * k, rl * 0.9, rl * 0.35, 8, color);
  }
  return b;
}

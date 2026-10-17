import * as THREE from 'three';
import { cannon } from './marinhaFort';
import { C, facingRy, localGround, PI, type Ctx } from './marinhaKit';
import { coastRing } from './marinhaIsland';
import { PropBuilder } from './propMesh';
import { stairs } from './structures';

const T = THREE;
const CENTER: [number, number] = [0, -8];

/** Ponta leste da muralha externa: encosta na torre leste do porto. */
const EAST_END: [number, number] = [47.5, 17];
/** Espaço (m) entre os bastiões com canhões, entre os canhões de cortina e entre as escadas de subida. */
const BASTION_EVERY = 32;
const CANNON_EVERY = 13;
const STAIR_EVERY = 38;
/** Espessura da muralha, do parapeito (por fora) e do caminho de ronda (por dentro). */
const THICK = 2.4;
const PARAPET = 0.7;
/** Desnível máximo (m) entre peças vizinhas do caminho de ronda: abaixo do degrau do jogador (0,45 m). */
const MAX_STEP = 0.25;

export interface RingResult {
  posts: { x: number; y: number; z: number; ry: number }[];
  /** Escadas: pé (no chão, por dentro) e primeiro ponto do caminho de ronda. */
  entries: { foot: [number, number]; walk: [number, number] }[];
  /** Eixo do caminho de ronda, de uma ponta à outra (um pouco para dentro do eixo da muralha). */
  walk: [number, number][];
}

/**
 * Muralha externa: cinge a ilha toda pela costa, aberta só no porto (entre a torre sudoeste e a torre leste). Peças de
 * 2,4 m acompanham o terreno em degraus suaves; o lado de fora é parapeito com ameias e o de dentro, caminho de ronda
 * por onde se anda de ponta a ponta (passando por cima dos bastiões), com escadas de subida pelo lado de dentro.
 * Bastiões redondos a cada ~32 m e canhões nas cortinas, voltados para o mar.
 */
export function buildRing(c: Ctx): RingResult {
  const { out, occ, groundY, R, jit } = c;
  const pts = coastRing();
  pts.push(EAST_END);
  const posts: RingResult['posts'] = [];
  const entries: RingResult['entries'] = [];
  interface Piece {
    x: number;
    z: number;
    ang: number;
    len: number;
    lo: number;
    hi: number;
    /** +1 se o +x local da peça aponta para fora da ilha, −1 se para dentro. */
    s: number;
    /** Direção para fora (giro para o +z apontar para fora). */
    outward: number;
  }
  const pieces: Piece[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(L / 2.4));
    const ang = Math.atan2(bx - ax, bz - az);
    for (let k = 0; k < n; k++) {
      const u0 = k / n;
      const u1 = (k + 1) / n;
      const x = ax + (bx - ax) * ((u0 + u1) / 2);
      const z = az + (bz - az) * ((u0 + u1) / 2);
      let lo = Infinity;
      let hi = -Infinity;
      for (const u of [u0, (u0 + u1) / 2, u1]) {
        for (const s of [-1.2, 1.2]) {
          const g = groundY(ax + (bx - ax) * u + Math.cos(ang) * s, az + (bz - az) * u - Math.sin(ang) * s);
          lo = Math.min(lo, g);
          hi = Math.max(hi, g);
        }
      }
      const nx = x - CENTER[0];
      const nz = z - CENTER[1];
      const s = Math.cos(ang) * nx - Math.sin(ang) * nz >= 0 ? 1 : -1;
      pieces.push({ x, z, ang, len: L / n + 0.25, lo, hi, s, outward: Math.atan2(nx, nz) });
    }
  }
  // Topo do caminho de ronda: média suavizada, nunca abaixo de 3,2 m sobre o terreno e sem degrau maior que MAX_STEP
  const tops = pieces.map((p, i) => {
    let sum = 0;
    let m = 0;
    for (let d = -2; d <= 2; d++) {
      const q = pieces[i + d];
      if (!q) continue;
      sum += q.hi + 3.9;
      m++;
    }
    return Math.max(sum / m, p.hi + 3.2);
  });
  const slew = () => {
    for (let i = 1; i < tops.length; i++) tops[i] = Math.max(tops[i], tops[i - 1] - MAX_STEP);
    for (let i = tops.length - 2; i >= 0; i--) tops[i] = Math.max(tops[i], tops[i + 1] - MAX_STEP);
  };
  slew();
  // Bastiões: onde caem (a cada ~32 m) o caminho fica plano numa faixa de ±3 peças, no nível do convés do bastião
  const isBastion = pieces.map(() => false);
  {
    let a = 0;
    let next = BASTION_EVERY / 2;
    pieces.forEach((p, i) => {
      a += p.len - 0.25;
      if (a >= next) {
        next += BASTION_EVERY;
        isBastion[i] = true;
      }
    });
  }
  isBastion.forEach((yes, i) => {
    if (!yes) return;
    let m = -Infinity;
    for (let d = -3; d <= 3; d++) m = Math.max(m, tops[i + d] ?? -Infinity);
    for (let d = -3; d <= 3; d++) if (tops[i + d] !== undefined) tops[i + d] = m;
  });
  slew();

  const walk: [number, number][] = [];
  let acc = 0;
  let nextCannon = CANNON_EVERY;
  let nextStair = STAIR_EVERY * 0.75;
  pieces.forEach((p, i) => {
    const top = tops[i];
    const base = p.lo - 1.4;
    const cs = Math.cos(p.ang);
    const sn = Math.sin(p.ang);
    // Ponto deslocado `o` m para fora (+) ou para dentro (−) do eixo
    const off = (o: number): [number, number] => [p.x + p.s * o * cs, p.z - p.s * o * sn];
    out.solidBox(THICK, top - base, p.len, p.x, (top + base) / 2, p.z, i % 2 ? C.stone : jit(C.stone, 0.06), p.ang);
    out.box(THICK + 0.3, 0.2, p.len, p.x, top - 0.1, p.z, C.cornice, p.ang);
    out.box(THICK + 0.5, 1.2, p.len, p.x, base + 1.2, p.z, C.stoneDark, p.ang);
    // Parapeito por fora: mureta contínua, ameia no meio da peça (menos onde há canhão)
    const [px, pz] = off(THICK / 2 - PARAPET / 2);
    out.collideBox(PARAPET, 1.25, p.len, px, top + 0.6, pz, p.ang);
    const bastionHere = isBastion[i];
    const cannonHere = !bastionHere && acc + p.len - 0.25 >= nextCannon && p.hi - p.lo < 1.8;
    const rim = new PropBuilder();
    rim.box(PARAPET, 0.5, p.len, p.s * (THICK / 2 - PARAPET / 2), top + 0.25, 0, C.stoneLight);
    if (!cannonHere) rim.box(PARAPET + 0.1, 1.1, 1.3, p.s * (THICK / 2 - PARAPET / 2), top + 0.55, 0, i % 2 ? C.stoneLight : C.cornice);
    out.group(rim, p.x, 0, p.z, p.ang);
    occ.push([p.x, p.z, 2.6]);
    const [wx, wz] = off(-0.3);
    walk.push([wx, wz]);
    acc += p.len - 0.25;
    if (bastionHere) {
      nextCannon = acc + CANNON_EVERY;
      nextStair = Math.max(nextStair, acc + 10);
      bastion(c, p.x, p.z, top, p.lo, p.outward);
      posts.push({ x: p.x, y: top, z: p.z, ry: p.outward });
    } else if (cannonHere) {
      nextCannon += CANNON_EVERY;
      // Canhão colado ao parapeito, voltado para fora; o caminho de ronda segue livre ao lado
      const [cx, cz] = off(THICK / 2 - 0.55);
      out.group(cannon(), cx, top, cz, p.outward);
      const [sx, sz] = off(-0.4);
      posts.push({ x: sx + cs * 1.4, y: top, z: sz - sn * 1.4, ry: p.outward + R(-0.3, 0.3) });
    } else if (acc >= nextStair && p.hi - p.lo < 1.4) {
      nextStair += STAIR_EVERY;
      // Escada pelo lado de dentro até o caminho de ronda
      const ix = -p.s * cs;
      const iz = p.s * sn;
      const ry = facingRy(ix, iz);
      const x0 = p.x + ix * (THICK / 2 - PARAPET + 0.05 - 0.0);
      const z0 = p.z + iz * (THICK / 2 - PARAPET + 0.05 - 0.0);
      const sb = new PropBuilder();
      const g = localGround(groundY, x0, z0, ry);
      sb.solidBox(1.9, 0.12, 0.9, 0, top - 0.06, 0.45, C.stoneLight);
      stairs(sb, 0, 0.9, 1.9, top, g, C.stoneLight);
      out.group(sb, x0, 0, z0, ry);
      occ.push([x0 + ix * 3, z0 + iz * 3, 4]);
      entries.push({ foot: [x0 + ix * 7, z0 + iz * 7], walk: [x0, z0] });
    }
  });
  return { posts, entries, walk };
}

/**
 * Bastião redondo de pedra, no mesmo nível do caminho de ronda (que o atravessa): plataforma ameada por fora, com três
 * canhões em leque. Os lados por onde o caminho entra e sai ficam sem ameias.
 */
function bastion(c: Ctx, x: number, z: number, top: number, lo: number, outward: number): void {
  const { out } = c;
  const base = lo - 1.6;
  const b = new PropBuilder();
  b.solidCyl(3.3, 3.9, top - base, 8, 0, (top + base) / 2, 0, C.stone);
  b.cyl(3.9, 4.3, 2.2, 8, 0, base + 1.6, 0, C.stoneDark);
  b.cyl(3.9, 3.9, 0.4, 8, 0, top - 0.2, 0, C.cornice);
  b.add(new T.CylinderGeometry(3.6, 3.6, 0.1, 8), 0, top + 0.02, 0, 0x8f877a);
  for (let k = 0; k < 8; k++) {
    const ph = (k * PI) / 4 + PI / 8;
    // diferença angular até a direção para fora; ~90° = lado do caminho de ronda
    const d = Math.abs(((ph - outward + PI * 3) % (PI * 2)) - PI);
    const toward = PI - d;
    if (Math.abs(toward - PI / 2) < 0.7) continue;
    const mx = Math.sin(ph) * 3.45;
    const mz = Math.cos(ph) * 3.45;
    b.box(1.3, 1.1, 0.8, mx, top + 0.55, mz, k % 2 ? C.stoneLight : C.stone, ph);
    b.collideBox(1.3, 1.2, 0.8, mx, top + 0.6, mz, ph);
  }
  for (let k = 0; k < 8; k++) {
    const ph = (k * PI) / 4;
    b.box(0.2, 0.9, 0.12, Math.sin(ph) * 3.2, top - 1.6, Math.cos(ph) * 3.2, C.black, ph);
  }
  out.group(b, x, 0, z, 0);
  for (const d of [-0.55, 0, 0.55]) {
    const ry = outward + d;
    out.group(cannon(), x + Math.sin(ry) * 2.4, top + 0.05, z + Math.cos(ry) * 2.4, ry);
  }
  c.occ.push([x, z, 5.5]);
}

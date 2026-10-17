import * as THREE from 'three';
import { cannon } from './marinhaFort';
import { C, PI, type Ctx } from './marinhaKit';
import { coastRing } from './marinhaIsland';
import { PropBuilder } from './propMesh';

const T = THREE;
const CENTER: [number, number] = [0, -8];

/** Ponta leste da muralha externa: encosta na torre leste do porto. */
const EAST_END: [number, number] = [47.5, 17];
/** Espaço (m) entre os bastiões com canhões ao longo da muralha externa e entre os canhões de cortina. */
const BASTION_EVERY = 32;
const CANNON_EVERY = 13;

/**
 * Muralha externa: cinge a ilha toda pela costa, aberta só no porto (entre a torre sudoeste e a torre leste). Peças de
 * 2,4 m acompanham o terreno (topo em degraus), com ameias; bastiões redondos a cada ~32 m e canhões nas cortinas,
 * voltados para o mar. Devolve postos para soldados (topos dos bastiões).
 */
export function buildRing(c: Ctx): { x: number; y: number; z: number; ry: number }[] {
  const { out, occ, groundY, R, jit } = c;
  const pts = coastRing();
  pts.push(EAST_END);
  const posts: { x: number; y: number; z: number; ry: number }[] = [];
  // Peças: centro, giro, comprimento
  interface Piece {
    x: number;
    z: number;
    ang: number;
    len: number;
    lo: number;
    hi: number;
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
        for (const s of [-0.8, 0.8]) {
          const gx = ax + (bx - ax) * u + Math.cos(ang) * s;
          const gz = az + (bz - az) * u - Math.sin(ang) * s;
          const g = groundY(gx, gz);
          lo = Math.min(lo, g);
          hi = Math.max(hi, g);
        }
      }
      pieces.push({ x, z, ang, len: (L / n) * 1.0 + 0.25, lo, hi });
    }
  }
  // Topo suavizado (média de ±2 peças, nunca abaixo de 3 m acima do terreno)
  const tops = pieces.map((p, i) => {
    let s = 0;
    let m = 0;
    for (let d = -2; d <= 2; d++) {
      const q = pieces[i + d];
      if (!q) continue;
      s += q.hi + 3.9;
      m++;
    }
    return Math.max(s / m, p.hi + 3.2);
  });
  let acc = 0;
  let nextBastion = BASTION_EVERY / 2;
  let nextCannon = CANNON_EVERY;
  pieces.forEach((p, i) => {
    const top = tops[i];
    const base = p.lo - 1.4;
    const col = i % 2 ? C.stone : jit(C.stone, 0.06);
    out.solidBox(1.7, top - base + 1.1, p.len, p.x, (top + 1.1 + base) / 2, p.z, col, p.ang);
    out.box(2.0, 0.3, p.len, p.x, top - 0.15, p.z, C.cornice, p.ang);
    out.box(2.0, 1.2, p.len, p.x, base + 1.2, p.z, C.stoneDark, p.ang);
    // Ameia no meio da peça, canhão nos vãos de tempos em tempos
    const m = new PropBuilder();
    m.box(1.7, 1.1, 1.3, 0, top + 0.55, 0, i % 2 ? C.stoneLight : C.cornice);
    out.group(m, p.x, 0, p.z, p.ang);
    occ.push([p.x, p.z, 2.6]);
    acc += p.len - 0.25;
    const nx = p.x - CENTER[0];
    const nz = p.z - CENTER[1];
    const outward = Math.atan2(nx, nz);
    if (acc >= nextBastion) {
      nextBastion += BASTION_EVERY;
      nextCannon = acc + CANNON_EVERY;
      bastion(c, p.x, p.z, top, p.lo, outward);
      posts.push({ x: p.x, y: top + 3.3, z: p.z, ry: outward });
    } else if (acc >= nextCannon && p.hi - p.lo < 1.8) {
      nextCannon += CANNON_EVERY;
      // Canhão sobre a cortina, no vão ao lado da ameia, voltado para fora
      const cx = p.x + Math.cos(p.ang) * 1.2;
      const cz = p.z - Math.sin(p.ang) * 1.2;
      out.group(cannon(), cx, top, cz, outward);
      posts.push({ x: cx + Math.cos(outward + PI / 2) * 1.2, y: top, z: cz - Math.sin(outward + PI / 2) * 1.2, ry: outward + R(-0.3, 0.3) });
    }
  });
  return posts;
}

/** Bastião redondo de pedra sobre a muralha, com plataforma ameada e três canhões em leque para fora. */
function bastion(c: Ctx, x: number, z: number, wallTop: number, lo: number, outward: number): void {
  const { out } = c;
  const top = wallTop + 3.3;
  const base = lo - 1.6;
  const b = new PropBuilder();
  b.solidCyl(3.3, 3.9, top - base, 8, 0, (top + base) / 2, 0, C.stone);
  b.cyl(3.9, 4.3, 2.2, 8, 0, base + 1.6, 0, C.stoneDark);
  b.cyl(3.9, 3.9, 0.4, 8, 0, top - 0.2, 0, C.cornice);
  for (let k = 0; k < 8; k++) {
    const ph = (k * PI) / 4 + PI / 8;
    const gap = Math.abs(((ph - outward + PI * 3) % (PI * 2)) - PI) > 2.4;
    // Voltado para fora ficam as seteiras dos canhões; nos demais lados, ameias cheias
    if (!gap || k % 2) b.box(1.3, 1.1, 1.0, Math.sin(ph) * 3.55, top + 0.55, Math.cos(ph) * 3.55, k % 2 ? C.stoneLight : C.stone, ph);
  }
  b.add(new T.CylinderGeometry(3.6, 3.6, 0.1, 8), 0, top + 0.02, 0, 0x8f877a);
  b.collideCyl(3.6, top, top + 1.2, 0, 0);
  // Seteiras e porta pintadas
  for (let k = 0; k < 8; k++) {
    const ph = (k * PI) / 4;
    b.box(0.2, 0.9, 0.12, Math.sin(ph) * 3.2, top - 1.6, Math.cos(ph) * 3.2, C.black, ph);
  }
  out.group(b, x, 0, z, 0);
  // Canhões em leque na plataforma
  for (const d of [-0.55, 0, 0.55]) {
    const ry = outward + d;
    out.group(cannon(), x + Math.sin(ry) * 1.9, top + 0.05, z + Math.cos(ry) * 1.9, ry);
  }
  c.occ.push([x, z, 5.5]);
}

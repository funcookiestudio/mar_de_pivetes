import * as THREE from 'three';
import { barrel, C, crate, facingRy, localGround, PI, type Ctx } from './marinhaKit';
import { DOCK_Y } from './marinhaIsland';
import { PropBuilder } from './propMesh';
import { scale } from './seeded';
import { buildHouse } from './structures';
import { KEEP } from './marinhaFort';

const T = THREE;

/** Convés dos píeres (altura do topo das tábuas). */
export const PIER_Y = DOCK_Y + 0.12;

/** Píeres do porto: eixo, largura. A passarela principal contorna a enseada pelo norte; o ramal leste leva à torre. */
export const PIERS: { pts: [number, number][]; w: number }[] = [
  { pts: [[-10, 31.5], [4, 26.5], [16, 20.5], [28, 17.5], [38, 20]], w: 2.9 },
  { pts: [[38, 20], [38.4, 28], [38, 35.4]], w: 2.7 },
  { pts: [[15, 22], [20.5, 29.5]], w: 2.2 },
];

const TONES = [0x8b6a43, 0x7a5b39, 0x94734a, 0x6f5234, 0x856544];

/** Um píer de tábuas atravessando a largura, sobre vigas e estacas até o fundo; chão contínuo para o jogador. */
function pier(c: Ctx, pts: [number, number][], w: number): void {
  const { out, rnd, R } = c;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const ang = Math.atan2(bx - ax, bz - az);
    const sn = Math.sin(ang);
    const cs = Math.cos(ang);
    // Eixo do segmento: local z ao longo dele
    const n = Math.floor(L / 0.34);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const x = ax + (bx - ax) * u;
      const z = az + (bz - az) * u;
      out.box(w - R(0, 0.08), 0.1, 0.3, x, PIER_Y - 0.05 + R(-0.01, 0.01), z, TONES[(rnd() * TONES.length) | 0], ang + R(-0.01, 0.01));
    }
    for (const s of [-0.9, 0, 0.9]) out.box(0.16, 0.22, L, (ax + bx) / 2 + cs * s, PIER_Y - 0.21, (az + bz) / 2 - sn * s, 0x3e2a18, ang);
    out.collideBox(w, 0.3, L + 0.1, (ax + bx) / 2, PIER_Y - 0.15, (az + bz) / 2, ang);
    // Estacas e cordas dos corrimãos
    const np = Math.max(2, Math.round(L / 2.6));
    for (let k = 0; k <= np; k++) {
      const u = k / np;
      const x = ax + (bx - ax) * u;
      const z = az + (bz - az) * u;
      for (const s of [-1, 1]) {
        const px = x + cs * s * (w / 2 - 0.1);
        const pz = z - sn * s * (w / 2 - 0.1);
        const floor = Math.min(-0.5, c.groundY(px, pz)) - 0.3;
        out.solidCyl(0.2, 0.24, PIER_Y + 0.9 - floor, 6, px, (PIER_Y + 0.9 + floor) / 2, pz, 0x4a331f);
        out.cyl(0.25, 0.25, 0.06, 6, px, PIER_Y + 0.92, pz, 0x6a4a2a);
      }
    }
    for (const s of [-1, 1]) out.box(0.05, 0.06, L, (ax + bx) / 2 + cs * s * (w / 2 - 0.1), PIER_Y + 0.6, (az + bz) / 2 - sn * s * (w / 2 - 0.1), 0xb09a70, ang);
  }
  // Junção redonda nos cantos
  for (let i = 1; i < pts.length - 1; i++) out.box(w, 0.1, w, pts[i][0], PIER_Y - 0.05, pts[i][1], TONES[0], 0);
}

/** Barraca de lona sobre quatro postes, com balcão e mercadoria; abre para +z local. */
function stall(c: Ctx, x: number, z: number, ry: number, color: number, y = c.groundY(x, z)): void {
  const b = new PropBuilder();
  for (const [sx, sz, h] of [[1, 1, 2.3], [-1, 1, 2.3], [1, -1, 2.7], [-1, -1, 2.7]]) b.solidCyl(0.06, 0.07, h, 5, sx * 1.15, y + h / 2, sz * 0.95, C.woodDark);
  const aw = new PropBuilder();
  for (let k = 0; k < 6; k++) aw.box(2.5 / 6, 0.06, 2.4, -1.25 + (k + 0.5) * (2.5 / 6), 0, 0, k % 2 ? color : scale(color, 1.35));
  b.groupMatrix(aw, new T.Matrix4().compose(new T.Vector3(0, y + 2.65, 0), new T.Quaternion().setFromEuler(new T.Euler(0.14, 0, 0)), new T.Vector3(1, 1, 1)));
  b.solidBox(2.0, 0.85, 0.7, 0, y + 0.42, 0.5, C.wood);
  b.box(2.2, 0.08, 0.9, 0, y + 0.88, 0.5, C.woodLight);
  for (const dx of [-0.6, 0.1, 0.7]) b.box(0.4, 0.22, 0.35, dx, y + 1.03, 0.5, c.jit([0xd9473a, 0x9ac04a, 0xf2c14e][(c.rnd() * 3) | 0], 0.2));
  barrel(b, -0.9, y, -0.5);
  crate(b, 0.9, y, -0.5, 0.7, 0x7a5a38);
  c.out.group(b, x, 0, z, ry);
  c.occ.push([x, z, 2.2]);
}

/** Cabana do cais: casa pequena de tábuas com telhado de palha ou de tábuas. */
function dockHut(c: Ctx, x: number, z: number, w: number, d: number, wall: number, roof: number, ry: number): void {
  const b = buildHouse({ w, d, h: 2.5, wall, roof, ground: localGround(c.groundY, x, z, ry), rnd: c.rnd, furnish: true });
  c.out.group(b, x, 0, z, ry);
  c.occ.push([x, z, Math.max(w, d) / 2 + 1.8]);
}

/** Pilha de mercadoria: caixotes, barris, sacas e rolos de corda. */
function cargo(c: Ctx, x: number, z: number, ry = 0, y = c.groundY(x, z) - 0.05): void {
  const { out, R, jit, rnd } = c;
  const b = new PropBuilder();
  crate(b, 0, 0, 0, 0.9, jit(0x7a5a38, 0.3), rnd() * 0.5);
  crate(b, 1.0, 0, 0.3, 0.72, jit(0x7a5a38, 0.3), rnd());
  crate(b, 0.2, 0.9, 0.05, 0.62, jit(0x7a5a38, 0.3), rnd());
  barrel(b, -1.0, 0, 0.4);
  if (rnd() > 0.4) barrel(b, -0.6, 0, -0.7);
  if (rnd() > 0.5) b.add(new T.TorusGeometry(0.32, 0.12, 5, 8), 1.7, 0.14, -0.4, 0xb09a70, PI / 2);
  if (rnd() > 0.5) b.add(new T.IcosahedronGeometry(0.4, 0), 1.6, 0.3, 0.9, 0xd8cfb8, 0, 0, 0, 1.2, 0.8, 1);
  out.group(b, x, y, z, ry + R(-0.3, 0.3));
  c.occ.push([x, z, 2.6]);
}

/** Pilha de balas de canhão numa pirâmide, com o suporte de madeira. */
function ballPile(c: Ctx, x: number, z: number): void {
  const b = new PropBuilder();
  const y = c.groundY(x, z);
  b.box(1.1, 0.12, 1.1, 0, y + 0.06, 0, C.woodDark);
  for (const [dx, dz, dy] of [[-0.25, -0.25, 0], [0.25, -0.25, 0], [-0.25, 0.25, 0], [0.25, 0.25, 0], [0, 0, 0.36]]) b.add(new T.IcosahedronGeometry(0.22, 0), dx, y + 0.34 + dy, dz, C.iron);
  b.collideCyl(0.6, y, y + 0.9, 0, 0);
  c.out.group(b, x, 0, z, 0);
}

/** Vila do platô (casas de palha ao redor da torre), o pátio, o porto e o cais. */
export function buildTown(c: Ctx): { hutDoors: [number, number][] } {
  const { out, groundY, rnd } = c;
  const keepFace = (x: number, z: number) => facingRy(KEEP.x - x, KEEP.z - z);
  // ---- casas do platô, de frente para a torre ----
  const house = (x: number, z: number, w: number, d: number, h: number, roof: number, wall: number, o: { ry?: number; chimney?: boolean } = {}) => {
    const ry = o.ry ?? keepFace(x, z);
    const b = buildHouse({ w, d, h: h + 0.4, wall, roof, ground: localGround(groundY, x, z, ry), chimney: o.chimney, furnish: true, rnd });
    out.group(b, x, 0, z, ry);
    c.occ.push([x, z, Math.max(w, d) / 2 + 2]);
  };
  house(-13, -21, 6.4, 4.8, 2.7, C.thatch, C.cream, { chimney: true });
  house(-21, -12, 5.6, 4.4, 2.5, C.thatchDark, 0xcdb68a);
  house(-6, -1.2, 4.8, 4.0, 2.5, C.thatch, 0xd4c196, { ry: 0.25 });
  house(14, -19, 6.0, 4.8, 3.6, C.thatchDark, C.cream, { chimney: true });
  house(25, -21, 5.2, 4.2, 2.6, C.thatch, 0xcdb68a);
  // ---- pátio: barris, balas, caixotes, ferreiro ----
  for (const [x, z] of [[-19, -4], [-8, 0.2], [4, -3], [20, -7]]) ballPile(c, x, z);
  for (const [x, z] of [[-24, -18], [-9, -12], [9, -9], [28, -12], [-16, -26], [8, -27]]) cargo(c, x, z, rnd() * 3, groundY(x, z) - 0.05);
  const anvil = new PropBuilder().box(0.5, 0.45, 0.35, 0, 0.22, 0, C.iron).box(0.8, 0.15, 0.3, 0, 0.5, 0, C.iron).collideCyl(0.5, 0, 0.8, 0, 0);
  out.group(anvil, -18, groundY(-18, -9), -9, 0.4);
  // ---- porto: cabanas, barracas e carga no terraço ----
  dockHut(c, -7, 14, 4.6, 3.8, 0xb9885a, 0x8a5a3a, 0.2);
  dockHut(c, 1.6, 12.2, 4.8, 4.0, 0xd0b27a, C.thatch, -0.15);
  stall(c, -14.5, 17, 0.3, C.awningBlue);
  stall(c, 9, 11, -0.4, 0xd9a441);
  for (const [x, z, ry] of [[-3, 21, 0.3], [6.5, 17.2, 1.0], [-17, 23, 0.6], [13, 8.6, 0.2], [-1, 8, 2.5], [30, 12, 0.9], [26, 7, 0.1]] as const) cargo(c, x, z, ry);
  // ---- píeres ----
  for (const p of PIERS) pier(c, p.pts, p.w);
  // Barraca de toldo vermelho e carga sobre o ramal leste, junto à torre
  stall(c, 36.0, 28.5, -PI / 2 + 0.1, C.red, PIER_Y);
  cargo(c, 39.6, 32.5, 0.4, PIER_Y - 0.02);
  cargo(c, 18.2, 17.4, 0.2, PIER_Y - 0.02);
  cargo(c, 3, 27.6, -0.4, PIER_Y - 0.02);
  // Bandeirolas da Marinha em mastros baixos no cais
  for (const [x, z] of [[-11, 20], [3.5, 18], [30, 15]]) {
    const gy = groundY(x, z);
    out.cyl(0.07, 0.09, 4, 5, x, gy + 2, z, 0x5b4128).box(1.1, 0.7, 0.05, x + 0.6, gy + 3.6, z, C.navy).box(0.3, 0.3, 0.06, x + 0.6, gy + 3.62, z, C.gold);
  }
  return { hutDoors: [[-7, 16], [1.6, 14]] };
}

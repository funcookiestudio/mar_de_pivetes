import * as THREE from 'three';
import { alongRy, C, facingRy, merlonGaps, merlons, palisade, PI, localGround, type Ctx } from './marinhaKit';
import { DOCK_Y, PLATEAU_Y, WALL } from './marinhaIsland';
import { PropBuilder, propMaterial } from './propMesh';
import { DOOR_H, DOOR_W, stairs, wall, type Opening } from './structures';

const T = THREE;

/** Torre de menagem: centro, meia largura (apótema), espessura das paredes e altura acima do piso. */
export const KEEP = { x: 2, z: -14, a: 4.4, t: 0.9, h: 12 };
/** Bandeira da Marinha: tamanho do pano (m). */
export const FLAG = { w: 7.5, h: 5, pole: 9.5 };

/** Posição, giro (+z local = para fora da muralha) e canhões de cada lance da muralha, para pôr soldados ao lado. */
export interface CannonSpot {
  x: number;
  z: number;
  ry: number;
}

export interface FortParts {
  flag: THREE.Mesh;
  flagBase: Float32Array;
  sails: THREE.Mesh;
  glow: THREE.Mesh;
  cannons: CannonSpot[];
  /** Pontos de patrulha na muralha e topos (x, z, y, giro). */
  posts: { x: number; y: number; z: number; ry: number }[];
}

const CORNER_TOWERS: { x: number; z: number; size: number; up: number; ry: number }[] = [
  { x: -38, z: -4, size: 6.6, up: 4.6, ry: 0.5 },
  { x: 12, z: -4, size: 7.2, up: 4.8, ry: 0.35 },
  { x: 36, z: -14, size: 6.2, up: 3.8, ry: 0.4 },
];

/** Torre quadrada maciça de pedra com ameias, porta pintada e frestas; `base` até onde a pedra desce. */
export function squareTower(c: Ctx, x: number, z: number, size: number, floorY: number, up: number, ry: number, base: number, banner = true): number {
  const b = new PropBuilder();
  const top = floorY + up;
  const hh = top - base;
  b.solidBox(size, hh, size, 0, base + hh / 2, 0, C.stone);
  b.box(size + 0.5, 3.2, size + 0.5, 0, base + 1.1, 0, C.stoneDark);
  // Fiadas de pedra
  for (let k = 1; k <= 3; k++) b.box(size + 0.06, 0.1, size + 0.06, 0, floorY + (up * k) / 4.2, 0, C.stoneDark);
  // Cornija sobre mísulas e ameias
  b.box(size + 0.9, 0.5, size + 0.9, 0, top - 0.25, 0, C.cornice);
  for (let i = 0; i < 4; i++) {
    const m = new PropBuilder();
    merlons(m, -size / 2 - 0.2, size / 2 + 0.2, top, size / 2 + 0.2, C.stoneLight, [], 0.9, 1.1, 0.8, 1.45);
    b.group(m, 0, 0, 0, (i * PI) / 2);
  }
  b.collideBox(size + 0.9, 1.2, size + 0.9, 0, top + 0.6, 0);
  // Porta e frestas
  b.box(1.3, 2.1, 0.1, 0, floorY + 1.05, size / 2 + 0.03, 0x3a2a1c).box(1.5, 0.14, 0.14, 0, floorY + 2.14, size / 2 + 0.04, C.stoneDark);
  for (const sx of [-1, 1]) b.box(0.2, 1.0, 0.1, sx * size * 0.3, floorY + up * 0.62, size / 2 + 0.03, C.black);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1]]) b.box(dz ? 0.2 : 0.1, 1.0, dz ? 0.1 : 0.2, dx * (size / 2 + 0.03), floorY + up * 0.62, dz * (size / 2 + 0.03), C.black);
  if (banner) b.box(1.0, 2.2, 0.06, -size * 0.28, floorY + up * 0.45, size / 2 + 0.05, C.navy).box(0.4, 0.4, 0.07, -size * 0.28, floorY + up * 0.5, size / 2 + 0.07, C.gold);
  c.out.group(b, x, 0, z, ry);
  c.occ.push([x, z, size / 2 + 2]);
  return top;
}

/** Um lance de muralha: corpo de pedra até abaixo do chão, plinto, fiadas, contrafortes, frestas, cornija e ameias. */
function wallRun(c: Ctx, a: [number, number], b: [number, number], opts: { stairAt?: number; cannonIdx: number[] }): CannonSpot[] {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const L = Math.hypot(dx, dz) + 3;
  const mx = (a[0] + b[0]) / 2;
  const mz = (a[1] + b[1]) / 2;
  const ry = alongRy(dx, dz);
  const p = new PropBuilder();
  const th = 2.4;
  const top = PLATEAU_Y;
  p.solidBox(L, top + 3.5, th, 0, (top - 3.5) / 2, 0, C.stone);
  // Plinto inclinado e fiadas
  p.box(L, 4.2, th + 0.7, 0, 0.6, 0.18, C.stoneDark);
  p.box(L, 0.3, th + 0.9, 0, 2.7, 0.2, C.stoneDark, 0, 0.0);
  for (let k = 0; k < 3; k++) p.box(L, 0.1, th + 0.06, 0, 3.8 + k * 1.15, 0, C.stoneDark);
  for (let x = -L / 2 + 2.5; x < L / 2 - 2; x += 3.5) p.box(0.18, 0.9, 0.1, x, top - 2.4, th / 2 + 0.03, C.black);
  for (let x = -L / 2 + 4; x < L / 2 - 3; x += 6.5) p.box(1.0, top + 2.5, 0.9, x, (top - 2.5) / 2, th / 2 + 0.4, C.stoneLight);
  p.box(L, 0.4, th + 0.7, 0, top - 0.2, 0.18, C.cornice);
  const x0 = -L / 2 + 1.7;
  const x1 = L / 2 - 1.7;
  const stairX = opts.stairAt;
  const gaps = merlonGaps(x0, x1);
  const stairGaps = stairX === undefined ? [] : [stairX - 0.8, stairX, stairX + 0.8];
  merlons(p, x0, x1, top, th / 2 - 0.45, C.stoneLight, stairGaps);
  // Parapeito (colisor contínuo, menos na escada)
  const par = (xa: number, xb: number) => xb - xa > 0.2 && p.collideBox(xb - xa, 1.2, 0.9, (xa + xb) / 2, top + 0.6, th / 2 - 0.45);
  if (stairX === undefined) par(-L / 2, L / 2);
  else {
    par(-L / 2, stairX - 1.4);
    par(stairX + 1.4, L / 2);
  }
  // Escada pelo lado de fora até o vão do parapeito
  if (stairX !== undefined) {
    const g = localGround(c.groundY, mx, mz, ry);
    stairs(p, stairX, th / 2 + 0.05, 2.4, top, g, C.stoneLight);
    for (const s of [-1, 1]) p.box(0.25, 1.1, 0.9, stairX + s * 1.55, top + 0.55, th / 2 - 0.45, C.stoneLight);
  }
  c.out.group(p, mx, 0, mz, ry);
  // Canhões nos vãos
  const spots: CannonSpot[] = [];
  const free = gaps.filter((g) => stairX === undefined || Math.abs(g - stairX) > 2.2);
  for (const i of opts.cannonIdx) {
    const gx = free[i];
    if (gx === undefined) continue;
    const cs = Math.cos(ry);
    const sn = Math.sin(ry);
    const lz = 0.05;
    spots.push({ x: mx + gx * cs + lz * sn, z: mz - gx * sn + lz * cs, ry });
  }
  return spots;
}

/** Canhão de bronze escuro sobre reparo de madeira, boca para +z local. */
export function cannon(): PropBuilder {
  const b = new PropBuilder();
  b.box(0.95, 0.3, 1.7, 0, 0.35, -0.1, C.wood).box(0.9, 0.16, 0.5, 0, 0.58, -0.7, C.woodDark);
  for (const s of [-1, 1]) b.add(new T.CylinderGeometry(0.4, 0.4, 0.13, 8), s * 0.56, 0.42, 0.05, C.woodDark, 0, 0, PI / 2);
  b.seg(0, 0.86, -0.85, 0, 1.02, 1.15, 0.3, 0.22, 8, C.iron);
  b.add(new T.SphereGeometry(0.3, 6, 4), 0, 0.86, -0.85, C.iron);
  b.add(new T.CylinderGeometry(0.28, 0.28, 0.1, 8), 0, 0.99, 0.95, 0x3a3e46, PI / 2);
  b.collideCyl(0.75, 0.1, 1.5, 0, 0);
  return b;
}

/** Pano da bandeira: azul-marinho com a coroa e a âncora douradas (desenhado num canvas; liso sem DOM). */
function flagTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 341;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#1f3f93';
  g.fillRect(0, 0, 512, 341);
  g.strokeStyle = '#2f55b5';
  g.lineWidth = 10;
  g.strokeRect(6, 6, 500, 329);
  g.fillStyle = '#e8bd48';
  g.strokeStyle = '#e8bd48';
  g.lineCap = 'round';
  // Coroa
  g.beginPath();
  g.moveTo(206, 112);
  g.lineTo(206, 66);
  g.lineTo(231, 90);
  g.lineTo(256, 52);
  g.lineTo(281, 90);
  g.lineTo(306, 66);
  g.lineTo(306, 112);
  g.closePath();
  g.fill();
  g.fillRect(200, 112, 112, 14);
  for (const x of [206, 256, 306]) {
    g.beginPath();
    g.arc(x, x === 256 ? 48 : 62, 7, 0, 7);
    g.fill();
  }
  // Âncora
  g.lineWidth = 11;
  g.beginPath();
  g.moveTo(256, 164);
  g.lineTo(256, 282);
  g.moveTo(218, 196);
  g.lineTo(294, 196);
  g.stroke();
  g.beginPath();
  g.arc(256, 150, 15, 0, 7);
  g.lineWidth = 9;
  g.stroke();
  g.lineWidth = 11;
  g.beginPath();
  g.arc(256, 252, 56, 0.25 * PI, 0.75 * PI);
  g.stroke();
  g.beginPath();
  g.moveTo(205, 262);
  g.lineTo(197, 236);
  g.lineTo(224, 246);
  g.moveTo(307, 262);
  g.lineTo(315, 236);
  g.lineTo(288, 246);
  g.fill();
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/** Torre de menagem oca: porta, janelas, escada em espiral por dentro até o terraço ameado, bandeira no alto. */
function keep(c: Ctx): { flag: THREE.Mesh; flagBase: Float32Array; top: number } {
  const { x, z, a, t, h } = KEEP;
  const b = new PropBuilder();
  const floor = PLATEAU_Y + 0.12;
  // Fundação e piso
  b.solidBox(2 * a + 1.0, 1.2, 2 * a + 1.0, 0, PLATEAU_Y - 0.5, 0, C.stoneDark);
  b.box(2 * a - 2 * t, 0.06, 2 * a - 2 * t, 0, floor - 0.02, 0, 0x7a6a56);
  b.interior(2 * a - 2 * t, 2 * a - 2 * t, floor, floor + h, 0, 0);
  const len = 2 * a;
  for (let k = 0; k < 4; k++) {
    const phi = (k * PI) / 2;
    const ops: Opening[] = [];
    if (k === 0) ops.push({ x: 0, w: DOOR_W + 0.35, y0: 0, y1: DOOR_H + 0.25 });
    for (const sx of k === 0 ? [-2.6, 2.6] : [-2, 2]) {
      ops.push({ x: sx, w: 0.6, y0: 4.6, y1: 5.8, window: true });
      ops.push({ x: sx, w: 0.6, y0: 8.6, y1: 9.8, window: true });
    }
    const w = wall(len, h, t, C.stone, C.stoneDark, ops);
    b.group(w, Math.sin(phi) * (a - t / 2), floor, Math.cos(phi) * (a - t / 2), phi);
    // Fiadas de pedra por fora
    for (let n = 1; n <= 5; n++) b.group(new PropBuilder().box(len + 0.06, 0.1, t + 0.08, 0, n * 2.0, 0, C.stoneDark), Math.sin(phi) * (a - t / 2), floor, Math.cos(phi) * (a - t / 2), phi);
  }
  // Cornija e ameias no topo, parapeito contínuo
  const top = floor + h;
  b.box(2 * a + 1.0, 0.45, 2 * a + 1.0, 0, top - 0.2, 0, C.cornice);
  for (let k = 0; k < 4; k++) {
    const m = new PropBuilder();
    merlons(m, -a - 0.4, a + 0.4, top, a + 0.2, C.stoneLight, [], 1.0, 1.2, 0.9, 1.5);
    b.group(m, 0, 0, 0, (k * PI) / 2);
  }
  for (let k = 0; k < 4; k++) {
    const phi = (k * PI) / 2;
    b.group(new PropBuilder().collideBox(2 * a, 1.3, 0.9, 0, top + 0.65, a - 0.45), 0, 0, 0, phi);
  }
  // Torreões nos cantos
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    b.box(1.6, 2.3, 1.6, sx * (a - 0.5), top + 1.15, sz * (a - 0.5), C.stone);
    b.box(1.9, 0.3, 1.9, sx * (a - 0.5), top + 2.4, sz * (a - 0.5), C.cornice);
  }
  // Faixa azul e brasão sobre a porta
  b.box(1.5, 2.8, 0.07, 0, floor + 7.0, a + 0.05, C.navy).box(0.5, 0.5, 0.08, 0, floor + 7.4, a + 0.08, C.gold).box(0.12, 0.9, 0.08, 0, floor + 6.8, a + 0.08, C.gold);
  // Escada em espiral: quatro lances (oeste, norte, leste, sul) de nove degraus, cada um acabando num patamar de canto
  // (a cada 10º degrau, 3 m); o último patamar, no canto sudoeste, é o nível do terraço
  const ci = a - t - 0.55;
  const lens = [2 * ci, 2 * ci - 1.1, 2 * ci - 1.1, 2 * ci - 1.1];
  const corners: [number, number][] = [[-ci, -ci], [ci, -ci], [ci, ci], [-ci, ci]];
  const pillar = (px: number, py: number, pz: number) => b.cyl(0.07, 0.07, py - floor - 0.1, 4, px, floor + (py - floor - 0.1) / 2, pz, C.woodDark);
  for (let f = 0; f < 4; f++) {
    const run = lens[f] / 9;
    for (let s = 0; s < 9; s++) {
      const i = f * 10 + 1 + s;
      const y = floor + i * 0.3 - 0.06;
      const d = (s + 0.5) * run;
      const col = i % 2 ? C.woodLight : C.wood;
      // posição ao longo do lance e da parede
      const px = f === 0 ? -ci : f === 1 ? -ci + 0.55 + d : f === 2 ? ci : ci - 0.55 - d;
      const pz = f === 0 ? ci + 0.55 - d : f === 1 ? -ci : f === 2 ? -ci + 0.55 + d : ci;
      const alongX = f === 1 || f === 3;
      b.solidBox(alongX ? run + 0.02 : 1.1, 0.12, alongX ? 1.1 : run + 0.02, px, y, pz, col);
      if (s % 2 === 1) pillar(px, y, pz + (f === 1 ? -0.45 : f === 3 ? 0.45 : 0));
    }
    const [cx, cz] = corners[f];
    b.solidBox(1.1, 0.12, 1.1, cx, floor + (f * 10 + 10) * 0.3 - 0.06, cz, C.wood);
    pillar(cx, floor + (f * 10 + 10) * 0.3 - 0.06, cz);
  }
  // Terraço: tiras ao longo das paredes leste, norte e oeste (a sul fica a escada)
  const deck = (w: number, d: number, px: number, pz: number) => b.solidBox(w, 0.3, d, px, floor + h - 0.15, pz, C.plank);
  deck(1.1, 2 * a - 2 * t, -(a - t - 0.55), 0);
  deck(1.1, 2 * a - 2 * t, a - t - 0.55, 0);
  deck(2 * a - 2 * t, 1.1, 0, -(a - t - 0.55));
  // Mastro da bandeira no canto noroeste do terraço
  const px = -(a - t - 0.55);
  const pz = -(a - t - 0.55);
  b.cyl(0.11, 0.15, FLAG.pole, 6, px, top + FLAG.pole / 2, pz, 0x5b4128).add(new T.SphereGeometry(0.22, 6, 4), px, top + FLAG.pole + 0.15, pz, C.gold);
  b.collideCyl(0.2, top, top + 3, px, pz);
  c.out.group(b, x, 0, z, 0);
  c.occ.push([x, z, a + 3.5]);

  const geo = new T.PlaneGeometry(FLAG.w, FLAG.h, 14, 8);
  geo.translate(FLAG.w / 2, -FLAG.h / 2, 0);
  const tex = flagTexture();
  const flag = new T.Mesh(geo, new T.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : C.navy, side: T.DoubleSide, roughness: 0.9, flatShading: false }));
  flag.position.set(x + px + 0.12, top + FLAG.pole + 0.05, z + pz);
  flag.name = 'marinha_flag';
  flag.castShadow = true;
  return { flag, flagBase: new Float32Array(geo.attributes.position.array), top };
}

/** Moinho: torre cônica de pedra clara, capuz de madeira e quatro velas treliçadas (a malha das velas gira). */
function windmill(c: Ctx, x: number, z: number): THREE.Mesh {
  const b = new PropBuilder();
  const y0 = PLATEAU_Y - 0.4;
  b.solidCyl(1.65, 2.5, 6.5, 8, 0, y0 + 3.25, 0, 0xc9a874);
  b.box(0.8, 1.9, 0.1, 0, y0 + 1.0, 2.1, 0x4e3320);
  b.cyl(1.7, 1.75, 0.35, 8, 0, y0 + 6.6, 0, C.woodDark);
  b.add(new T.ConeGeometry(2.0, 1.9, 8), 0, y0 + 7.7, 0, C.wood);
  b.seg(0, y0 + 6.9, 0.6, 0, y0 + 6.9, 2.3, 0.28, 0.28, 6, C.woodDark);
  for (let i = 0; i < 4; i++) b.box(0.45, 0.5, 0.2, 0, y0 + 5.0 - i * 0.9 * 0, 0, 0x7a5232);
  b.box(0.7, 0.5, 0.1, 0.9, y0 + 4.2, 1.9, 0xe0d8bc).box(0.7, 0.5, 0.1, -0.9, y0 + 2.8, 1.9, 0xe0d8bc);
  c.out.group(b, x, 0, z, 0);
  c.occ.push([x, z, 4]);
  const s = new PropBuilder();
  s.cyl(0.3, 0.3, 0.5, 6, 0, 0, 0, C.woodDark, 0);
  for (let k = 0; k < 4; k++) {
    const arm = new PropBuilder();
    arm.box(0.22, 6.2, 0.14, 0, 3.4, 0, C.woodDark);
    arm.box(1.2, 5.0, 0.06, 0.7, 3.6, -0.03, 0xe4dcc4);
    for (let r = 0; r < 6; r++) arm.box(1.25, 0.08, 0.1, 0.7, 1.2 + r * 0.85, 0.02, C.wood);
    arm.box(0.08, 5.0, 0.1, 1.28, 3.6, 0.02, C.wood);
    // gira o braço k em torno do cubo
    s.group(rotZ(arm, (k * PI) / 2), 0, 0, 0, 0);
  }
  const mesh = new T.Mesh(s.build(), propMaterial());
  mesh.position.set(x, y0 + 6.9, z + 2.55);
  mesh.name = 'marinha_sails';
  mesh.castShadow = true;
  return mesh;
}

/** Cópia de `b` girada `r` em torno do eixo z (as velas do moinho). */
function rotZ(b: PropBuilder, r: number): PropBuilder {
  const out = new PropBuilder();
  out.groupMatrix(b, new T.Matrix4().makeRotationZ(r));
  return out;
}

/** Farol branco da colina leste, com a lanterna âmbar (a luz acende à noite) e um pequeno reduto ameado ao lado. */
function lighthouse(c: Ctx, x: number, z: number): THREE.Mesh {
  const b = new PropBuilder();
  const y0 = c.groundY(x, z) - 0.6;
  b.solidCyl(2.1, 2.4, 1.2, 8, 0, y0 + 0.6, 0, C.stoneDark);
  b.solidCyl(1.35, 1.9, 8.6, 8, 0, y0 + 5.3, 0, 0xefe9da);
  for (const k of [2.6, 5.6]) b.cyl(1.55 - k * 0.03, 1.55 - k * 0.03, 0.5, 8, 0, y0 + k + 0.6, 0, C.red);
  b.cyl(1.9, 1.5, 0.35, 8, 0, y0 + 9.75, 0, C.iron);
  b.cyl(1.95, 1.95, 0.1, 8, 0, y0 + 9.95, 0, C.iron);
  for (let k = 0; k < 8; k++) b.cyl(0.05, 0.05, 1.3, 4, Math.sin((k * PI) / 4) * 1.0, y0 + 10.6, Math.cos((k * PI) / 4) * 1.0, C.iron);
  b.add(new T.ConeGeometry(1.4, 1.3, 8), 0, y0 + 11.9, 0, 0x4a4a52).add(new T.SphereGeometry(0.15, 6, 4), 0, y0 + 12.65, 0, C.gold);
  b.box(0.9, 1.8, 0.1, 0, y0 + 2.1, 1.75, 0x3a2a1c);
  b.collideCyl(1.9, y0, y0 + 11, 0, 0);
  c.out.group(b, x, 0, z, 0);
  c.occ.push([x, z, 4]);
  const glow = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 1.1, 8), new T.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.35 }));
  glow.position.set(x, y0 + 10.6, z);
  glow.name = 'marinha_lantern';
  return glow;
}

/** Reduto de pedra ao lado do farol: muro baixo com ameias em volta de um pátio. */
function redoubt(c: Ctx, x: number, z: number): void {
  const b = new PropBuilder();
  const y = c.groundY(x, z);
  const W = 7.5;
  const D = 5;
  for (const [w, d, px, pz] of [[W, 0.9, 0, -D / 2], [W, 0.9, 0, D / 2], [0.9, D, -W / 2, 0], [0.9, D, W / 2, 0]] as const) {
    b.solidBox(w, 3.0, d, px, y + 0.7, pz, C.stone);
    const m = new PropBuilder();
    merlons(m, -w / 2, w / 2, 0, 0, C.stoneLight, [], 0.8, 0.9, d, 1.6);
    b.group(m, px, y + 2.2, pz, 0);
  }
  b.solidBox(W + 1.0, 0.7, D + 1.0, 0, y - 0.5, 0, C.stoneDark);
  c.out.group(b, x, 0, z, 0.25);
  c.occ.push([x, z, 6]);
}

/** Pavilhão de palha sobre quatro postes (a cabana de ponta do modelo), com plataforma de madeira. */
function pavilion(c: Ctx, x: number, z: number): void {
  const b = new PropBuilder();
  const y = c.groundY(x, z);
  b.solidBox(3.8, 0.4, 3.8, 0, y + 0.1, 0, C.plank);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.solidCyl(0.14, 0.14, 3.6, 5, sx * 1.65, y + 2.1, sz * 1.65, C.woodDark);
  b.add(new T.ConeGeometry(3.3, 2.6, 6), 0, y + 5.0, 0, C.thatch);
  b.add(new T.ConeGeometry(3.35, 0.5, 6), 0, y + 3.95, 0, C.thatchDark);
  b.box(1.2, 0.9, 0.9, 0.2, y + 0.75, -0.6, 0x6b4a2c);
  c.out.group(b, x, 0, z, 0.3);
  c.occ.push([x, z, 3.4]);
}

/** Muralha em V, torres de canto, torre de menagem, canhões, paliçadas, moinho, farol, pavilhão. */
export function buildFort(c: Ctx): FortParts {
  const cannons: CannonSpot[] = [];
  const posts: FortParts['posts'] = [];
  // Muralha
  cannons.push(...wallRun(c, WALL[0], WALL[1], { cannonIdx: [2, 5, 8] }));
  cannons.push(...wallRun(c, WALL[1], WALL[2], { stairAt: 7, cannonIdx: [0, 3, 6, 9, 11] }));
  cannons.push(...wallRun(c, WALL[2], WALL[3], { cannonIdx: [3, 6] }));
  // Bastião octogonal no vértice sul da muralha
  {
    const b = new PropBuilder();
    const [vx, vz] = WALL[1];
    const base = -3.5;
    b.solidCyl(3.9, 4.6, PLATEAU_Y - base, 8, 0, (PLATEAU_Y + base) / 2, 0, C.stone);
    b.cyl(4.4, 4.9, 3.0, 8, 0, base + 3.5, 0, C.stoneDark);
    b.cyl(4.5, 4.5, 0.45, 8, 0, PLATEAU_Y - 0.2, 0, C.cornice);
    for (let k = 0; k < 8; k++) {
      const ph = (k * PI) / 4 + PI / 8;
      b.box(1.3, 1.1, 1.0, Math.sin(ph) * 3.65, PLATEAU_Y + 0.55, Math.cos(ph) * 3.65, k % 2 ? C.stoneLight : C.stone, ph);
    }
    b.collideCyl(4.4, PLATEAU_Y, PLATEAU_Y + 1.2, 0, 0);
    c.out.group(b, vx, 0, vz, 0);
    c.occ.push([vx, vz, 5]);
    posts.push({ x: vx, y: PLATEAU_Y, z: vz - 0.5, ry: 0 });
  }
  // Torres de canto
  for (const t of CORNER_TOWERS) {
    const top = squareTower(c, t.x, t.z, t.size, PLATEAU_Y, t.up, t.ry, -3.5);
    posts.push({ x: t.x + 1, y: top, z: t.z, ry: 0 });
  }
  // Torre de menagem
  const k = keep(c);
  posts.push({ x: KEEP.x + 2.4, y: k.top, z: KEEP.z + 2.0, ry: 0.4 }, { x: KEEP.x + 3.0, y: k.top, z: KEEP.z - 0.5, ry: -0.2 });
  // Moinho, farol, reduto e pavilhão
  const sails = windmill(c, 16, -25);
  const glow = lighthouse(c, 51, -17);
  redoubt(c, 43, -24);
  pavilion(c, 22, -13);
  // Torres do porto: sudoeste (na terra) e sudeste (sobre pedras na água)
  squareTower(c, -12, 28, 5.2, DOCK_Y, 8.0, facingRy(10, 6) - 0.3, -3.5, false);
  squareTower(c, 38, 39, 6.4, DOCK_Y, 8.2, 0.3, -5.6);
  squareTower(c, 45, 15, 4.6, DOCK_Y + 0.2, 6.6, -0.5, -3.5, false);
  // Paliçadas
  const gy = c.groundY;
  palisade(c, [[-34, -9], [-32, -16], [-30, -23]], gy, 3.4);
  // duas fiadas com um vão em frente à porta da torre de menagem
  palisade(c, [[-15, -4], [-9, -7.5], [-1.5, -8]], gy, 3.4);
  palisade(c, [[5.5, -8], [12, -8.5], [26, -15]], gy, 3.4);
  palisade(c, [[44, 12], [40.5, 6], [39, -2], [37, -9]], gy, 3.0);
  palisade(c, [[36, 36], [30, 35.5], [22, 34.5], [14, 33.5], [8, 33]], gy, 1.6, true);
  palisade(c, [[-9, 33.5], [-14, 33], [-19, 31]], gy, 1.6, true);
  palisade(c, [[-2, 32], [-5, 32.8]], gy, 1.6, true);
  // Canhões
  for (const s of cannons) {
    const y = PLATEAU_Y;
    c.out.group(cannon(), s.x, y, s.z, s.ry);
  }
  return { flag: k.flag, flagBase: k.flagBase, sails, glow, cannons, posts };
}

/** Ondula o pano da bandeira (vento de oeste para leste). */
export function waveFlag(flag: THREE.Mesh, base: Float32Array, t: number): void {
  const p = flag.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const k = x / FLAG.w;
    p.setZ(i, Math.sin(t * 3.2 - x * 1.3 + y * 0.4) * 0.5 * k);
    p.setY(i, y - Math.sin(t * 2.1 - x * 0.9) * 0.12 * k);
  }
  p.needsUpdate = true;
  flag.geometry.computeVertexNormals();
}


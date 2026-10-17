import * as THREE from 'three';
import { PropBuilder } from './propMesh';
import { scale } from './seeded';

/**
 * Construções ocas e com colisão, reaproveitáveis em todas as ilhas: paredes com vãos de porta (sem folha, sempre
 * abertos) e janelas abertas com batente e venezianas, assoalho, fundação até o chão (sem fresta em terreno
 * inclinado), palafitas, escadas até o chão, telhado fechado e móveis simples por dentro.
 *
 * Convenções: coordenadas locais da peça, y absoluto (já na altura do terreno); uma parede é montada ao longo do x
 * local com o lado de fora para +z.
 */

/** Vão numa parede: centro (x ao longo da parede), largura e faixa de altura a partir da base da parede. */
export interface Opening {
  x: number;
  w: number;
  y0: number;
  y1: number;
  /** Janela ganha peitoril e venezianas; porta é só o vão com batente. */
  window?: boolean;
}

/** Altura livre dos vãos de porta (o jogador tem 1,75 m). */
export const DOOR_H = 2.1;
export const DOOR_W = 1.15;
/** Janela padrão: peitoril e verga a partir do assoalho. */
export const WIN = { w: 0.85, y0: 1.0, y1: 1.75 };
/** Altura mínima da parede para caber porta e verga. */
export const MIN_WALL_H = 2.6;

const STEP_RISE = 0.3;
/** Degrau mais alto que a escada usa em encosta íngreme (abaixo do degrau máximo do jogador, 0,45 m). */
const MAX_RISE = 0.4;
const STEP_RUN = 0.38;

/**
 * Parede de comprimento `len`, altura `h` e espessura `t` com vãos: só os trechos cheios viram malha e colisor, então
 * os vãos são abertos de verdade. Batentes saem um pouco das duas faces (sem faces coplanares, sem cintilação).
 */
export function wall(len: number, h: number, t: number, color: number, trim: number, openings: Opening[] = []): PropBuilder {
  const b = new PropBuilder();
  const ops = [...openings].sort((a, c) => a.x - c.x);
  let x0 = -len / 2;
  const seg = (a: number, c: number, y0: number, y1: number) => {
    if (c - a > 0.01 && y1 - y0 > 0.01) b.solidBox(c - a, y1 - y0, t, (a + c) / 2, (y0 + y1) / 2, 0, color);
  };
  for (const o of ops) {
    const a = o.x - o.w / 2;
    const c = o.x + o.w / 2;
    seg(x0, a, 0, h);
    seg(a, c, 0, o.y0);
    seg(a, c, Math.min(h, o.y1), h);
    x0 = c;
    // Batente: ombreiras e verga um pouco mais grossas que a parede
    const fd = t + 0.08;
    const top = Math.min(h, o.y1 + 0.08);
    const bot = o.window ? o.y0 - 0.06 : 0;
    for (const s of [-1, 1]) b.box(0.09, top - bot, fd, o.x + s * (o.w / 2 + 0.045), (top + bot) / 2, 0, trim);
    if (o.y1 < h) b.box(o.w + 0.18, 0.1, fd, o.x, o.y1 + 0.05, 0, trim);
    if (o.window) {
      // Peitoril saliente para fora e venezianas abertas rentes à parede
      b.box(o.w + 0.26, 0.07, t + 0.22, o.x, o.y0 - 0.035, 0.07, trim);
      const sw = o.w / 2;
      for (const s of [-1, 1]) {
        // Só onde há parede cheia ao lado (não cobre outro vão nem passa da quina)
        const e0 = o.x + s * (o.w / 2 + 0.1);
        const e1 = e0 + s * sw;
        const a0 = Math.min(e0, e1);
        const a1 = Math.max(e0, e1);
        if (a0 < -len / 2 + 0.15 || a1 > len / 2 - 0.15) continue;
        if (ops.some((q) => q !== o && a1 > q.x - q.w / 2 - 0.12 && a0 < q.x + q.w / 2 + 0.12)) continue;
        b.box(sw, o.y1 - o.y0, 0.05, (a0 + a1) / 2, (o.y0 + o.y1) / 2, t / 2 + 0.045, scale(trim, 1.15));
      }
    }
  }
  seg(x0, len / 2, 0, h);
  return b;
}

/**
 * Lance de degraus que desce de `top` (na borda z = z0, local) rumo a +z até encontrar o chão dado por `ground(x, z)`.
 * Os degraus acompanham o declive (mais altos onde o chão cai depressa, sempre subíveis); cada um é sólido até
 * abaixo do chão, sem vão por baixo, e o topo de cada um é chão para o jogador.
 */
export function stairs(b: PropBuilder, x: number, z0: number, width: number, top: number, ground: (x: number, z: number) => number, color: number): void {
  let st = top;
  for (let k = 1; k <= 40; k++) {
    const zc = z0 + (k - 0.5) * STEP_RUN;
    const g = Math.min(ground(x - width / 2, zc), ground(x + width / 2, zc), ground(x, zc));
    const d = st - g;
    // Do chão aqui já se sobe no degrau anterior
    if (d <= STEP_RISE + 0.05) break;
    st -= d > 1.2 ? MAX_RISE : d > 0.6 ? 0.3 : d / 2;
    const lo = g - 0.35;
    b.solidBox(width, st - lo, STEP_RUN, x, (st + lo) / 2, zc, k % 2 ? color : scale(color, 0.92));
  }
}

export interface HouseSpec {
  w: number;
  d: number;
  h: number;
  wall: number;
  roof: number;
  /** Altura do chão nas coordenadas locais da casa (já girada e posicionada). */
  ground: (x: number, z: number) => number;
  /** Assoalho em altura fixa (ex.: sobre o píer); senão, logo acima do ponto mais alto do terreno. */
  floor?: number;
  /** Casa sobre palafitas: assoalho a esta altura acima do terreno (ou do nível do mar, o que for maior). */
  lift?: number;
  chimney?: boolean;
  /** Móveis por dentro (mesa, banquinhos, cama, baú, barril). */
  furnish?: boolean;
  /** Escada da porta até o chão (padrão: sim). */
  stairs?: boolean;
  /** Cor da base de pedra (padrão: pedra cinza). */
  stone?: number;
  rnd: () => number;
}

/** Casa oca: entra-se pelo vão da porta (+z local); janelas abertas nas outras paredes. */
export function buildHouse(o: HouseSpec): PropBuilder {
  const b = new PropBuilder();
  const { w, d, ground, rnd } = o;
  const h = Math.max(MIN_WALL_H, o.h);
  const t = 0.18;
  const trim = scale(o.wall, 0.68);
  const plank = scale(o.wall, 1.25);
  const stone = o.stone ?? 0x8a8478;

  // Faixa do terreno sob a casa (com folga), para assentar a base sem fresta
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      const g = ground(-w / 2 - 0.3 + ((w + 0.6) * i) / 6, -d / 2 - 0.3 + ((d + 0.6) * j) / 6);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
  }
  const stilts = !!o.lift || hi - lo > 1.1;
  const floor = o.floor ?? (o.lift ? Math.max(hi, 0.3) + o.lift : hi + (stilts ? 0.35 : 0.18));
  const porch = stilts ? 0.9 : 0;

  if (o.floor !== undefined && hi < floor - 0.4) {
    // Sobre o píer: só o assoalho
    b.solidBox(w + 0.1, 0.12, d + 0.1, 0, floor - 0.06, 0, plank);
  } else if (stilts) {
    // Deque sobre palafitas, com varanda na frente
    const dd = d + 0.4 + porch;
    b.solidBox(w + 0.4, 0.25, dd, 0, floor - 0.125, porch / 2, scale(plank, 0.9));
    const xs = [-w / 2, 0, w / 2];
    const zs = [-d / 2, 0, d / 2, d / 2 + porch];
    for (const x of xs) {
      for (const z of zs) {
        const g = ground(x, z) - 0.4;
        const len = floor - 0.25 - g;
        if (len > 0.05) b.solidCyl(0.16, 0.2, len, 6, x, g + len / 2, z, scale(o.wall, 0.75));
      }
    }
    // Guarda-corpo da varanda (deixa a frente da porta livre para a escada)
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + 0.1);
      b.box(0.08, 0.9, porch, x, floor + 0.45, d / 2 + porch / 2, trim).solidBox(0.1, 0.08, porch + 0.1, x, floor + 0.9, d / 2 + porch / 2, trim);
      b.box((w - DOOR_W - 0.6) / 2, 0.08, 0.1, s * (DOOR_W / 2 + 0.3 + (w - DOOR_W - 0.6) / 4), floor + 0.9, d / 2 + porch + 0.15, trim);
      b.collideBox((w - DOOR_W - 0.6) / 2, 0.95, 0.12, s * (DOOR_W / 2 + 0.3 + (w - DOOR_W - 0.6) / 4), floor + 0.47, d / 2 + porch + 0.15);
    }
  } else {
    // Base de pedra até abaixo do chão e assoalho de tábuas por cima
    const by = lo - 0.45;
    b.solidBox(w + 0.3, floor - 0.04 - by, d + 0.3, 0, (floor - 0.04 + by) / 2, 0, stone);
    b.box(w - 0.02, 0.06, d - 0.02, 0, floor - 0.03, 0, plank);
  }

  // Paredes: frente com porta (e janelas se couber), fundos e lados com janela
  const fr: Opening[] = [{ x: 0, w: DOOR_W, y0: 0, y1: DOOR_H }];
  if (w >= 4.2) for (const s of [-1, 1]) fr.push({ x: s * (w / 2 - 0.95), ...WIN, window: true });
  const back: Opening[] = w >= 6 ? [-1, 1].map((s) => ({ x: s * w * 0.22, ...WIN, window: true })) : w >= 3 ? [{ x: 0, ...WIN, window: true }] : [];
  const side: Opening[] = d >= 2.8 ? [{ x: 0, ...WIN, window: true }] : [];
  const wy = floor - 0.05;
  const wh = h + 0.05;
  b.group(wall(w, wh, t, o.wall, trim, fr), 0, wy, d / 2 - t / 2, 0);
  b.group(wall(w, wh, t, o.wall, trim, back), 0, wy, -d / 2 + t / 2, Math.PI);
  b.group(wall(d - 2 * t, wh, t, o.wall, trim, side), w / 2 - t / 2, wy, 0, Math.PI / 2);
  b.group(wall(d - 2 * t, wh, t, o.wall, trim, side), -w / 2 + t / 2, wy, 0, -Math.PI / 2);
  // Esteios nos cantos cobrem as emendas das paredes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.28, wh, 0.28, sx * (w / 2 - 0.1), wy + wh / 2, sz * (d / 2 - 0.1), trim);
  // Frechal no topo das paredes, por fora
  for (const sz of [-1, 1]) b.box(w + 0.1, 0.14, 0.26, 0, floor + h - 0.07, sz * (d / 2 - 0.09), trim);

  // Telhado fechado (a face de baixo é o forro) e beiral
  const rh = Math.max(1.2, h * 0.6);
  b.roof(w + 0.9, d + 0.9, rh, 0, floor + h, 0, o.roof);
  b.box(0.18, 0.18, d + 1, 0, floor + h + rh - 0.02, 0, scale(o.roof, 0.75));
  if (o.chimney) {
    const cx = w / 4;
    const cz = -d / 2 + t + 0.4;
    b.solidBox(1, 0.9, 0.7, cx, floor + 0.45, cz, stone).box(0.6, 0.5, 0.12, cx, floor + 0.35, cz + 0.32, 0x2a2118);
    b.box(0.75, rh + 0.9, 0.75, cx, floor + h + (rh + 0.9) / 2 - 0.2, cz + 0.05, stone);
  }

  if (o.furnish !== false) furnish(b, w, d, t, floor, o.wall, !!o.chimney, rnd);

  // Escada da porta até o chão
  if (o.stairs !== false) stairs(b, 0, d / 2 + porch + (stilts ? 0.2 : 0.15), 1.3, floor, ground, scale(plank, 0.85));
  b.interior(w - 2 * t, d - 2 * t, floor, floor + h, 0, 0);
  return b;
}

/** Móveis simples encostados nas paredes, deixando livre o caminho da porta. */
function furnish(b: PropBuilder, w: number, d: number, t: number, floor: number, wallColor: number, hearth: boolean, rnd: () => number): void {
  const wood = scale(wallColor, 1.1);
  const dark = scale(wallColor, 0.8);
  const ix = w / 2 - t; // face interna das paredes laterais
  const iz = d / 2 - t;
  // Cama no fundo, à esquerda
  if (d >= 2.8) {
    const bx = -ix + 0.5;
    const bz = -iz + Math.min(1, iz);
    b.solidBox(0.9, 0.42, Math.min(1.9, d - 2 * t - 0.2), bx, floor + 0.21, bz, dark).box(0.8, 0.12, 1.4, bx, floor + 0.48, bz + 0.15, 0xd8cfb8).box(0.6, 0.14, 0.35, bx, floor + 0.5, bz - 0.65, 0xf0ead8);
  }
  // Mesa com dois banquinhos à direita
  if (w >= 3.6) {
    const tx = ix - 0.6;
    const tz = hearth ? 0.3 : -0.1;
    b.box(0.9, 0.06, 1.1, tx, floor + 0.75, tz, wood);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.07, 0.72, 0.07, tx + sx * 0.38, floor + 0.36, tz + sz * 0.48, dark);
    b.collideBox(0.9, 0.78, 1.1, tx, floor + 0.39, tz);
    for (const sz of [-1, 1]) b.cyl(0.18, 0.18, 0.45, 6, tx - 0.75, floor + 0.225, tz + sz * 0.3, dark);
    // Prato e caneca
    b.cyl(0.14, 0.14, 0.03, 6, tx, floor + 0.79, tz - 0.2, 0xd8cfb8).cyl(0.06, 0.05, 0.14, 6, tx + 0.2, floor + 0.85, tz + 0.25, 0x8d8e86);
  }
  // Baú no fundo, à direita (ou ao lado da lareira)
  {
    const cx = hearth ? -0.1 : ix - 0.5;
    const cz = -iz + 0.32;
    b.solidBox(0.85, 0.5, 0.5, cx, floor + 0.25, cz, 0x6b4a2c).box(0.88, 0.08, 0.53, cx, floor + 0.52, cz, 0x4a331f).box(0.12, 0.14, 0.04, cx, floor + 0.38, cz + 0.27, 0xd9a441);
  }
  // Barril num canto da frente
  if (w >= 3 && rnd() > 0.3) {
    const x = -ix + 0.35;
    const z = iz - 0.35;
    b.solidCyl(0.3, 0.3, 0.75, 8, x, floor + 0.375, z, 0x6b4a2c).cyl(0.31, 0.31, 0.05, 8, x, floor + 0.6, z, 0x3a2818);
  }
  // Tapete
  b.box(Math.min(1.6, w - 1.6), 0.02, Math.min(1.2, d - 1.4), 0, floor + 0.01, 0.15, rnd() > 0.5 ? 0x8a3a2a : 0x2f4a6a);
}

/**
 * Torre de planta poligonal, oca, com vão de porta virado para +z: paredes de `sides` lados (apótema `a`), base até o
 * chão, assoalho, coroa e telhado cônico.
 */
export function buildPolyTower(o: { sides: number; a: number; h: number; wall: number; trim: number; roof: number; ground: (x: number, z: number) => number }): PropBuilder {
  const b = new PropBuilder();
  const { sides, a, h, ground } = o;
  const t = 0.3;
  const side = 2 * a * Math.tan(Math.PI / sides);
  const R = a / Math.cos(Math.PI / sides);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < 16; i++) {
    const g = ground(Math.sin((i / 16) * 6.283) * (R + 0.3), Math.cos((i / 16) * 6.283) * (R + 0.3));
    lo = Math.min(lo, g);
    hi = Math.max(hi, g);
  }
  lo = Math.min(lo, ground(0, 0));
  hi = Math.max(hi, ground(0, 0));
  const floor = hi + 0.2;
  // Base sólida (prisma de mesma planta) até abaixo do chão
  const by = lo - 0.45;
  b.add(cylinderPrism(sides, R + 0.15, floor - 0.04 - by), 0, (floor - 0.04 + by) / 2, 0, scale(o.wall, 0.85));
  b.collideCyl(R + 0.15, by, floor - 0.04, 0, 0);
  b.add(cylinderPrism(sides, R - t, 0.06), 0, floor - 0.03, 0, 0x7a5a36);
  for (let k = 0; k < sides; k++) {
    const phi = (k / sides) * Math.PI * 2;
    const ops: Opening[] = k === 0 ? [{ x: 0, w: DOOR_W, y0: 0, y1: DOOR_H }] : k % 2 === 0 ? [{ x: 0, w: 0.6, y0: 1.05, y1: 1.75, window: true }] : [];
    b.group(wall(side + 0.02, h, t, o.wall, o.trim, ops), Math.sin(phi) * (a - t / 2), floor - 0.05, Math.cos(phi) * (a - t / 2), phi);
    // Pilar no vértice, cobrindo a emenda
    const v = phi + Math.PI / sides;
    b.cyl(t * 0.75, t * 0.75, h, 5, Math.sin(v) * (R - t / 2), floor - 0.05 + h / 2, Math.cos(v) * (R - t / 2), o.trim);
  }
  b.add(cylinderPrism(sides, R + 0.3, 0.5), 0, floor + h + 0.2, 0, o.trim);
  b.add(coneGeo(sides, R + 0.55, 2.2), 0, floor + h + 0.45 + 1.1, 0, o.roof);
  stairs(b, 0, a + 0.15, 1.3, floor, ground, 0x6b5a46);
  return b;
}

/** Prisma de `sides` lados com um lado reto virado para +z (raio do vértice `r`). */
function cylinderPrism(sides: number, r: number, h: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, h, sides).rotateY(Math.PI / sides);
}

function coneGeo(sides: number, r: number, h: number): THREE.BufferGeometry {
  return new THREE.ConeGeometry(r, h, sides).rotateY(Math.PI / sides);
}

/**
 * Barraca de lona em "A", aberta na frente (+z): duas águas, fundo fechado e um colchonete.
 * Altura livre no centro de 2,1 m.
 */
export function buildTent(color: number, ground: (x: number, z: number) => number): PropBuilder {
  const b = new PropBuilder();
  const W = 2.8;
  const L = 3;
  const H = 2.2;
  let y = Infinity;
  for (const x of [-W / 2, 0, W / 2]) for (const z of [-L / 2, 0, L / 2]) y = Math.min(y, ground(x, z));
  y -= 0.05;
  const ang = Math.atan2(H, W / 2);
  const pl = Math.hypot(H, W / 2);
  for (const s of [-1, 1]) {
    b.box(0.05, pl, L, (s * W) / 4, y + H / 2, 0, s < 0 ? color : scale(color, 0.9), 0, 0, s * (Math.PI / 2 - ang));
    // Parte baixa da lona barra o jogador (onde ele não caberia em pé)
    b.collideBox(0.4, 1.1, L, s * (W / 2 - 0.25), y + 0.55, 0);
  }
  b.roof(W, 0.05, H, 0, y, -L / 2, scale(color, 0.85));
  b.collideBox(W, H, 0.12, 0, y + H / 2, -L / 2);
  // Mastros e cumeeira
  for (const z of [-L / 2, L / 2]) b.cyl(0.05, 0.05, H + 0.2, 4, 0, y + (H + 0.2) / 2, z, 0x5b4128);
  b.box(0.08, 0.08, L + 0.3, 0, y + H + 0.02, 0, 0x5b4128);
  b.box(0.8, 0.08, 1.8, -0.5, y + 0.09, -0.3, 0x6a5a3a).box(0.5, 0.12, 0.3, -0.5, y + 0.15, -1.05, 0xd8cfb8);
  return b;
}

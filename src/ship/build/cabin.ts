import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';

const T = THREE;

/**
 * Cabine do capitão, sob o tombadilho (teto em QD_Y = 2,55). O piso fica 55 cm abaixo do convés principal, com três
 * degraus logo depois da porta: o pé-direito passa a 2,75 m (o jogador tem 1,75 m e os olhos a 1,65 m) e as janelas
 * da popa ficam na altura dos olhos.
 */
export const CABIN = {
  /** Piso da cabine. */
  floor: -0.2,
  /** Antepara da frente (porta) e fundo (janelas da popa). */
  front: -2.4,
  back: -5.86,
  /** Meia largura do vão da porta. */
  doorHalf: 0.55,
  /** Degraus: profundidade de cada um e quantos (do convés, 0,35, até o piso). */
  stepDepth: 0.19,
  steps: 3,
};

/** Altura do piso da cabine em z (degraus junto à porta, depois o piso). */
export function cabinFloorAt(z: number): number {
  const k = Math.floor((CABIN.front - z) / CABIN.stepDepth);
  if (k >= CABIN.steps) return CABIN.floor;
  const rise = (0.35 - CABIN.floor) / CABIN.steps;
  return 0.35 - (Math.max(0, k) + 1) * rise;
}

/**
 * Móveis (caixas no plano: centro x, z e meias medidas), também usados como obstáculos na caminhada. O jogador cabe
 * entre eles: há sempre ao menos ~0,6 m de passagem.
 */
export const CABIN_FURNITURE = {
  bed: { x: 0.88, z: -4.03, hw: 0.43, hd: 0.98 },
  desk: { x: -0.2, z: -4.75, hw: 0.6, hd: 0.37 },
  chair: { x: -0.2, z: -5.42, hw: 0.24, hd: 0.24 },
  shelf: { x: -1.4, z: -4.05, hw: 0.18, hd: 0.46 },
  chest: { x: 0.8, z: -5.4, hw: 0.4, hd: 0.23 },
  globe: { x: -1.2, z: -3.3, hw: 0.26, hd: 0.26 },
};

/** Cabine do capitão: antepara com portal, degraus, piso rebaixado, mobília em escala e janelas. */
export function buildCabin(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks>) {
  const { QD_Y, add, blk, bookBrown, bookGreen, box, brass, cyl, dark, darkPlank, edge, gold, iron, parchment, redVelvet, ship, wht, winMat, wood } = c;
  const F = CABIN.floor;
  const FZ = CABIN.front;

  /* 1. ANTEPARA FRONTAL (z = -2,40) com portal largo (1,10 m) e verga a 2,30 m: o jogador passa sem abaixar */
  const wallCourses = 11;
  const hp = (QD_Y - 0.35) / wallCourses;
  const lintel = 2.3;
  for (let k = 0; k < wallCourses; k++) {
    const py = 0.35 + (k + 0.5) * hp;
    const hullAtY = edge(FZ, py);
    for (const s of [1, -1]) {
      const inX = CABIN.doorHalf;
      const outX = hullAtY + 0.05; // penetra 5 cm no casco, sem vão
      box(outX - inX, hp * 1.01, 0.14, darkPlank, (s * (inX + outX)) / 2, py, FZ);
    }
    if (py > lintel) box(CABIN.doorHalf * 2 + 0.02, hp * 1.01, 0.14, darkPlank, 0, py, FZ);
  }
  for (const s of [1, -1]) box(0.12, lintel - 0.35, 0.18, dark, s * CABIN.doorHalf, (lintel + 0.35) / 2, FZ + 0.02);
  box(CABIN.doorHalf * 2 + 0.12, 0.12, 0.2, dark, 0, lintel + 0.04, FZ + 0.02);
  box(CABIN.doorHalf * 2 + 0.12, 0.04, 0.22, gold, 0, lintel + 0.12, FZ + 0.03);
  box(0.6, 0.08, 0.06, dark, 0, lintel + 0.19, FZ + 0.07);
  box(0.54, 0.06, 0.07, gold, 0, lintel + 0.19, FZ + 0.08);

  /* 2. DEGRAUS do convés (0,35) até o piso da cabine, de parede a parede, e o espelho sob a soleira */
  const rise = (0.35 - F) / CABIN.steps;
  for (let k = 0; k < CABIN.steps; k++) {
    const z0 = FZ - k * CABIN.stepDepth;
    const z1 = z0 - CABIN.stepDepth;
    const top = 0.35 - (k + 1) * rise;
    if (top <= F + 0.01) break;
    const w = 2 * edge((z0 + z1) / 2, top) + 0.1;
    box(w, top - F, CABIN.stepDepth, k % 2 ? wood : darkPlank, 0, (top + F) / 2, (z0 + z1) / 2);
    box(w, 0.03, 0.04, gold, 0, top - 0.015, z0 - 0.02); // quina de latão do degrau
  }
  box(2 * edge(FZ, 0.3) + 0.1, rise, 0.05, dark, 0, 0.35 - rise / 2, FZ - 0.02); // espelho sob a soleira

  /* 3. INTERIOR: vigas do teto */
  for (const bz of [-2.85, -3.7, -4.55, -5.4]) box(2 * edge(bz, 2.45) - 0.1, 0.12, 0.12, dark, 0, 2.49, bz);

  const fu = CABIN_FURNITURE;

  // A. Cama do capitão (estibordo): estrutura, colchão, travesseiro, coberta e cabeceira
  {
    const b = fu.bed;
    box(b.hw * 2, 0.36, b.hd * 2, dark, b.x, F + 0.18, b.z, ship, false);
    box(b.hw * 2 - 0.08, 0.14, b.hd * 2 - 0.08, wht, b.x, F + 0.43, b.z, ship, false);
    box(0.6, 0.1, 0.32, wht, b.x, F + 0.55, b.z - b.hd + 0.25, ship, false);
    box(b.hw * 2 - 0.04, 0.06, b.hd * 1.1, redVelvet, b.x, F + 0.52, b.z + b.hd * 0.4, ship, false);
    box(b.hw * 2, 0.75, 0.08, dark, b.x, F + 0.38, b.z - b.hd - 0.02, ship, false); // cabeceira
    box(b.hw * 2, 0.45, 0.08, dark, b.x, F + 0.23, b.z + b.hd + 0.02, ship, false); // peseira
  }

  // B. Mesa de navegação (tampo a 0,78 m do piso), voltada para a porta, diante das janelas
  {
    const d = fu.desk;
    const top = F + 0.78;
    box(d.hw * 2, 0.06, d.hd * 2, dark, d.x, top - 0.03, d.z, ship, false);
    box(d.hw * 2 - 0.1, 0.12, d.hd * 2 - 0.1, wood, d.x, top - 0.12, d.z, ship, false); // gaveteiro sob o tampo
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.07, 0.72, 0.07, dark, d.x + sx * (d.hw - 0.06), F + 0.36, d.z + sz * (d.hd - 0.06), ship, false);
    // Carta náutica, compasso, tinteiro e pena, rolos de mapas, rum e cálice, sextante
    box(0.7, 0.008, 0.48, parchment, d.x - 0.05, top + 0.004, d.z, ship, false);
    cyl(0.015, 0.03, 0.04, 6, brass, d.x - 0.2, top + 0.02, d.z - 0.05, ship, false);
    cyl(0.03, 0.035, 0.05, 6, iron, d.x - 0.45, top + 0.025, d.z + 0.15, ship, false);
    cyl(0.006, 0.004, 0.16, 4, wht, d.x - 0.43, top + 0.09, d.z + 0.17, ship, false).rotation.z = -0.35;
    cyl(0.03, 0.03, 0.42, 8, parchment, d.x + 0.42, top + 0.03, d.z - 0.1, ship, false).rotation.z = Math.PI / 2;
    cyl(0.025, 0.025, 0.36, 8, parchment, d.x + 0.42, top + 0.08, d.z - 0.05, ship, false).rotation.z = Math.PI / 2 + 0.1;
    cyl(0.04, 0.04, 0.18, 8, dark, d.x + 0.45, top + 0.09, d.z + 0.2, ship, false);
    cyl(0.018, 0.018, 0.06, 6, dark, d.x + 0.45, top + 0.21, d.z + 0.2, ship, false);
    cyl(0.03, 0.02, 0.08, 6, gold, d.x + 0.32, top + 0.04, d.z + 0.22, ship, false);
    box(0.16, 0.03, 0.12, brass, d.x + 0.12, top + 0.015, d.z + 0.18, ship, false);
  }

  // C. Cadeira do capitão (assento a 0,46 m, encosto alto), atrás da mesa
  {
    const h = fu.chair;
    const seat = F + 0.46;
    box(0.48, 0.05, 0.46, dark, h.x, seat, h.z, ship, false);
    box(0.42, 0.05, 0.4, redVelvet, h.x, seat + 0.05, h.z, ship, false);
    box(0.46, 0.7, 0.05, dark, h.x, seat + 0.38, h.z - 0.22, ship, false);
    box(0.36, 0.55, 0.03, redVelvet, h.x, seat + 0.38, h.z - 0.19, ship, false);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, 0.46, 0.05, dark, h.x + sx * 0.2, F + 0.23, h.z + sz * 0.19, ship, false);
  }

  // D. Estante de livros (bombordo), do piso a 1,9 m, encostada no casco
  {
    const e = fu.shelf;
    const h = 1.9;
    box(e.hw * 2, h, e.hd * 2, darkPlank, e.x, F + h / 2, e.z, ship, false);
    for (let k = 1; k <= 4; k++) box(e.hw * 2 - 0.02, 0.04, e.hd * 2 - 0.06, wood, e.x + 0.01, F + k * 0.42, e.z, ship, false);
    for (let k = 1; k <= 3; k++) {
      for (let bi = 0; bi < 8; bi++) {
        const mat = [redVelvet, dark, bookGreen, bookBrown][(bi + k) % 4];
        box(0.22, 0.26 + ((bi * 7) % 3) * 0.03, 0.07, mat, e.x + 0.03, F + k * 0.42 + 0.16, e.z - e.hd + 0.12 + bi * 0.1, ship, false);
      }
    }
    // Luneta de latão na prateleira de cima
    cyl(0.025, 0.035, 0.42, 8, brass, e.x + 0.02, F + 4 * 0.42 + 0.05, e.z, ship, false).rotation.x = Math.PI / 2;
  }

  // E. Baú do capitão aos pés da cama (no fundo)
  {
    const b = fu.chest;
    box(b.hw * 2, 0.44, b.hd * 2, wood, b.x, F + 0.22, b.z, ship, false);
    box(b.hw * 2 + 0.03, 0.08, b.hd * 2 + 0.03, dark, b.x, F + 0.46, b.z, ship, false);
    for (const sx of [-0.55, 0.55]) box(0.05, 0.46, b.hd * 2 + 0.04, iron, b.x + sx * b.hw * 2 * 0.8, F + 0.23, b.z, ship, false);
    box(0.1, 0.12, 0.03, gold, b.x, F + 0.34, b.z + b.hd + 0.01, ship, false);
  }

  // F. Globo terrestre num pé de madeira
  {
    const g = fu.globe;
    cyl(0.22, 0.26, 0.06, 8, dark, g.x, F + 0.03, g.z, ship, false);
    cyl(0.04, 0.05, 0.75, 6, dark, g.x, F + 0.4, g.z, ship, false);
    add(new T.TorusGeometry(0.26, 0.015, 4, 16), brass, g.x, F + 1.0, g.z, ship, false).rotation.y = Math.PI / 2;
    add(new T.IcosahedronGeometry(0.23, 1), bookGreen, g.x, F + 1.0, g.z, ship, false);
  }

  // G. Tapete no meio da cabine
  box(1.3, 0.02, 1.0, redVelvet, -0.15, F + 0.01, -3.7, ship, false);
  box(1.18, 0.022, 0.88, gold, -0.15, F + 0.012, -3.7, ship, false);
  box(1.1, 0.024, 0.8, redVelvet, -0.15, F + 0.014, -3.7, ship, false);

  // H. Cabideiro com chapéu tricórnio, por dentro da antepara, a estibordo da porta
  box(0.06, 0.25, 0.04, dark, 0.95, 1.5, FZ - 0.09);
  box(0.08, 0.03, 0.1, brass, 0.95, 1.57, FZ - 0.12);
  add(new T.CylinderGeometry(0.12, 0.18, 0.08, 6), blk, 0.95, 1.6, FZ - 0.17).rotation.z = 0.25;

  // I. Carta pendurada na antepara, a bombordo da porta
  box(0.62, 0.46, 0.02, dark, -1.0, 1.45, FZ - 0.08);
  box(0.56, 0.4, 0.01, parchment, -1.0, 1.45, FZ - 0.095);

  // J. Janelas da galeria de popa, por dentro, com peitoril de observação
  for (const wx of [-0.85, 0, 0.85]) {
    box(0.48, 0.64, 0.04, winMat, wx, 1.65, -5.86);
    box(0.52, 0.05, 0.08, wood, wx, 1.31, -5.85);
    box(0.52, 0.04, 0.06, dark, wx, 1.65, -5.85);
    box(0.04, 0.68, 0.06, dark, wx, 1.65, -5.85);
  }

  return {};
}

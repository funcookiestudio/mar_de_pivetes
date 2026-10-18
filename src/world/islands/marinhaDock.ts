import { C, type Ctx } from './marinhaKit';
import { NAVY_PIER } from './marinhaIsland';
import { PIER_Y } from './marinhaTown';

const TONES = [0x8b6a43, 0x7a5b39, 0x94734a, 0x6f5234, 0x856544];
const PILE = 0x4a331f;
const JOIST = 0x3e2a18;
/** Tábua: largura e passo (m). */
const PLANK = 0.3;
const STEP = 0.34;

/** Estaca do cais, do fundo até o assoalho (não passa dele: ninguém tropeça ao passar da passarela para o dedo). */
function pile(c: Ctx, x: number, z: number): void {
  const top = PIER_Y - 0.1;
  const floor = Math.min(-0.5, c.groundY(x, z)) - 0.3;
  c.out.solidCyl(0.2, 0.24, top - floor, 6, x, (top + floor) / 2, z, PILE);
}

/** Trecho de assoalho reto ao longo de x (`alongX`) ou de z, com tábuas atravessando a largura e vigas por baixo. */
function deck(c: Ctx, x0: number, z0: number, len: number, width: number, alongX: boolean): void {
  const { out, rnd, R } = c;
  const n = Math.floor(len / STEP);
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) * (len / n);
    const x = alongX ? x0 + u : x0;
    const z = alongX ? z0 : z0 + u;
    const w = width - R(0, 0.06);
    out.box(alongX ? PLANK : w, 0.1, alongX ? w : PLANK, x, PIER_Y - 0.05 + R(-0.01, 0.01), z, TONES[(rnd() * TONES.length) | 0], R(-0.01, 0.01));
  }
  for (const s of [-0.35, 0, 0.35]) {
    const o = s * width;
    if (alongX) out.box(len, 0.22, 0.16, x0 + len / 2, PIER_Y - 0.21, z0 + o, JOIST);
    else out.box(0.16, 0.22, len, x0 + o, PIER_Y - 0.21, z0 + len / 2, JOIST);
  }
  if (alongX) out.collideBox(len, 0.3, width, x0 + len / 2, PIER_Y - 0.15, z0);
  else out.collideBox(width, 0.3, len, x0, PIER_Y - 0.15, z0 + len / 2);
}

/**
 * Cais das vagas da Marinha (`NAVY_PIER`): passarela ao largo do porto, um dedo de cada lado de cada vaga e a ponte
 * até o píer do porto. Tudo na malha da ilha (nenhum desenho a mais), com cabeços de amarração nas pontas dos dedos e
 * bandeirolas azuis na passarela.
 */
export function buildNavyDock(c: Ctx): void {
  const { walk, fingers, finger, bridge } = NAVY_PIER;
  const half = walk.depth / 2;
  deck(c, walk.x0, walk.z, walk.x1 - walk.x0, walk.depth, true);
  for (let x = walk.x0 + 0.4; x <= walk.x1; x += 3) for (const s of [-1, 1]) pile(c, x, walk.z + s * (half - 0.25));
  for (const fx of fingers) {
    deck(c, fx, finger.z0, finger.len, finger.width, false);
    for (let z = finger.z0 + 1.5; z <= finger.z0 + finger.len; z += 3) for (const s of [-1, 1]) pile(c, fx + s * 0.9, z);
    // Cabeço de amarração na ponta
    c.out.cyl(0.14, 0.18, 0.45, 6, fx, PIER_Y + 0.22, finger.z0 + finger.len - 0.5, C.iron);
  }
  // Ponte: do píer do porto até a borda de terra da passarela
  const bz1 = walk.z - half;
  deck(c, bridge.x, bridge.z0, bz1 - bridge.z0, bridge.width, false);
  for (let z = bridge.z0 + 1.5; z < bz1; z += 3) for (const s of [-1, 1]) pile(c, bridge.x + s * (bridge.width / 2 - 0.2), z);
  // Bandeirolas azuis da Marinha nas pontas da passarela
  for (const x of [walk.x0 + 0.6, walk.x1 - 0.6]) {
    c.out.cyl(0.07, 0.09, 4, 5, x, PIER_Y + 2, walk.z - half + 0.3, 0x5b4128);
    c.out.box(1.1, 0.7, 0.05, x + 0.6, PIER_Y + 3.6, walk.z - half + 0.3, C.navy).box(0.3, 0.3, 0.06, x + 0.6, PIER_Y + 3.62, walk.z - half + 0.3, C.gold);
  }
}

import { g2, hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';

/**
 * Posto da Marinha (Outpost Marinha): fortaleza de pedra sobre um platô, com a torre de menagem no centro, a muralha
 * em V virada para o porto, a enseada cercada de píeres, o penhasco a oeste, o farol a leste e a mata
 * ao fundo. Coordenadas locais em metros: x para leste, z para o sul; o porto fica em +z, de frente para quem chega.
 */

/** Altura do platô do forte (pátio dos canhões e da vila) e do terraço do cais, em metros. */
export const PLATEAU_Y = 9;
export const DOCK_Y = 1.45;

/** Eixo da muralha (do penhasco oeste até o morro do farol): V com o vértice voltado para o porto. */
export const WALL: [number, number][] = [[-38, -4], [-16, 7], [12, -4], [36, -14]];
/** Contorno do platô: a muralha na frente, a encosta do penhasco e a mata ao fundo. */
const PLATEAU: [number, number][] = [...WALL, [41, -25], [-26, -27], [-39, -17]];

/** Enseada do porto: bacia de água ao sul da vila. */
export const BASIN = { x: 24, z: 28, rx: 14, rz: 11 };

/**
 * Cais das vagas da Marinha (onde os jogadores da Marinha nascem): passarela ao largo do porto, paralela à costa, com
 * um dedo de 11 m rumo ao mar de cada lado de cada vaga (como o píer do posto pirata) e uma ponte até o píer do porto.
 * As vagas ficam numa bacia dragada; a proa aponta para o mar (+z local, rumo à Ilha Pirata).
 */
export const NAVY_BERTH_COUNT = 9;
export const NAVY_BERTH_SPACING = 10;
export const NAVY_BERTHS = Array.from({ length: NAVY_BERTH_COUNT }, (_, k) => ({ x: +(30.2 - k * NAVY_BERTH_SPACING).toFixed(2), z: 55, heading: 0 }));
export const NAVY_PIER = {
  walk: { x0: NAVY_BERTHS[NAVY_BERTH_COUNT - 1].x - NAVY_BERTH_SPACING / 2 - 1.2, x1: NAVY_BERTHS[0].x + NAVY_BERTH_SPACING / 2 + 1.2, z: 46, depth: 3.4 },
  fingers: Array.from({ length: NAVY_BERTH_COUNT + 1 }, (_, k) => +(NAVY_BERTHS[NAVY_BERTH_COUNT - 1].x - NAVY_BERTH_SPACING / 2 + k * NAVY_BERTH_SPACING).toFixed(2)),
  finger: { z0: 47.7, len: 11, width: 2.2 },
  /** Topo das tábuas (o mesmo dos píeres do porto). */
  deckTop: DOCK_Y + 0.12,
  /** Ponte do píer do porto até a passarela, na linha de um dedo. */
  bridge: { x: -4.8, z0: 29.4, width: 2.4 },
};
/** Bacia dragada sob os cascos atracados (só aprofunda). */
const NAVY_BASIN = { x0: NAVY_PIER.fingers[0] - 1.5, x1: NAVY_PIER.fingers[NAVY_BERTH_COUNT] + 1.5, z0: 47.5, z1: 66, depth: -5.5, edge: 4 };

/** Distância assinada até um polígono (negativa por dentro). */
export function polySd(poly: readonly [number, number][], x: number, z: number): number {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    const vx = bx - ax;
    const vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    d = Math.min(d, hyp(x - ax - t * vx, z - az - t * vz));
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * vx) inside = !inside;
  }
  return inside ? -d : d;
}

/** Distância até uma polilinha e a fração (0..1) do comprimento dela no ponto mais perto. */
export function alongPath(p: readonly [number, number][], x: number, z: number): [number, number] {
  let best = Infinity;
  let at = 0;
  let acc = 0;
  let total = 0;
  for (let i = 0; i < p.length - 1; i++) total += hyp(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b] = p[i];
    const [c, e] = p[i + 1];
    const vx = c - a;
    const vz = e - b;
    const len = hyp(vx, vz);
    const t = Math.max(0, Math.min(1, ((x - a) * vx + (z - b) * vz) / (len * len)));
    const d = hyp(x - a - t * vx, z - b - t * vz);
    if (d < best) {
      best = d;
      at = (acc + t * len) / total;
    }
    acc += len;
  }
  return [best, at];
}

/** Trilha de terra da praia leste até o platô, serpenteando entre as palmeiras (sobe por igual). */
export const EAST_TRAIL: [number, number][] = [[54, 16], [52, 8], [47, 0], [50, -8], [44, -14], [40, -18]];

/** Campo de terra (1 no miolo, < 0 no mar): união de elipses menos a enseada. */
function land(x: number, z: number): number {
  const f1 = 1 - hyp(x / 60, (z + 8) / 44);
  const f2 = 1 - hyp((x + 46) / 17, (z - 8) / 17);
  const f3 = 1 - hyp((x - 52) / 18, (z - 4) / 24);
  const f4 = 1 - hyp(x / 46, (z - 20) / 15);
  const u = Math.max(f1, f2, f3, f4) + nz(x * 0.5, z * 0.5) * 0.03;
  const bite = (hyp((x - BASIN.x) / BASIN.rx, (z - BASIN.z) / BASIN.rz) - 1) * 0.8;
  return Math.min(u, bite);
}

/** Altura do terreno em coordenadas locais. */
export function marinhaHeight(x: number, z: number): number {
  const e = land(x, z);
  let h = e < 0.13 ? e * 8 - 1.04 : ss(0.13, 0.35, e) * 1.6;
  // A enseada é rasa (um navio entra): fundo a ~4,6 m
  const bw = 1 - ss(0.8, 1.5, hyp((x - BASIN.x) / BASIN.rx, (z - BASIN.z) / BASIN.rz));
  h = h * (1 - bw) + Math.max(h, -4.6) * bw;
  const m = ss(0, 0.2, e);
  // Penhasco a oeste, rochas ao fundo, morro do farol e mata
  const hl =
    25 * g2(x, z, -45, -25, 9) + 13 * g2(x, z, -52, -9, 7) + 8 * g2(x, z, -26, -38, 12) + 10 * g2(x, z, 6, -40, 20) +
    7 * g2(x, z, 52, -18, 9) + 7 * g2(x, z, 32, -38, 14);
  h += hl * m + (hl > 2 ? nz(x * 1.3, z * 1.3) * 0.9 * m : 0);
  // Platô do forte: chão plano por dentro da muralha
  const sd = polySd(PLATEAU, x, z);
  const pm = (1 - ss(-0.6, 1.5, sd)) * m;
  h += (PLATEAU_Y + nz(x * 0.6, z * 0.6) * 0.06 - h) * pm;
  // Terraço do cais: plano à frente da muralha, em volta do porto
  const rect = ss(-26, -20, x) * ss(46, 40, x) * ss(0, 6, z) * ss(32, 26, z) * (1 - pm);
  const tm = rect * ss(0.13, 0.3, e);
  h += (DOCK_Y - h) * tm;
  // Rampa da trilha leste: sobe por igual da praia até o platô
  const [d, t] = alongPath(EAST_TRAIL, x, z);
  if (d < 2.8) h += (DOCK_Y + (PLATEAU_Y - DOCK_Y) * t - h) * ss(2.8, 1.4, d) * m;
  // Bacia das vagas da Marinha
  const out = Math.max(NAVY_BASIN.x0 - x, x - NAVY_BASIN.x1, NAVY_BASIN.z0 - z, z - NAVY_BASIN.z1, 0);
  const k = ss(NAVY_BASIN.edge, 0, out);
  if (k > 0) h = Math.min(h, h + (NAVY_BASIN.depth - h) * k);
  return h;
}

/** Material do chão (cores da ilha). `slope` ≈ tan do ângulo. */
export function marinhaGround(x: number, z: number, h: number, slope: number): number {
  if (h < -0.3) return GROUND.none;
  const sd = polySd(PLATEAU, x, z);
  if (sd < -1.5 && h > PLATEAU_Y - 0.8) return nz(x * 0.45, z * 0.45) > 0.55 ? GROUND.grass : GROUND.village;
  if (alongPath(EAST_TRAIL, x, z)[0] < 1.2 && h > 0.3) return GROUND.path;
  if (h < DOCK_Y + 0.25 && h > 0.9 && x > -22 && x < 44 && z > 2) return GROUND.village;
  if (h < 1.1 + 0.9 * ss(30, 50, Math.abs(x)) && slope < 0.7) return GROUND.sand;
  if (slope > 0.8 && h > 2) return h > 9 && nz(x * 0.6, z * 0.6) > 0.1 ? GROUND.taupeMoss : GROUND.taupe;
  return 0.35 + nz(x * 0.4, z * 0.4) * 0.3 - h * 0.01 > 0.45 ? GROUND.grassDark : GROUND.grass;
}

/** Distância normalizada à costa (1 ≈ linha d'água), para misturar com o mar procedural. */
export function marinhaShoreRadius(x: number, z: number): number {
  return 1 - land(x, z);
}

/** Alcance máximo (m) da ilha a partir da origem. */
export const MARINHA_REACH = 250;

/** Centro da ilha para o traçado da muralha externa. */
const RING_CENTER: [number, number] = [0, -8];

/**
 * Traçado da muralha externa: acompanha a costa a 2,5 m para dentro da linha de 0,9 m de altura, de 4° em 4°, aberta
 * só na frente do porto (cais e enseada), entre a torre sudoeste e a torre leste. Devolve a polilinha em ordem.
 */
export function coastRing(): [number, number][] {
  const n = 90;
  const pts: ([number, number] | null)[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let hit: [number, number] | null = null;
    for (let r = 100; r > 0; r -= 0.5) {
      const x = RING_CENTER[0] + dx * r;
      const z = RING_CENTER[1] + dz * r;
      if (marinhaHeight(x, z) > 0.9) {
        hit = [x - dx * 2.5, z - dz * 2.5];
        break;
      }
    }
    // Frente do porto: cais e enseada ficam abertos
    pts.push(hit && !(hit[0] > -14 && hit[0] < 41 && hit[1] > 10) ? hit : null);
  }
  // Começa logo depois do maior vão
  let start = 0;
  for (let k = 0; k < n; k++) if (pts[k] !== null && pts[(k + n - 1) % n] === null) start = k;
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const p = pts[(start + k) % n];
    if (p) out.push(p);
  }
  // Enseadas estreitas entre as praias: descarta o ponto que recua muito em relação aos vizinhos
  const rad = out.map(([x, z]) => Math.hypot(x - RING_CENTER[0], z - RING_CENTER[1]));
  return out.filter((_, i) => {
    const near = [-2, -1, 1, 2].map((d) => rad[i + d]).filter((v) => v !== undefined).sort((a, b) => a - b);
    return rad[i] > 0.78 * near[near.length >> 1];
  });
}

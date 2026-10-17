import { g2, hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';

/**
 * Ilha do Kraken: platô de areia dourada com penhascos de rocha marrom nas bordas (mais altos a oeste e a leste),
 * praia a sul e sudoeste e um recife raso em anel. Por cima dela, o esqueleto de um kraken gigante: a caveira do manto
 * ao norte (oca, com as órbitas dos olhos vazadas e a boca por baixo do focinho), a caixa de costelas, o bico no
 * centro e os oito tentáculos de vértebras espalhados pela ilha, em arcos e laçadas, quatro deles entrando no mar.
 * Coordenadas locais em metros (x para leste, z para o sul).
 */

/** Semieixos (m) da elipse da costa e altura do platô. */
export const KRAKEN_SIZE = { rx: 56, rz: 44, plateau: 4.6 };

/**
 * Caveira do manto: origem (local) e altura `y` do chão sob ela, o focinho a `front` m para o sul, o comprimento do
 * manto para o norte, o raio do bulbo e a altura do eixo no focinho.
 */
export const SKULL = { x: 0, z: -21, front: 12, len: 25, rm: 8.5, axis: 3.2, y: KRAKEN_SIZE.plateau };
/** Centro dos tentáculos (onde fica o bico) e a coluna das costelas, da boca da caveira até ele. */
export const HUB = { x: 0, z: 8, r: 4.4 };
export const RIBS = { z0: -8.5, z1: 3.2, pairs: 6, w: 6.4 };

/** Buracos escuros no platô (centro e raio). */
export const PITS: [number, number, number][] = [
  [-22, -4, 2.6],
  [14, -15, 2.2],
  [-31, 15, 2.4],
  [27, 19, 2.3],
  [6, -4, 1.9],
];

/**
 * Os oito tentáculos (pontos de controle x, z e quanto o osso sobe acima do chão, m), do centro para a ponta. A
 * curva passa por todos os pontos (Catmull-Rom).
 */
export const TENTACLES: [number, number, number][][] = [
  // nordeste: laçada alta que volta por cima de si mesma
  [[4, 7, 0], [13, 5, 0], [22, -2, 0], [29, -12, 1], [31, -21, 4.5], [25, -27, 7], [18, -23, 6], [16, -15, 2.6], [15, -9, 0.4], [11, -7, 0]],
  // leste: arco no platô, desce o penhasco e entra no mar
  [[5, 9, 0], [16, 11, 0], [28, 9, 2.8], [39, 8, 0], [49, 10, 0], [58, 6, 0], [67, 10, 0], [75, 7, 0]],
  // sudeste: até a praia, a ponta na areia
  [[4, 11, 0], [12, 19, 0], [21, 25, 2.2], [28, 29, 0], [33, 31, 0]],
  // sul (dois, paralelos, entrando no mar)
  [[2, 12, 0], [5, 22, 0], [9, 33, 1.8], [10, 43, 0], [12, 49, 0], [11, 54, 0], [13, 58, 0]],
  [[-2, 12, 0], [-5, 22, 0], [-9, 33, 0], [-11, 43, 0], [-13, 49, 0], [-12, 54, 0], [-14, 58, 0]],
  // sudoeste: arco e mar adentro
  [[-4, 11, 0], [-13, 19, 0], [-21, 29, 2.6], [-29, 39, 0], [-36, 47, 0], [-41, 52, 0], [-45, 56, 0]],
  // oeste: arco alto no platô e ponta enrolada
  [[-5, 8, 0], [-15, 7, 0], [-26, 4, 3.2], [-36, -2, 0.3], [-43, -10, 0], [-42, -19, 0], [-36, -22, 0.8], [-33, -17, 0]],
  // noroeste: ao lado da caveira, ponta enrolada atrás dela
  [[-4, 6, 0], [-11, 1, 0], [-17, -7, 0], [-21, -17, 2.2], [-20, -28, 0], [-14, -36, 0], [-9, -37, 0.6], [-8, -33, 0]],
];

/** Raio do tentáculo (m) na fração `s` (0 no centro, 1 na ponta). */
export const tentacleRadius = (s: number): number => 1.65 * Math.pow(1 - 0.86 * s, 1.05);

/** Coordenada `k` da curva Catmull-Rom uniforme pelos pontos `p`, no trecho i, fração t. */
function cr(p: [number, number, number][], i: number, t: number, k: number): number {
  const p0 = p[Math.max(0, i - 1)][k];
  const p1 = p[i][k];
  const p2 = p[Math.min(p.length - 1, i + 1)][k];
  const p3 = p[Math.min(p.length - 1, i + 2)][k];
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Um tentáculo amostrado ao longo do comprimento: x, z, quanto sobe, raio e fração do comprimento. */
export interface TentacleSample {
  x: number;
  z: number;
  lift: number;
  r: number;
  s: number;
}

/**
 * Amostra o tentáculo `n` em passos que acompanham o raio (vértebras mais curtas perto da ponta): a primeira passada
 * mede o comprimento numa grade fina, a segunda distribui as vértebras.
 */
export function sampleTentacle(n: number): TentacleSample[] {
  const p = TENTACLES[n];
  const fine: { x: number; z: number; lift: number; d: number }[] = [];
  let d = 0;
  for (let i = 0; i < p.length - 1; i++) {
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const x = cr(p, i, t, 0);
      const z = cr(p, i, t, 1);
      if (fine.length) d += hyp(x - fine[fine.length - 1].x, z - fine[fine.length - 1].z);
      fine.push({ x, z, lift: cr(p, i, t, 2), d });
    }
  }
  const last = p[p.length - 1];
  d += hyp(last[0] - fine[fine.length - 1].x, last[1] - fine[fine.length - 1].z);
  fine.push({ x: last[0], z: last[1], lift: last[2], d });
  const total = d;
  const out: TentacleSample[] = [];
  let at = 0;
  let j = 0;
  while (at <= total) {
    while (j < fine.length - 2 && fine[j + 1].d < at) j++;
    const a = fine[j];
    const b = fine[j + 1];
    const f = b.d > a.d ? (at - a.d) / (b.d - a.d) : 0;
    const s = at / total;
    const r = tentacleRadius(s);
    out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, lift: a.lift + (b.lift - a.lift) * f, r, s });
    at += Math.max(0.45, r * 1.2);
  }
  return out;
}

/** Vértebras de todos os tentáculos numa grade de 8 m, para a busca da mais próxima olhar só a vizinhança. */
const GRID = 8;
let grid: Map<number, TentacleSample[]> | null = null;
const gkey = (i: number, j: number) => (i + 512) * 1024 + (j + 512);

/** Distância (m) no plano até o eixo de algum tentáculo, descontado o raio dele (até ~8 m; além disso, 99). */
export function tentacleClearance(x: number, z: number): number {
  if (!grid) {
    grid = new Map();
    for (let n = 0; n < TENTACLES.length; n++) {
      for (const q of sampleTentacle(n)) {
        const k = gkey(Math.floor(q.x / GRID), Math.floor(q.z / GRID));
        const list = grid.get(k);
        if (list) list.push(q);
        else grid.set(k, [q]);
      }
    }
  }
  const ci = Math.floor(x / GRID);
  const cj = Math.floor(z / GRID);
  let best = 99;
  for (let i = ci - 1; i <= ci + 1; i++) {
    for (let j = cj - 1; j <= cj + 1; j++) {
      const list = grid.get(gkey(i, j));
      if (list) for (const q of list) best = Math.min(best, hyp(x - q.x, z - q.z) - q.r);
    }
  }
  return best;
}

const angDiff = (a: number, b: number) => {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
};

/** O quanto a borda é penhasco (1) ou praia (0) na direção de (x, z): penhascos a oeste, leste e norte. */
export function cliffness(x: number, z: number): number {
  const a = Math.atan2(z, x);
  const g = (c: number, w: number) => Math.exp(-((angDiff(a, c) / w) ** 2));
  return Math.min(1, Math.max(g(-0.12, 0.62), g(Math.PI + 0.15, 0.58), 0.7 * g(-Math.PI / 2, 0.75)) + nz(x * 0.15, z * 0.15) * 0.08);
}

/** Distância normalizada à costa (1 ≈ linha d'água), com a costa recortada. */
export function krakenShoreRadius(x: number, z: number): number {
  const a = Math.atan2(z, x);
  const wob = 1 + 0.05 * nz(x * 0.07, z * 0.07) + 0.035 * Math.sin(5 * a + 1) + 0.02 * Math.sin(11 * a - 0.4);
  return hyp(x / KRAKEN_SIZE.rx, z / KRAKEN_SIZE.rz) * wob;
}

/** Peso (0..1) dos buracos do platô no ponto. */
export function pitWeight(x: number, z: number): number {
  let w = 0;
  for (const [px, pz, r] of PITS) w = Math.max(w, g2(x, z, px, pz, r));
  return w;
}

/** Altura do terreno. */
export function krakenHeight(x: number, z: number): number {
  const r = krakenShoreRadius(x, z);
  const c = cliffness(x, z);
  // Praia (de −0,4 na água a 1,4 m) e recife: fundo raso em anel com pedras, depois o talude até o fundo
  const beach = 1.8 * ss(1.03, 0.86, r) - 0.4;
  const reef = -2.3 * ss(1.0, 1.1, r) + 0.6 * nz(x * 0.31, z * 0.29) * ss(1.03, 1.12, r) * (1 - ss(1.3, 1.4, r));
  const drop = -21 * ss(1.38, 1.85, r);
  // Subida ao platô: degrau íngreme nos penhascos, rampa longa na praia
  const o = 0.8 + (0.885 - 0.8) * c;
  const i = 0.56 + (0.835 - 0.56) * c;
  const up = ss(o, i, r);
  const top = KRAKEN_SIZE.plateau + 0.5 * nz(x * 0.12, z * 0.12) + 0.25 * nz(x * 0.41 + 3, z * 0.37);
  let h = beach + reef + drop;
  h += (top - h) * up;
  // Face do penhasco irregular (rocha em camadas)
  h += nz(x * 0.55, z * 0.55) * 0.7 * up * (1 - up) * 4 * c;
  // Buracos escuros
  h -= 2.2 * pitWeight(x, z) * up;
  // Chão plano sob a caveira (ela se apoia nele por inteiro)
  const ws = 1 - ss(0.85, 1.25, hyp((x - SKULL.x) / 10, (z - SKULL.z + 1) / 15.5));
  h += (SKULL.y - h) * ws;
  return h;
}

/** Material do chão. `slope` ≈ tan do ângulo. */
export function krakenGround(x: number, z: number, h: number, slope: number): number {
  if (h < -0.3) return GROUND.none;
  const r = krakenShoreRadius(x, z);
  const c = cliffness(x, z);
  if (h > 1.2 && pitWeight(x, z) > 0.45) return GROUND.pit;
  if (slope > 0.9 && h > 1.0) return GROUND.cliffBrown;
  if (h < 1.6 && c > 0.62 && r > 0.86) return GROUND.rock;
  if (h < 0.5) return GROUND.wetSand;
  if (h < 1.7) return GROUND.sand;
  if (h < 3.4 && slope > 0.5) return GROUND.cliffBrown;
  return nz(x * 0.21 + 7, z * 0.19) + nz(x * 0.6, z * 0.6) * 0.3 > 0.45 ? GROUND.goldSandDark : GROUND.goldSand;
}

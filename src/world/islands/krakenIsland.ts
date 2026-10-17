import { g2, hyp, nz, ss } from './islandMath';
import { GROUND } from './palette';
import { seeded } from './seeded';

/**
 * Ilha do Kraken: platô de areia dourada com penhascos de rocha marrom nas bordas (mais altos a oeste e a leste),
 * praia a sul e sudoeste e um recife raso em anel. Por cima dela, o esqueleto de um kraken gigante como na imagem do
 * modelo: o crânio de polvo em pé, um pouco ao norte do centro (cúpula do manto inclinada para trás, órbitas fundas
 * dos lados da frente), e os oito braços de osso liso que descem dele, deitam no chão, fazem arcos e, três deles,
 * entram no mar pelo recife. Coordenadas locais em metros (x para leste, z para o sul).
 */

/** Semieixos (m) da elipse da costa e altura do platô. */
export const KRAKEN_SIZE = { rx: 56, rz: 44, plateau: 4.6 };

/**
 * Crânio: centro no chão (local) e altura `y` do chão sob ele, altura do centro da cabeça acima do chão (`cy`),
 * semieixos do corpo (lado, alto, frente), quanto a cúpula do manto cresce para cima e para trás e quanto o crânio
 * (~20 m de altura) está enterrado no platô (`sink`, 25%).
 */
export const HEAD = { x: 0, z: -15, y: KRAKEN_SIZE.plateau, cy: 9.5, ax: 10, ay: 10, az: 9.5, mantle: 4.5, sink: 5 };

/** Buracos escuros no platô (centro e raio); o primeiro, logo à frente da base da cabeça. */
export const PITS: [number, number, number][] = [
  [1, -6, 2.3],
  [-17, -26, 2.2],
  [-28, 6, 2.2],
  [27, -3, 2],
  [-22, 24, 1.8],
];

/**
 * Os oito braços (pontos de controle x, z e quanto o osso sobe acima do chão, m), da base da cabeça para a ponta. A
 * curva passa por todos os pontos (Catmull-Rom). Saem de dentro da cabeça (enterrada), a uns 1,2 m do chão. `lift` negativo enterra o osso no chão; positivo o levanta.
 */
export const TENTACLES: [number, number, number][][] = [
  // noroeste: ao longo do lado norte, com um arco, e desce pelo oeste
  [[-5, -17, 1.2], [-13, -21, 1.2], [-23, -27, -1], [-32, -31, 2.4], [-40, -28, -1.2], [-45, -20, -0.8], [-47, -12, 0]],
  // oeste e sudoeste: o mais comprido, atravessa a ilha, passa pelo naufrágio e entra no mar
  [[-5, -13, 1.2], [-12, -11, -2.2], [-20, -10, -1], [-29, -9, 2.2], [-36, -2, -1.2], [-41, 8, 0], [-45, 18, 0], [-50, 29, 0], [-55, 40, 0], [-59, 49, 0]],
  // sul: desce a praia e entra no mar
  [[1, -10, 1.2], [3, -3, 1], [5, 5, -1], [8, 13, 1], [11, 22, 0], [13, 33, 0], [15, 44, 0], [17, 52, 0], [19, 59, 0]],
  // sudeste: até o mar
  [[4, -12, 1.2], [12, -5, -2.2], [23, 3, 1.6], [32, 13, 2], [38, 22, 0.8], [43, 31, 0], [48, 42, 0], [51, 50, 0]],
  // leste: com um arco no platô, até a beira do penhasco na água
  [[5, -15, 1.2], [14, -13, 1], [24, -13, 1.4], [35, -17, 1.6], [45, -16, -0.9], [52, -10, 0], [56, -1, 0], [58, 6, 0]],
  // nordeste: arco alto e desce
  [[4, -18, 1.2], [14, -24, 1], [23, -28, 0], [30, -32, 3.6], [36, -30, 3], [39, -25, 0], [41, -21, 0]],
  // norte: sobe em arco logo atrás da cabeça
  [[2, -19, 1.2], [5, -27, 4.6], [10, -32, 3.2], [15, -34, -1], [20, -33, -1]],
  // atrás da cabeça, para noroeste
  [[-2, -19, 1.2], [-6, -27, 2], [-9, -34, -1.1], [-15, -38, 0]],
];

/** Raio do braço (m) na fração `s` (0 na cabeça, 1 na ponta). */
export const tentacleRadius = (s: number): number => 1.6 * (1 - 0.6 * s);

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

/** Um braço amostrado ao longo do comprimento (as juntas): x, z, quanto sobe, raio e fração do comprimento. */
export interface TentacleSample {
  x: number;
  z: number;
  lift: number;
  r: number;
  s: number;
}

/**
 * Amostra o braço `n` em passos que acompanham o raio (ossos mais curtos perto da ponta): a primeira passada mede o
 * comprimento numa grade fina, a segunda distribui as juntas.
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
    at += Math.max(1, r * 2.2);
  }
  burySections(n, out, total);
  return out;
}

/** Distância mínima (m) do crânio até onde um braço pode mergulhar, e o comprimento (m) de cada trecho enterrado. */
const BURY_FROM_HEAD = 15;
const BURY_LEN: [number, number] = [5, 8];
/** Até esta distância (m) do centro do crânio os braços ficam sob ele; daí a subida é gradual, ao longo de 9 m. */
const HEAD_CLEAR = 15;

/**
 * Enterra trechos de cada braço, de forma orgânica: a partir de uns 5 m fora do crânio (o crânio tem ~10 m de raio),
 * o osso mergulha por 5 a 8 m e volta à superfície; entre um mergulho e o próximo há um trecho à mostra, de 10 a 18 m
 * (ondulações bem espaçadas), e alguns trechos não mergulham. Sorteio fixo por braço (a ilha sai sempre igual).
 */
function burySections(n: number, S: TentacleSample[], total: number): void {
  const { rnd, R } = seeded(4099 + n * 131);
  const arc: number[] = [];
  let at = 0;
  for (let i = 0; i < S.length; i++) {
    if (i) at += hyp(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z);
    arc.push(at);
  }
  const k = S.findIndex((q) => hyp(q.x - HEAD.x, q.z - HEAD.z) >= BURY_FROM_HEAD);
  if (k < 0) return;
  const spans: [number, number][] = [];
  let pos = arc[k] + R(0, 3);
  while (pos < arc[arc.length - 1] - 2 && pos < total) {
    const len = R(BURY_LEN[0], BURY_LEN[1]);
    if (rnd() < 0.7) spans.push([pos, pos + len]);
    pos += len + R(10, 18);
  }
  for (let i = 0; i < S.length; i++) {
    let w = 0;
    for (const [a, b] of spans) w = Math.max(w, ss(a, a + 1.6, arc[i]) * (1 - ss(b - 1.6, b, arc[i])));
    // Fundo: o topo do osso fica abaixo do chão
    S[i].lift -= w * (S[i].r * 1.7 + 0.2);
    // Perto do crânio o braço passa por baixo dele (o fundo do crânio fica ~2 m abaixo do chão), não por dentro
    const under = 1 - ss(HEAD_CLEAR - 9, HEAD_CLEAR, hyp(S[i].x - HEAD.x, S[i].z - HEAD.z));
    S[i].lift += under * (-(HEAD.sink - 3 + 1.6 * S[i].r) - S[i].lift);
  }
}

/** Pontos (a cada ~0,5 m) de todos os braços numa grade de 8 m, para a busca do mais próximo olhar só a vizinhança. */
const GRID = 8;
let grid: Map<number, TentacleSample[]> | null = null;
const gkey = (i: number, j: number) => (i + 512) * 1024 + (j + 512);

/** Distância (m) no plano até o eixo de algum braço, descontado o raio dele (até ~8 m; além disso, 99). */
export function tentacleClearance(x: number, z: number): number {
  if (!grid) {
    grid = new Map();
    for (let n = 0; n < TENTACLES.length; n++) {
      const S = sampleTentacle(n);
      for (let i = 0; i < S.length - 1; i++) {
        const a = S[i];
        const b = S[i + 1];
        const m = Math.max(1, Math.ceil(hyp(b.x - a.x, b.z - a.z) / 0.5));
        for (let k = 0; k < m; k++) {
          const f = k / m;
          const q = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, lift: a.lift, r: a.r + (b.r - a.r) * f, s: a.s };
          const key = gkey(Math.floor(q.x / GRID), Math.floor(q.z / GRID));
          const list = grid.get(key);
          if (list) list.push(q);
          else grid.set(key, [q]);
        }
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
  // Chão plano sob a cabeça
  const ws = 1 - ss(0.85, 1.3, hyp(x - HEAD.x, z - HEAD.z) / 14);
  h += (HEAD.y - h) * ws;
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

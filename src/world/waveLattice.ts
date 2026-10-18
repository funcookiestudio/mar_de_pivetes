/**
 * Rede de ondas do mar (mundo em toro, etapa 2): fonte única das ondas para a CPU (`world/ocean.ts`), a GPU (uniformes
 * `uWa`/`uWb` do shader) e os testes.
 *
 * O mar só dá a volta sem emenda se cada onda for periódica em W = WORLD_SIZE nos dois eixos, ou seja, o vetor de onda
 * k·D = 2π(m, n)/W com m, n inteiros. Cada onda de projeto (comprimento e ângulo "ideais") vira o vetor (m, n) da rede
 * que menos muda o comprimento e a direção (com W = 8192 a rede é densa: erro < 0,5% e < 0,3°). A velocidade angular
 * segue a mesma dispersão de antes, w = 0,85·sqrt(9,8·k), com o k novo. Amplitude e inclinação (steepness) não mudam.
 *
 * Direção do mar com o vento (`setWaveHeading`/`stepWaveHeading`): girar fora da rede quebraria a periodicidade. Cada
 * onda ocupa duas "vagas" (principal e secundária): ao girar, a vaga principal troca para o vizinho da rede mais
 * próximo do novo ângulo com uma transição suave de amplitude (potência constante, cos/sen), então TODO estado
 * instantâneo é a soma de ondas periódicas em W. Sem girar, só as 6 vagas principais são calculadas.
 *
 * Sem dependências do jogo nem do three (o servidor e os testes importam daqui).
 */
import { WORLD_SIZE } from '../core/torus';

export interface WaveDesign {
  angle: number;
  length: number;
  amplitude: number;
  steepness: number;
}

/** Ondas de projeto (as de antes da etapa 2): comprimento (m), ângulo (rad, x = cos, z = sen), amplitude (m) e steepness. */
export const WAVE_DESIGN: readonly WaveDesign[] = [
  { angle: 0.3, length: 70, amplitude: 1.6, steepness: 0.30 },
  { angle: 0.9, length: 45, amplitude: 0.9, steepness: 0.22 },
  { angle: -0.5, length: 28, amplitude: 0.55, steepness: 0.18 },
  { angle: 1.5, length: 18, amplitude: 0.3, steepness: 0.14 },
  { angle: -1.1, length: 12, amplitude: 0.18, steepness: 0.10 },
  { angle: 0.1, length: 9.5, amplitude: 0.08, steepness: 0.06 }
];

export const WAVE_COUNT = WAVE_DESIGN.length;
/** Vagas no total: principais (0..5) e secundárias de transição (6..11). */
export const WAVE_SLOTS = WAVE_COUNT * 2;

const TWO_PI = 2 * Math.PI;
const K_UNIT = TWO_PI / WORLD_SIZE;
/** Dispersão usada desde sempre: w = 0,85·sqrt(g·k). */
export const waveOmega = (k: number): number => Math.sqrt(9.8 * k) * 0.85;

export interface LatticeWave {
  /** Índices inteiros do vetor de onda: k·D = 2π(m, n)/W (m em x, n em z). */
  m: number;
  n: number;
  /** Direção unitária (cos, sen) e número de onda |k| = 2π·|(m, n)|/W. */
  dx: number;
  dy: number;
  k: number;
  w: number;
  /** Comprimento e ângulo efetivos. */
  length: number;
  angle: number;
  /** Erros em relação ao pedido: comprimento relativo (fração) e ângulo (rad, assinado, em (-π, π]). */
  errLength: number;
  errAngle: number;
}

export const angleDiff = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Tolerâncias de projeto: comprimento 0,5% e ângulo 0,3° (a escolha minimiza o pior dos dois erros em relação à tolerância). */
const TOL_LEN = 0.005;
const TOL_ANG = (0.3 * Math.PI) / 180;

const cache = new Map<string, LatticeWave>();

/** Vetor (m, n) da rede que melhor aproxima uma onda de `length` m na direção `angle` rad. */
export function latticeWave(angle: number, length: number): LatticeWave {
  const key = `${angle.toFixed(9)}|${length}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = WORLD_SIZE / length;
  const m0 = Math.round(r * Math.cos(angle));
  const n0 = Math.round(r * Math.sin(angle));
  let best: LatticeWave | null = null;
  let bestCost = Infinity;
  for (let dm = -6; dm <= 6; dm++) {
    for (let dn = -6; dn <= 6; dn++) {
      const m = m0 + dm;
      const n = n0 + dn;
      if (m === 0 && n === 0) continue;
      const mag = Math.hypot(m, n);
      const len = WORLD_SIZE / mag;
      const ang = Math.atan2(n, m);
      const eL = len / length - 1;
      const eA = angleDiff(ang, angle);
      // Norma do máximo (o pior dos dois erros em relação à tolerância) e, de desempate, a soma dos quadrados
      const nL = Math.abs(eL) / TOL_LEN;
      const nA = Math.abs(eA) / TOL_ANG;
      const cost = Math.max(nL, nA) + 0.01 * (nL * nL + nA * nA);
      if (cost < bestCost) {
        bestCost = cost;
        const k = K_UNIT * mag;
        best = { m, n, dx: m / mag, dy: n / mag, k, w: waveOmega(k), length: len, angle: ang, errLength: eL, errAngle: eA };
      }
    }
  }
  cache.set(key, best as LatticeWave);
  return best as LatticeWave;
}

/** As 6 ondas na posição de repouso (swell = 0): as de DEFAULT_WAVE_PARAMS quantizadas à rede. */
export const BASE_LATTICE: readonly LatticeWave[] = WAVE_DESIGN.map((d) => latticeWave(d.angle, d.length));

/** Uma vaga de onda pronta para somar: direção, número de onda, frequência e amplitude/steepness já com o peso da transição. */
export interface WaveSlot {
  dx: number;
  dy: number;
  k: number;
  w: number;
  A: number;
  s: number;
}

/** Vagas atuais (compartilhadas pela CPU e copiadas para a GPU). `waveState.active` = 6 (repouso) ou 12 (em transição). */
export const waveSlots: WaveSlot[] = Array.from({ length: WAVE_SLOTS }, () => ({ dx: 1, dy: 0, k: 1, w: 1, A: 0, s: 0 }));
export const waveState = { active: WAVE_COUNT, version: 0 };

/** Histerese (rad) antes de trocar de vetor da rede e duração (s) da transição de amplitude. */
export const SWELL_HYSTERESIS = (0.75 * Math.PI) / 180;
export const SWELL_FADE_SECONDS = 4;

interface Lane {
  cur: LatticeWave;
  nxt: LatticeWave | null;
  f: number;
}
const lanes: Lane[] = BASE_LATTICE.map((cur) => ({ cur, nxt: null, f: 0 }));

function fill(slot: WaveSlot, lw: LatticeWave, weight: number, d: WaveDesign): void {
  slot.dx = lw.dx;
  slot.dy = lw.dy;
  slot.k = lw.k;
  slot.w = lw.w;
  slot.A = d.amplitude * weight;
  slot.s = d.steepness * weight;
}

function refresh(): void {
  let fading = false;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const lane = lanes[i];
    const d = WAVE_DESIGN[i];
    if (lane.nxt) {
      fading = true;
      // Potência constante (cos² + sen² = 1): a energia do mar não cai no meio da troca
      const a = Math.cos(lane.f * Math.PI * 0.5);
      const b = Math.sin(lane.f * Math.PI * 0.5);
      fill(waveSlots[i], lane.cur, a, d);
      fill(waveSlots[WAVE_COUNT + i], lane.nxt, b, d);
    } else {
      fill(waveSlots[i], lane.cur, 1, d);
      waveSlots[WAVE_COUNT + i].A = 0;
      waveSlots[WAVE_COUNT + i].s = 0;
    }
  }
  waveState.active = fading ? WAVE_SLOTS : WAVE_COUNT;
  waveState.version++;
}

/** Ângulo-alvo da onda i com o mar girado por `offset` rad. */
const targetAngle = (i: number, offset: number): number => WAVE_DESIGN[i].angle + offset;

/** Vai direto (sem transição) ao vetor da rede mais próximo de cada onda girada por `offset` rad. Com 0 volta às ondas base. */
export function snapWaveHeading(offset: number): void {
  for (let i = 0; i < WAVE_COUNT; i++) {
    lanes[i].cur = latticeWave(targetAngle(i, offset), WAVE_DESIGN[i].length);
    lanes[i].nxt = null;
    lanes[i].f = 0;
  }
  refresh();
}

/**
 * Acompanha o mar girando (offset em rad) sem sair da rede: quando o vetor atual de uma onda se afasta mais que a
 * histerese do ângulo-alvo, a vaga secundária assume o vizinho mais próximo e as amplitudes trocam em SWELL_FADE_SECONDS.
 */
export function stepWaveHeading(offset: number, dt: number): void {
  let changed = false;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const lane = lanes[i];
    if (lane.nxt) {
      lane.f += dt / SWELL_FADE_SECONDS;
      if (lane.f >= 1) {
        lane.cur = lane.nxt;
        lane.nxt = null;
        lane.f = 0;
      }
      changed = true;
    } else if (Math.abs(angleDiff(lane.cur.angle, targetAngle(i, offset))) > SWELL_HYSTERESIS) {
      lane.nxt = latticeWave(targetAngle(i, offset), WAVE_DESIGN[i].length);
      lane.f = 0;
      changed = true;
    }
  }
  if (changed) refresh();
}

/** Inicializa as vagas nas ondas base. */
snapWaveHeading(0);

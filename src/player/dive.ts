import { HULL_B, HULL_S, HULL_W } from '../ship/build/hull';

/**
 * Mergulho: regras puras (sem cena) do nado submerso, do fôlego e do casco do navio visto por baixo d'água.
 *
 * Embaixo d'água `playerState.y` segue a mesma convenção do nado na superfície: os olhos ficam a `SWIM_EYE` acima
 * dele (na superfície, y = água − 1,0 e olhos = água + 0,16).
 */
export const DIVE = {
  /** Olhos acima de `playerState.y` nadando (superfície e mergulho). */
  SWIM_EYE: 1.16,
  /** Os olhos ficam pelo menos isto acima do fundo (o corpo deitado, nadando rente ao chão). */
  EYE_OVER_GROUND: 0.45,
  /** Folga dos olhos até um teto (laje do píer, convés de um naufrágio). */
  EYE_UNDER_CEILING: 0.25,
  /** Velocidade de nado submerso (m/s): normal e acelerado. */
  SPEED: 1.35,
  SPRINT: 2.4,
  /** Subida e descida pelos botões (m/s). */
  VERTICAL: 1.5,
  /** Empuxo: sem nadar, o corpo sobe devagar (m/s). */
  BUOYANCY: 0.18,
  /** Subida forçada quando o fôlego acaba (m/s). */
  RESCUE_RISE: 2.6,
  /** Mergulho de pato: impulso para baixo ao afundar a partir da superfície (m/s). */
  DUCK_DIVE: 2.4,
  /** Caindo na água mais rápido que isto (m/s), o corpo afunda antes de voltar à tona. */
  PLUNGE_SPEED: 5.5,
  /** Depois de afundar caindo, sem nadar, volta à tona a esta velocidade (m/s). */
  PLUNGE_RISE: 1.2,
  /** Os olhos passam desta altura abaixo da onda: está submerso. */
  SURFACE_EPS: 0.08,
  /** Fôlego cheio dura isto (s) nadando normal; acelerando gasta `SPRINT_DRAIN` vezes mais. */
  BREATH: 45,
  SPRINT_DRAIN: 1.8,
  /** Na superfície o fôlego enche de vazio a cheio nisto (s). */
  REFILL: 6,
} as const;

/** Fôlego (0..1) depois de `dt` segundos: gasta embaixo d'água e enche respirando na superfície. */
export function stepBreath(o2: number, dt: number, under: boolean, sprint: boolean): number {
  if (under) return Math.max(0, o2 - (dt / DIVE.BREATH) * (sprint ? DIVE.SPRINT_DRAIN : 1));
  return Math.min(1, o2 + dt / DIVE.REFILL);
}

/** Direção de nado submerso para onde se olha: `pit` > 0 olha para cima (giro x da câmera). */
export function swimDirection(yaw: number, pit: number, f: number, r: number): { x: number; y: number; z: number } {
  const sn = Math.sin(yaw);
  const cs = Math.cos(yaw);
  const cp = Math.cos(pit);
  const sp = Math.sin(pit);
  return {
    x: -sn * cp * f + cs * r,
    y: sp * f,
    z: -cs * cp * f - sn * r,
  };
}

const lerpStation = (a: readonly number[], z: number) => {
  const n = a.length - 1;
  const f = Math.max(0, Math.min(n - 1e-6, (z + 6) / 1.2));
  const i = Math.floor(f);
  const t = f - i;
  return a[i] * (1 - t) + a[i + 1] * t;
};

/** Fundo da quilha (y local do navio) na estação `z`. */
export function keelAt(z: number): number {
  return lerpStation(HULL_B, z);
}

/** Meia largura do casco (local) na estação `z` e altura `y`: a mesma forma de `buildHull`. */
export function hullHalfWidth(z: number, y: number): number {
  const b = lerpStation(HULL_B, z);
  const s = lerpStation(HULL_S, z);
  const u = Math.max(0, Math.min(1, (y - b) / (s - b)));
  return lerpStation(HULL_W, z) * (0.2 + 0.8 * Math.pow(u, 0.6));
}

/** Popa e proa do casco (z local). */
const HULL_Z0 = -6;
const HULL_Z1 = 6;

/**
 * Mergulhador (olhos em `lx, ly, lz`, no sistema local do navio, raio `r`) contra o casco: fora dele não muda nada;
 * colado no fundo, é empurrado para baixo da quilha; no costado, para o lado. Devolve true se mexeu em `out`.
 */
export function pushOutOfHull(lx: number, ly: number, lz: number, r: number, out: { x: number; y: number; z: number }): boolean {
  out.x = lx;
  out.y = ly;
  out.z = lz;
  if (lz < HULL_Z0 - r || lz > HULL_Z1 + r) return false;
  const z = Math.max(HULL_Z0, Math.min(HULL_Z1, lz));
  const keel = keelAt(z);
  // O corpo vai de 0,35 m abaixo dos olhos até a cabeça
  if (ly + 0.25 < keel || ly > lerpStation(HULL_S, z) + 1) return false;
  const hw = hullHalfWidth(z, ly);
  if (Math.abs(lx) >= hw + r) return false;
  const gapSide = hw + r - Math.abs(lx);
  const gapDown = ly + 0.25 - keel + 0.05;
  // Sai pelo caminho mais curto: por baixo da quilha ou pelo costado
  if (gapDown < gapSide) out.y = keel - 0.3;
  else out.x = (lx < 0 ? -1 : 1) * (hw + r);
  return true;
}

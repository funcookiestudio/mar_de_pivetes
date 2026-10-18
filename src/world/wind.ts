/**
 * wind.ts — Sistema de vento (núcleo puro, sem dependências do jogo).
 *
 * Convenções (iguais às do updShipPhysics):
 *  - vx, vz = velocidade do AR no mundo (para onde o vento SOPRA).
 *  - ang    = atan2(vx, vz). Mesma convenção do `wang` (sin -> X, cos -> Z).
 *  - Com hd = 0 o navio anda para +Z; vento com ang = 0 sopra para +Z (vento de popa).
 *
 * O vento tem 3 camadas:
 *  1. Global: direção/velocidade base + oscilações lentas (viradas e calmarias).
 *  2. Espacial: campo de rajadas que viaja com o vento (manchas de vento no mar).
 *  3. Acoplamento com o mar: altura das ondas segue a força do vento com inércia.
 */

import { snapWavenumber } from '../core/torus';

export interface WindConfig {
  /** Direção base para onde o vento sopra (rad). */
  dir: number;
  /** Velocidade base (mesma unidade usada em updShipPhysics, ~ 4..14). */
  speed: number;
  /** 0..1 — intensidade das rajadas (espaciais e temporais). */
  gustiness: number;
  /** 0..1 — quanto a direção oscila/vira ao longo do tempo. */
  shiftiness: number;
  /** Variação lenta automática de direção e força. */
  auto: boolean;
  /** Limites de segurança. */
  minSpeed: number;
  maxSpeed: number;
}

export interface WindSample {
  vx: number;
  vz: number;
  speed: number;
  ang: number;
  /** -1..1: >0 rajada (vento mais forte), <0 calmaria local. */
  gust: number;
}

export const WIND_CFG: WindConfig = {
  dir: 0,
  speed: 8,
  gustiness: 0.5,
  shiftiness: 0.4,
  auto: false,
  minSpeed: 0,
  maxSpeed: 22
};

/** Estado global do vento (lido pelo jogo). */
export const WIND = {
  t: 0,
  /** Direção/velocidade globais já com oscilações (sem rajada espacial). */
  baseAng: 0,
  baseSpeed: 8,
  /** Amostra no ponto do navio (último updWind). */
  ang: 0,
  speed: 8,
  vx: 0,
  vz: 0,
  gust: 0,
  /** Escala Beaufort (0..12) do vento no navio. */
  beaufort: 0,
  /** Amplitude de onda sugerida (suavizada) -> use em SEAS.amp. */
  seaAmp: 1
};

/** `seaAmp` com o vento padrão (speed 8): o mar fica na altura que o jogador escolheu. */
const NEUTRAL_SEA_AMP = 0.35 + 0.075 * 8;
/** Máxima rotação do mar por segundo (rad/s), para as ondas não "girarem" de repente. */
const MAX_SWELL_TURN = 0.04;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Números de onda do campo de rajadas, na rede do toro (múltiplos de 2π/W): o campo é periódico em W nos dois eixos. */
const GK = {
  a1: snapWavenumber(0.021), b1: snapWavenumber(0.017),
  a2: snapWavenumber(-0.013), b2: snapWavenumber(0.024),
  a3: snapWavenumber(0.047), b3: snapWavenumber(-0.039),
  a4: snapWavenumber(0.03), b4: snapWavenumber(-0.02)
};

/**
 * Campo de rajadas: padrões que são carregados pelo vento (advecção).
 * Mundo em toro (etapa 2): todas as senoides têm número de onda na rede 2π(m,n)/W, então gustField(x, z) =
 * gustField(x + W, z) = gustField(x, z + W) em qualquer instante (servidor e clientes concordam com a posição canônica,
 * e cruzar a emenda não salta). A posição pode entrar com ou sem embrulhar.
 */
function gustField(x: number, z: number): { g: number; g2: number } {
  const ux = Math.sin(WIND.baseAng);
  const uz = Math.cos(WIND.baseAng);
  const drift = WIND.baseSpeed * 0.55;
  const ax = x - ux * drift * WIND.t;
  const az = z - uz * drift * WIND.t;
  const s1 = Math.sin(ax * GK.a1 + az * GK.b1 + 1.3);
  const s2 = Math.sin(ax * GK.a2 + az * GK.b2 + 4.1);
  const s3 = Math.sin(ax * GK.a3 + az * GK.b3 + 2.2);
  const g = clamp(0.6 * s1 * s2 * 1.6 + 0.4 * s3, -1, 1);
  const g2 = Math.sin(ax * GK.a4 + az * GK.b4 + 5.7);
  return { g, g2 };
}

/** Vento em qualquer ponto do mundo (use para velas, bandeiras, partículas, NPCs). */
export function sampleWind(x: number, z: number, out?: WindSample): WindSample {
  const { g, g2 } = gustField(x, z);
  const gu = WIND_CFG.gustiness;
  const speed = clamp(WIND.baseSpeed * (1 + g * gu * 0.55), WIND_CFG.minSpeed, WIND_CFG.maxSpeed * 1.3);
  const ang = WIND.baseAng + g2 * gu * 0.3;
  const r = out ?? ({} as WindSample);
  r.speed = speed;
  r.ang = ang;
  r.vx = Math.sin(ang) * speed;
  r.vz = Math.cos(ang) * speed;
  r.gust = g;
  return r;
}

const _s = {} as WindSample;

/**
 * Chame uma vez por frame ANTES de updShipPhysics. Com `at` (relógio da sala, em s), as viradas e rajadas seguem
 * esse tempo em vez de avançar sozinhas, para todos na sala terem o mesmo vento.
 * Retorna os valores prontos para passar à física: (vwx, vwz, wang).
 */
export function updWind(dt: number, shipX: number, shipZ: number, at: number | null = null) {
  WIND.t = at ?? WIND.t + dt;
  const t = WIND.t;

  if (WIND_CFG.auto) {
    WIND_CFG.dir = wrap(WIND_CFG.dir + dt * 0.03 * Math.sin(t * 0.02));
  }

  // 1. Camada global: viradas e calmarias lentas
  const sh = WIND_CFG.shiftiness;
  const gu = WIND_CFG.gustiness;
  const shift = (Math.sin(t * 0.043) + 0.6 * Math.sin(t * 0.117 + 2) + 0.3 * Math.sin(t * 0.29 + 4)) / 1.9;
  const puff = (Math.sin(t * 0.29) + 0.6 * Math.sin(t * 0.71 + 1)) / 1.6;
  const swell = WIND_CFG.auto ? 1 + 0.35 * Math.sin(t * 0.02) : 1;
  WIND.baseAng = WIND_CFG.dir + sh * 0.45 * shift;
  WIND.baseSpeed = clamp(WIND_CFG.speed * swell * (1 + gu * 0.22 * puff), WIND_CFG.minSpeed, WIND_CFG.maxSpeed);

  // 2. Camada espacial no navio
  sampleWind(shipX, shipZ, _s);
  WIND.ang = _s.ang;
  WIND.speed = _s.speed;
  WIND.vx = _s.vx;
  WIND.vz = _s.vz;
  WIND.gust = _s.gust;
  WIND.beaufort = clamp(Math.round(Math.pow(_s.speed / 0.836, 2 / 3)), 0, 12);

  // 3. Mar acompanha o vento com inércia (~8 s)
  const seaTarget = seaAmpForWind(WIND.baseSpeed);
  WIND.seaAmp += (seaTarget - WIND.seaAmp) * (1 - Math.exp(-dt / 8));

  return { vwx: WIND.vx, vwz: WIND.vz, wang: WIND.ang };
}

/** Altura de mar que o vento sustenta (para onde `WIND.seaAmp` tende com o tempo). */
export function seaAmpForWind(speed: number): number {
  return clamp(0.35 + 0.075 * speed, 0.25, 2.0);
}

/** Multiplicador da altura de onda pedida pelo jogador: mar mais alto com vento forte, mais baixo na calmaria. */
export function windSeaFactor(seaAmp = WIND.seaAmp): number {
  return clamp(seaAmp / NEUTRAL_SEA_AMP, 0.5, 1.6);
}

/**
 * Gira a direção do mar rumo à do vento (com vento padrão, ang = 0, o mar fica como está).
 * Cada onda vem na direção (cos φ, sin φ) em (x, z) e o vento em (sin ang, cos ang): φ = π/2 - ang.
 */
export function stepSwellHeading(current: number, dt: number, windAng = WIND.baseAng): number {
  const diff = wrap(-windAng - current);
  const maxStep = MAX_SWELL_TURN * dt;
  return wrap(current + clamp(diff * (1 - Math.exp(-dt / 20)), -maxStep, maxStep));
}

/** Define o vento (ang = para onde sopra, rad; speed = força). */
export function setWind(ang: number, speed: number) {
  WIND_CFG.dir = wrap(ang);
  WIND_CFG.speed = clamp(speed, WIND_CFG.minSpeed, WIND_CFG.maxSpeed);
}

/** Ângulo ideal da verga redonda (x.rg.t) para o vento atual — útil p/ auto-trim e IA. */
export function idealYardAngle(hd: number, vwx = WIND.vx, vwz = WIND.vz, maxA = 1.2): number {
  const ch = Math.cos(hd);
  const sh = Math.sin(hd);
  const wlx = vwx * ch - vwz * sh;
  const wlz = vwx * sh + vwz * ch;
  return clamp(Math.atan2(wlx, wlz), -maxA, maxA);
}

/** Curva de potência das velas por ângulo do vento verdadeiro (graus; 0 = de proa, 180 = de popa). */
const SAIL_POWER_CURVE: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [30, 0], [55, 0.55], [90, 1], [130, 1], [150, 1.6], [180, 2.3]
];

/**
 * Fração (0..1) da força propulsora que as velas entregam para um dado ângulo do vento verdadeiro.
 * Zona morta (< 30°): as velas só batem pano; o rendimento chega ao máximo no través/largo; na popa o fator passa de 1 para compensar o vento aparente fraco.
 */
export function sailPowerFactor(twaDeg: number): number {
  const a = clamp(Math.abs(twaDeg), 0, 180);
  for (let i = 1; i < SAIL_POWER_CURVE.length; i++) {
    const [a1, p1] = SAIL_POWER_CURVE[i];
    if (a <= a1) {
      const [a0, p0] = SAIL_POWER_CURVE[i - 1];
      return p0 + ((p1 - p0) * (a - a0)) / (a1 - a0);
    }
  }
  return SAIL_POWER_CURVE[SAIL_POWER_CURVE.length - 1][1];
}

/** Ponto de vela: ângulo do vento relativo à proa (0 = de proa, 180 = de popa). */
export function pointOfSail(hd: number, windAng = WIND.ang) {
  const twa = Math.abs(wrap(windAng - hd + Math.PI)) * (180 / Math.PI);
  const name =
    twa < 45 ? 'Zona morta (contra o vento)' :
    twa < 70 ? 'Bolina' :
    twa < 110 ? 'Través' :
    twa < 150 ? 'Largo' : 'Popa';
  return { twa, name };
}

/**
 * Relógio do mar compartilhado: quando conectado, ondas, vento e hora do dia saem da hora do servidor desde o início
 * do relógio da sala (`welcome.epoch`), então todos veem o mesmo mar. Sem servidor, `sharedSeaTime()` é null e cada
 * sistema avança sozinho como antes.
 */

let source: (() => number | null) | null = null;

/** Liga (ou desliga, com null) a fonte do relógio: segundos desde o início do relógio da sala. */
export function setSeaClockSource(fn: (() => number | null) | null): void {
  source = fn;
}

/** Segundos desde o início do relógio da sala, ou null sem servidor. */
export function sharedSeaTime(): number | null {
  return source ? source() : null;
}

/**
 * Tempo das ondas a partir do relógio da sala. O shader usa float32: o tempo dá a volta a cada 4 h para não perder
 * precisão (o mar "pula" uma vez nesse intervalo, igual para todos).
 */
export const WAVE_WRAP = 4 * 3600;
export const waveTime = (t: number): number => t % WAVE_WRAP;

/** Dia compartilhado: mesma duração e hora inicial do jogo sozinho (App: 300 s, 6h). */
export const SHARED_DAY_SEC = 300;
export const SHARED_START_HOUR = 6;
export const sharedHour = (t: number): number => (SHARED_START_HOUR + (t * 24) / SHARED_DAY_SEC) % 24;
/** Fase da lua: um ciclo a cada 8 dias (como no `DayNightCycle`). */
export const sharedMoonPhase = (t: number): number => (0.55 + t / (SHARED_DAY_SEC * 8)) % 1;

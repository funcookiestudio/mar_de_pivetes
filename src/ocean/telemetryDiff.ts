import type { NavTelemetry, TerrainStats } from './OceanScene';

/**
 * Detecção de mudança da telemetria: o jogo publica a ~10 Hz, mas a interface só precisa re-renderizar quando algo que
 * ela mostra muda de verdade. Valores contínuos são quantizados (o que a tela exibe é arredondado de qualquer jeito).
 */

/**
 * Degraus de quantização do que a interface mostra: a velocidade do vento (m/s) só aparece na dica da bússola; a
 * direção dele (graus) gira o ponteiro, que já é suavizado (`useSmoothRotation`), então 2° é imperceptível. A velocidade
 * do navio (`speedKnots`) não aparece em nenhuma tela e fica de fora da comparação.
 */
export const WIND_STEP = 1;
export const WIND_DIR_STEP = 2;
/** Degrau da hora do dia (h) que vai para o controle deslizante dos Ajustes (≈3 s de jogo com o dia de 5 min). */
export const HOUR_STEP = 0.25;

export const quantize = (v: number, step: number): number => Math.round(v / step) * step;

/** True se algum campo exibido de `a` difere do de `b` (vento quantizado; velocidade do navio ignorada). */
export function navChanged(a: NavTelemetry | undefined, b: NavTelemetry): boolean {
  if (!a) return true;
  return (
    a.headingDeg !== b.headingDeg ||
    quantize(a.windSpeed, WIND_STEP) !== quantize(b.windSpeed, WIND_STEP) ||
    quantize(a.windDirDeg, WIND_DIR_STEP) !== quantize(b.windDirDeg, WIND_DIR_STEP) ||
    a.beaufort !== b.beaufort ||
    a.pointOfSail !== b.pointOfSail ||
    a.anchorDown !== b.anchorDown ||
    a.anchorSet !== b.anchorSet ||
    a.playerMode !== b.playerMode ||
    a.sailsPercent !== b.sailsPercent ||
    a.isFpv !== b.isFpv
  );
}

export const terrainStatsChanged = (a: TerrainStats, b: TerrainStats): boolean =>
  a.chunks !== b.chunks || a.edits !== b.edits;

/**
 * Hora para o estado do React: devolve `prev` (nenhum render) enquanto `current` cai no mesmo degrau de `HOUR_STEP`, e o
 * valor exato `current` quando cruza para outro. Assim um valor escolhido à mão no controle deslizante não é "arredondado".
 */
export function nextHour(prev: number, current: number): number {
  return quantize(prev, HOUR_STEP) === quantize(current, HOUR_STEP) ? prev : current;
}

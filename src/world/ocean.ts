import { snapWaveHeading, stepWaveHeading, waveSlots, waveState } from './waveLattice';
import { SEAS } from '../core/state';
import { shoalFactor } from './sea/shoaling';

/**
 * Gira todas as ondas (CPU) por `offset` rad em relação aos ângulos de projeto, direto e sem transição (testes, reinício).
 * As ondas ficam na rede k·D = 2π(m,n)/W (ver waveLattice.ts): o resultado continua periódico em W.
 */
export function setWaveHeading(offset: number): void {
  snapWaveHeading(offset);
}

/** Acompanha o mar girando com o vento, com troca suave entre vetores da rede (ver waveLattice.ts). */
export const followWaveHeading = stepWaveHeading;

/**
 * Calcula a altura da água H(x, z) no mundo no instante atual de SEAS.wt.
 * Avalia analiticamente a mesma soma de ondas de Gerstner calculada na GPU pelo wavesShader.
 *
 * Mundo em toro (etapa 2): as ondas estão na rede k·D = 2π(m,n)/W, então H(x, z) = H(x + W, z) = H(x, z + W) em qualquer
 * instante e a GPU (mesmos uniformes) concorda. Por isso a posição entra sem embrulhar: não precisa, e dá o mesmo valor.
 * O raso (`shoalFactor`) usa o terreno, que já é periódico.
 */
export function waveHeightAt(x: number, z: number, t: number = SEAS.wt): number {
  const ampScale = SEAS.amp * shoalFactor(x, z);
  let height = 0;

  for (let i = 0; i < waveState.active; i++) {
    const wave = waveSlots[i];
    const ph = wave.k * (wave.dx * x + wave.dy * z) - wave.w * t;
    height += wave.A * ampScale * Math.sin(ph);
  }

  return height;
}

/**
 * Retorna a altura e o deslocamento horizontal completo das ondas de Gerstner.
 */
export function getWaveDisplacement(x: number, z: number, t: number = SEAS.wt): { x: number; y: number; z: number } {
  const shoal = shoalFactor(x, z);
  const ampScale = SEAS.amp * shoal;
  // Igual à GPU: o deslocamento horizontal é multiplicado pelo raso e o chop usa min(uH, 1) sem o raso
  const chopScale = SEAS.chop * Math.min(SEAS.amp, 1.0) * shoal;
  let dx = 0;
  let dy = 0;
  let dz = 0;

  for (let i = 0; i < waveState.active; i++) {
    const wave = waveSlots[i];
    const ph = wave.k * (wave.dx * x + wave.dy * z) - wave.w * t;
    const sn = Math.sin(ph);
    const cs = Math.cos(ph);

    dy += wave.A * ampScale * sn;
    const dispH = (wave.s * chopScale / wave.k) * cs;
    dx += wave.dx * dispH;
    dz += wave.dy * dispH;
  }

  return { x: dx, y: dy, z: dz };
}

import { DEFAULT_WAVE_PARAMS } from '../ocean/OceanMesh';
import { SEAS } from '../core/state';
import { shoalFactor } from './sea/shoaling';

interface WaveCache {
  dx: number;
  dy: number;
  k: number;
  w: number;
  A: number;
  s: number;
}

// Pré-computa parâmetros das ondas para avaliação rápida na CPU em 60fps
const waveCache: WaveCache[] = DEFAULT_WAVE_PARAMS.map(({ angle, length, amplitude, steepness }) => {
  const k = (2 * Math.PI) / length;
  const w = Math.sqrt(9.8 * k) * 0.85;
  return {
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    k,
    w,
    A: amplitude,
    s: steepness
  };
});

/**
 * Calcula a altura da água H(x, z) no mundo no instante atual de SEAS.wt.
 * Avalia analiticamente a mesma soma de ondas de Gerstner calculada na GPU pelo wavesShader.
 */
export function waveHeightAt(x: number, z: number, t: number = SEAS.wt): number {
  const ampScale = SEAS.amp * shoalFactor(x, z);
  let height = 0;

  for (let i = 0; i < waveCache.length; i++) {
    const wave = waveCache[i];
    const ph = wave.k * (wave.dx * x + wave.dy * z) - wave.w * t;
    height += wave.A * ampScale * Math.sin(ph);
  }

  return height;
}

/**
 * Retorna a altura e o deslocamento horizontal completo das ondas de Gerstner.
 */
export function getWaveDisplacement(x: number, z: number, t: number = SEAS.wt): { x: number; y: number; z: number } {
  const ampScale = SEAS.amp * shoalFactor(x, z);
  const chopScale = SEAS.chop * Math.min(ampScale, 1.0);
  let dx = 0;
  let dy = 0;
  let dz = 0;

  for (let i = 0; i < waveCache.length; i++) {
    const wave = waveCache[i];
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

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

const baseAngles = DEFAULT_WAVE_PARAMS.map(w => w.angle);

/** Gira todas as ondas (CPU) por `offset` rad em relação aos ângulos de DEFAULT_WAVE_PARAMS. */
export function setWaveHeading(offset: number): void {
  for (let i = 0; i < waveCache.length; i++) {
    waveCache[i].dx = Math.cos(baseAngles[i] + offset);
    waveCache[i].dy = Math.sin(baseAngles[i] + offset);
  }
}

/**
 * Calcula a altura da água H(x, z) no mundo no instante atual de SEAS.wt.
 * Avalia analiticamente a mesma soma de ondas de Gerstner calculada na GPU pelo wavesShader.
 *
 * Mundo em toro (etapa 1): a posição entra SEM embrulhar de propósito. As ondas atuais não são periódicas em W e a GPU
 * também recebe a posição sem embrulhar; embrulhar só aqui abriria um degrau entre CPU e GPU na emenda. A etapa 2
 * quantiza as ondas na rede k·D = 2π(m,n)/W (CPU = GPU) e então o embrulho passa a ser inofensivo. O raso
 * (`shoalFactor`) usa o terreno, que já é periódico.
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
  const shoal = shoalFactor(x, z);
  const ampScale = SEAS.amp * shoal;
  // Igual à GPU: o deslocamento horizontal é multiplicado pelo raso e o chop usa min(uH, 1) sem o raso
  const chopScale = SEAS.chop * Math.min(SEAS.amp, 1.0) * shoal;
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

/**
 * Chão puro para a balística (sem three, sem navegador, sem o gerenciador de terreno): o servidor e o jogo usam a mesma
 * conta para saber onde uma bala para. Terreno = `baseH` (relevo procedural + ilhas desenhadas) SEM as edições dos
 * jogadores; água = soma das ondas da rede (`waveLattice`) no estado de repouso (sem a transição do swell) com a
 * amplitude padrão e o raso pelo mesmo terreno. O cliente pode somar edições e ondas ao vivo só para o visual.
 */
import { wrapDelta } from '../../core/torus';
import { ISLET_MAX_Y } from '../islands/isletLayout';
import { TERRAIN_LANDMARKS } from '../islands/landmarks';
import { WAVE_COUNT, WAVE_DESIGN, waveSlots } from '../waveLattice';
import { baseH } from './heightField';

/** Amplitude do mar que o servidor assume (o `SEAS.amp` do cliente varia com o vento). */
export const SERVER_SEA_AMP = 1;
/** Parâmetros do raso (iguais a `world/sea/shoaling.ts`). */
const SHOAL_MIN = 0.1, SHOAL_DEPTH = 7;
/** Fundo do mar aberto: longe de qualquer ilha o chão fica sempre abaixo das ondas. */
export const OPEN_SEA_FLOOR = -30;

/**
 * Maior altura (m) do terreno de cada ilha desenhada (com folga; um teste confere contra o relevo). Quando a bala voa
 * acima disso a conta de chão é pulada: é o que mantém o custo do tiro baixo (o `baseH` de uma ilha custa alguns µs).
 */
export const LANDMARK_MAX_Y: Readonly<Record<string, number>> = {
  pirate: 24, caveira: 12, lua: 8, volcano: 24, kraken: 8, marinha: 24,
};
export const MAX_TERRAIN_Y = 24;
/** Maior altura possível de onda (m). */
export const MAX_WAVE_Y = WAVE_DESIGN.reduce((s, d) => s + d.amplitude, 0) * SERVER_SEA_AMP;

/** Teto do terreno da ilha cujo alcance contém (x, z), ou -Infinity se não há nenhuma. */
function landmarkCap(x: number, z: number): number {
  for (const L of TERRAIN_LANDMARKS) {
    const dx = wrapDelta(L.x, x), dz = wrapDelta(L.z, z);
    if (dx * dx + dz * dz <= L.reach * L.reach) return LANDMARK_MAX_Y[L.id] ?? (L.id.startsWith('islet') ? ISLET_MAX_Y : MAX_TERRAIN_Y);
  }
  return -Infinity;
}
const nearLandmark = (x: number, z: number): boolean => landmarkCap(x, z) > -Infinity;

/** Altura do terreno em (x, z) sem edições; longe das ilhas, o fundo do mar aberto. */
export function terrainHeightPure(x: number, z: number): number {
  return nearLandmark(x, z) ? baseH(x, z) : OPEN_SEA_FLOOR;
}

/** Soma das ondas de repouso em (x, z) no tempo `t` (s, já com `waveTime`), com o fator de raso `shoal`. */
function waves(x: number, z: number, t: number, shoal: number): number {
  const amp = SERVER_SEA_AMP * shoal;
  let h = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const w = waveSlots[i];
    h += w.A * amp * Math.sin(w.k * (w.dx * x + w.dy * z) - w.w * t);
  }
  return h;
}

const shoalOf = (terrain: number): number => {
  const k = Math.min(1, Math.max(0, -terrain / SHOAL_DEPTH));
  return SHOAL_MIN + (1 - SHOAL_MIN) * k * k * (3 - 2 * k);
};

/** Altura da água em (x, z) no tempo `t` das ondas. Igual a `ocean.waveHeightAt` no repouso. */
export function waveHeightPure(x: number, z: number, t: number): number {
  return waves(x, z, t, nearLandmark(x, z) ? shoalOf(baseH(x, z)) : 1);
}

/** Onde a bala para: max(terreno, água). Com `y` acima de tudo que existe ali, pula a conta. Uma só `baseH` por chamada. */
export function groundHeightPure(x: number, z: number, t: number, y = -Infinity): number {
  if (y > MAX_TERRAIN_Y) return -Infinity; // corte barato: acima de qualquer ilha e onda
  const cap = landmarkCap(x, z);
  if (cap === -Infinity) return y > MAX_WAVE_Y ? -Infinity : waves(x, z, t, 1);
  if (y > cap && y > MAX_WAVE_Y) return -Infinity;
  const g = baseH(x, z);
  return Math.max(g, waves(x, z, t, shoalOf(g)));
}

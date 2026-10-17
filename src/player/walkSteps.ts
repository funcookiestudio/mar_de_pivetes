import { Audio } from '../core/audio';
import { stepSurface, WADE_HEIGHT, type StepSurface } from '../core/footsteps';
import { ILHAS, archipelagoTerrain } from '../world/archipelago';
import { STEP_HEIGHT, WORLD_COLLIDERS } from '../world/islands/colliders';

/** Velocidade (m/s) da corrida, que dá o passo mais forte. */
const RUN_SPEED = 4.5;

/** Superfície sob os pés em (x, z), com os pés na altura `feet` (para saber se há píer ou assoalho por cima). */
function surfaceUnder(x: number, z: number, feet: number): { surface: StepSurface; depth: number } {
  const terrain = ILHAS.tH(x, z);
  const onStructure = WORLD_COLLIDERS.topAt(x, z, feet + STEP_HEIGHT) > terrain + 0.05;
  const info = archipelagoTerrain.groundInfoAt(x, z);
  const surface = stepSurface({ ...info, onStructure });
  return { surface, depth: surface === 'water' ? Math.max(0, WADE_HEIGHT - info.h) : 0 };
}

/**
 * Toca o passo de um pé que acabou de tocar o chão, no tom da superfície. Quem chama é o balanço da câmera
 * (`walkBob`), para o som cair no mesmo instante em que a cabeça chega ao ponto mais baixo.
 */
export function walkStep(x: number, z: number, feet: number, foot: 'L' | 'R', speed: number): void {
  const { surface, depth } = surfaceUnder(x, z, feet);
  Audio.footstep(surface, { foot, depth, intensity: Math.min(1, speed / (RUN_SPEED * 1.1)) });
}

/** Aterrissagem (de um pulo ou de uma queda) em terra firme: um passo duplo mais forte que o normal. */
export function landStep(x: number, z: number, feet: number, impactSpeed: number): void {
  const { surface, depth } = surfaceUnder(x, z, feet);
  Audio.footstep(surface, { depth, intensity: Math.min(1, 0.6 + Math.abs(impactSpeed) / 14) });
}

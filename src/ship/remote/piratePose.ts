import { AIR_BIT, LAND_BIT, MODE, MODE_MASK } from '../../net/protocol';

/** O que o personagem de outro jogador está fazendo, deduzido do estado que chega e da velocidade que ele tem. */
export type Action = 'idle' | 'walk' | 'run' | 'air' | 'swim' | 'tread' | 'climb';

/** Abaixo disto (m/s) está parado; a partir de `RUN_SPEED` corre. */
export const MOVE_SPEED = 0.3;
export const RUN_SPEED = 3.8;

/**
 * Ação a partir do byte de modo (`MODE` + bits de estado) e da velocidade horizontal (m/s). Na escada fica agarrado
 * (a fase só anda quando sobe ou desce); nadando, parado boia no lugar.
 */
export function actionOf(mode: number, speed: number): Action {
  const m = mode & MODE_MASK;
  if (m === MODE.climb) return 'climb';
  if (m === MODE.swim && !(mode & LAND_BIT) && !(mode & AIR_BIT)) return speed > MOVE_SPEED ? 'swim' : 'tread';
  if (mode & AIR_BIT) return 'air';
  if (speed < MOVE_SPEED) return 'idle';
  return speed < RUN_SPEED ? 'walk' : 'run';
}

/** Distância (m) de um ciclo completo de passos (os dois pés) à velocidade dada. */
export function cycleLength(speed: number): number {
  return 1.4 + 0.25 * Math.max(speed, 0);
}

/** Avança a fase da animação: por distância andada (passos e escada, para o pé não escorregar) ou por tempo. */
export function advancePhase(action: Action, phase: number, dt: number, speed: number, climbSpeed = 0): number {
  const TAU = Math.PI * 2;
  switch (action) {
    case 'walk':
    case 'run':
      return phase + (speed * dt * TAU) / cycleLength(speed);
    case 'climb':
      // Um ciclo (as duas mãos) a cada 0,9 m de subida
      return phase + (Math.abs(climbSpeed) * dt * TAU) / 0.9;
    case 'swim':
      return phase + dt * (5 + speed * 1.2);
    case 'tread':
      return phase + dt * 2.2;
    case 'air':
      return phase + dt * TAU * 0.5;
    default:
      return phase + (dt * TAU) / 3.5;
  }
}

/** Ângulos (rad) das juntas e deslocamento (m) do corpo. Rotação em X positiva leva a ponta do membro para trás (−Z). */
export interface Pose {
  /** Subida do corpo inteiro (balanço do passo, respiração). */
  bob: number;
  /** Inclinação do tronco para a frente, em volta dos quadris (nadando fica quase deitado). */
  lean: number;
  armL: number;
  armR: number;
  /** Abertura lateral dos braços e das pernas (positivo afasta do corpo). */
  armOut: number;
  legL: number;
  legR: number;
  legOut: number;
}

export function poseFor(action: Action, phase: number): Pose {
  const s = Math.sin(phase);
  switch (action) {
    case 'walk':
    case 'run': {
      const run = action === 'run';
      const leg = run ? 0.95 : 0.55;
      const arm = run ? 0.9 : 0.45;
      return {
        bob: (run ? 0.07 : 0.035) * Math.cos(2 * phase),
        lean: run ? 0.22 : 0.05,
        armL: -arm * s,
        armR: arm * s,
        armOut: run ? 0.12 : 0.05,
        legL: leg * s,
        legR: -leg * s,
        legOut: 0.03,
      };
    }
    case 'air':
      return { bob: 0, lean: 0, armL: -1, armR: -1, armOut: 0.5, legL: 0.3, legR: -0.5, legOut: 0.12 };
    case 'swim':
      // Crawl: os braços giram inteiros, um meio ciclo atrás do outro; as pernas batem rápido
      return {
        bob: 0,
        lean: 1.3,
        armL: phase,
        armR: phase + Math.PI,
        armOut: 0.1,
        legL: 0.3 * Math.sin(3 * phase),
        legR: -0.3 * Math.sin(3 * phase),
        legOut: 0.04,
      };
    case 'tread':
      return {
        bob: 0.02 * Math.sin(phase * 0.5),
        lean: 0,
        armL: 0.3 * s,
        armR: -0.3 * s,
        armOut: 1,
        legL: 0.45 * s,
        legR: -0.45 * s,
        legOut: 0.1,
      };
    case 'climb':
      return {
        bob: 0.02 * Math.cos(2 * phase),
        lean: 0.15,
        armL: -2.6 + 0.5 * s,
        armR: -2.6 - 0.5 * s,
        armOut: 0.15,
        legL: -0.5 - 0.4 * s,
        legR: -0.5 + 0.4 * s,
        legOut: 0.05,
      };
    default:
      return { bob: 0.008 * s, lean: 0, armL: 0.04 * s, armR: -0.04 * s, armOut: 0.05, legL: 0, legR: 0, legOut: 0.03 };
  }
}

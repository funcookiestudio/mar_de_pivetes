import { SEAS } from '../../core/state';
import type { SceneSystem } from './types';

/** Relógio do mar: avança o tempo das ondas e sincroniza o estado compartilhado. */
export const seaClockSystem: SceneSystem = {
  name: 'seaClock',
  update(rt, frame) {
    const { dt } = frame;
    // Atualiza tempo de animação das ondas
    rt.uniforms.uT.value += dt;
    SEAS.wt = rt.uniforms.uT.value;
    SEAS.amp = rt.uniforms.uH.value;
    SEAS.chop = rt.uniforms.uC.value;
  },
};

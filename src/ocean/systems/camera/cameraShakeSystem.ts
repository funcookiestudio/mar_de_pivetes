import { archipelagoTerrain } from '../../../world/archipelago';
import { combatShake } from '../ship/combatSystem';
import type { SceneSystem } from '../types';

/** Tremor de câmera causado por explosões. */
export const cameraShakeSystem: SceneSystem = {
  name: 'cameraShake',
  update(rt, frame) {
    // Bala de outro jogador no próprio navio
    if (combatShake.v > 0) {
      const k = combatShake.v * 0.35;
      rt.camera.position.x += (Math.random() - 0.5) * k;
      rt.camera.position.y += (Math.random() - 0.5) * k;
      combatShake.v = Math.max(0, combatShake.v - frame.dt * 2.2);
    }
    // Trepidação de impacto sísmico/explosão (Camera Shake)
    if (archipelagoTerrain.cameraShake > 0) {
      const shake = archipelagoTerrain.cameraShake * 0.45;
      rt.camera.position.x += (Math.random() - 0.5) * shake;
      rt.camera.position.y += (Math.random() - 0.5) * shake;
      rt.camera.position.z += (Math.random() - 0.5) * shake;
    }
  },
};

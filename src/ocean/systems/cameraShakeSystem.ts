import { archipelagoTerrain } from '../../world/archipelago';
import type { SceneSystem } from './types';

/** Tremor de câmera causado por explosões. */
export const cameraShakeSystem: SceneSystem = {
  name: 'cameraShake',
  update(rt) {
    // Trepidação de impacto sísmico/explosão (Camera Shake)
    if (archipelagoTerrain.cameraShake > 0) {
      const shake = archipelagoTerrain.cameraShake * 0.45;
      rt.camera.position.x += (Math.random() - 0.5) * shake;
      rt.camera.position.y += (Math.random() - 0.5) * shake;
      rt.camera.position.z += (Math.random() - 0.5) * shake;
    }
  },
};

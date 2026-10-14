import { debugProfiler, DEBUG_FLAGS } from '../../core/debugProfiler';
import type { SceneSystem } from './types';

/** Lens flare procedural com teste de oclusão. */
export const lensFlareSystem: SceneSystem = {
  name: 'lensFlare',
  update(rt, frame) {
    const { dt } = frame;
    // Atualiza sistema de Lens Flare procedural com teste de oclusão por raycast
    if (DEBUG_FLAGS.lensFlare) {
      const t0LensFlare = performance.now();
      rt.lensFlare.update(
        rt.camera,
        rt.uniforms.uSunD.value,
        rt.uniforms.uSunC.value,
        rt.occluderObjects,
        dt
      );
      debugProfiler.recordTime('lensFlare', performance.now() - t0LensFlare);
    } else if (rt.lensFlare.group.visible) {
      rt.lensFlare.group.visible = false;
    }
  },
};

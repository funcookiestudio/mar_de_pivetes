import * as THREE from 'three';
import type { SceneSystem } from './types';

/** Exposição: adaptação visual ao olhar para o sol. */
export const exposureSystem: SceneSystem = {
  name: 'exposure',
  update(rt, frame) {
    const { dt } = frame;
    // Adaptação visual fisiológica sutil ao olhar para o sol sem sobreexpor o navio
    const sunDotCam = rt.cameraWorldDir.dot(rt.uniforms.uSunD.value);
    const sunElev = rt.uniforms.uSunD.value.y;
    const lookingAtSun = sunDotCam > 0.88 && sunElev > -0.02;

    let targetExposure = 1.0;
    if (lookingAtSun) {
      const alignFactor = THREE.MathUtils.smoothstep(0.88, 0.995, sunDotCam);
      targetExposure = 1.0 + alignFactor * 0.12;
    }

    // Interpolação assimétrica: ofuscamento rápido (~0.6s) e recuperação suave (~1.6s)
    const adaptSpeed = targetExposure > rt.currentExposure ? 3.8 : 1.35;
    rt.currentExposure = THREE.MathUtils.lerp(rt.currentExposure, targetExposure, Math.min(1.0, dt * adaptSpeed));
    rt.renderer.toneMappingExposure = rt.currentExposure;
  },
};

import * as THREE from 'three';
import { cameraState, fpvView, playerState } from '../../../core/state';
import { CABIN } from '../../../ship/build/cabin';
import { HOLD } from '../../../ship/build/hold';
import { WORLD_INTERIORS } from '../../../world/islands/colliders';
import type { SceneSystem } from '../types';

/**
 * Exposição dentro de interiores: os olhos se adaptam ao escuro (de dia a diferença para o lado de fora é maior; à
 * noite os interiores são iluminados pelas lanternas e a adaptação é menor).
 */
export const INDOOR_EXPOSURE = { day: 1.9, night: 1.35 };

/** Quanto (0..1) os olhos do jogador estão num interior: cabine e porão do navio, casas e farol das ilhas. */
export function indoorAmount(): number {
  if (!cameraState.fpv) return 0;
  if (playerState.m === 'ship') {
    const { y, z } = fpvView;
    // Porão: vai escurecendo conforme se desce a escada do alçapão
    const hold = z > HOLD.aft && z < HOLD.fwd ? THREE.MathUtils.smoothstep(-y, -0.1, 0.9) : 0;
    // Cabine: passando pela porta, abaixo do tombadilho
    const cabin = y < 1.25 ? THREE.MathUtils.smoothstep(-z, -CABIN.front - 0.2, -CABIN.front + 0.35) : 0;
    return Math.max(hold, cabin);
  }
  if (playerState.m === 'swim' && !playerState.dive) {
    return WORLD_INTERIORS.contains(playerState.wx, playerState.wz, playerState.y + 1) ? 1 : 0;
  }
  return 0;
}

/** Exposição: adaptação visual ao olhar para o sol e ao entrar e sair de interiores. */
export const exposureSystem: SceneSystem = {
  name: 'exposure',
  update(rt, frame) {
    const { dt } = frame;
    const sunElev = rt.uniforms.uSunD.value.y;
    const indoor = indoorAmount();
    const day = THREE.MathUtils.smoothstep(sunElev, -0.12, 0.2);
    let targetExposure = 1 + (INDOOR_EXPOSURE.night - 1 + (INDOOR_EXPOSURE.day - INDOOR_EXPOSURE.night) * day) * indoor;

    // Adaptação visual fisiológica sutil ao olhar para o sol sem sobreexpor o navio (só do lado de fora)
    const sunDotCam = rt.cameraWorldDir.dot(rt.uniforms.uSunD.value);
    const lookingAtSun = sunDotCam > 0.88 && sunElev > -0.02;
    if (lookingAtSun) targetExposure += THREE.MathUtils.smoothstep(sunDotCam, 0.88, 0.995) * 0.12 * (1 - indoor);

    // Entrando num interior os olhos se acostumam ao escuro em ~1,5 s e, saindo para a claridade, em ~0,5 s; o
    // ofuscamento do sol vem rápido (~0,6 s) e passa devagar (~1,6 s)
    const up = targetExposure > rt.currentExposure;
    const adaptSpeed = up ? (indoor > 0 ? 2.0 : 3.8) : rt.currentExposure > 1.15 ? 4.5 : 1.35;
    rt.currentExposure = THREE.MathUtils.lerp(rt.currentExposure, targetExposure, Math.min(1.0, dt * adaptSpeed));
    rt.renderer.toneMappingExposure = rt.currentExposure;
  },
};

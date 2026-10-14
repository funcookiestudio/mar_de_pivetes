import * as THREE from 'three';
import type { SceneSystem } from './types';

/** Iluminação: ciclo dia/noite e neblina do shader do oceano. */
export const lightingSystem: SceneSystem = {
  name: 'lighting',
  update(rt, frame) {
    const { dt } = frame;
    // Atualiza ciclo de luz solar/lunar centrado na posição mundial do jogador
    rt.dayNightCycle.update(dt, rt.cameraWorldPos);
    // Neblina do shader do oceano acompanha o FogExp2 da cena (densidade ao quadrado)
    const fogD = (rt.scene.fog as THREE.FogExp2).density;
    rt.uniforms.uFogDensity.value = fogD * fogD;
  },
};

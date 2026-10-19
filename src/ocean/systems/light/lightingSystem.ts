import * as THREE from 'three';
import { indoorAmount } from './exposureSystem';
import { sharedHour, sharedMoonPhase, sharedSeaTime } from '../../../net/seaClock';
import { commitFog } from '../../sky/fogControl';
import type { SceneSystem } from '../types';

/** Iluminação: ciclo dia/noite e neblina do shader do oceano. */
export const lightingSystem: SceneSystem = {
  name: 'lighting',
  update(rt, frame) {
    const { dt } = frame;
    // Interior: a luz rebatida cresce aos poucos ao entrar (e some aos poucos ao sair)
    const dn = rt.dayNightCycle;
    dn.indoor += (indoorAmount() - dn.indoor) * Math.min(1, dt * 2.5);
    // Atualiza ciclo de luz solar/lunar centrado na posição mundial do jogador
    // Conectado, a hora e a lua são as da sala (iguais para todos)
    const shared = sharedSeaTime();
    if (shared !== null) {
      dn.setMoonPhase(sharedMoonPhase(shared));
      dn.setTime(sharedHour(shared), rt.cameraWorldPos);
    } else dn.update(dt, rt.cameraWorldPos);
    // Neblina do shader do oceano acompanha o FogExp2 da cena (ver `fogControl.ts`)
    commitFog(rt.scene.fog as THREE.FogExp2, rt.uniforms);
  },
};

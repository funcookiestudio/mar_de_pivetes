import * as THREE from 'three';
import { BallisticsEnv } from './cannon/ballistics';
import { waveHeightAt } from '../world/ocean';
import { archipelagoTerrain } from '../world/archipelago';
import { windState } from '../core/state';

export function createGameBallisticsEnv(): BallisticsEnv & { sync(): void } {
  const wind = new THREE.Vector3();
  return {
    water: (x, z) => waveHeightAt(x, z),
    terrain: (x, z) => archipelagoTerrain.getHeight(x, z),
    wind,
    sync() {
      wind.set(windState.vx, 0, windState.vz);
    }
  };
}

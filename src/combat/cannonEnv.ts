import * as THREE from 'three';
import { BallisticsEnv } from './cannon/ballistics';
import { H } from '../world/ocean';
import { archipelagoTerrain } from '../world/archipelago';
import { WI } from '../core/state';

export function createGameBallisticsEnv(): BallisticsEnv & { sync(): void } {
  const wind = new THREE.Vector3();
  return {
    water: (x, z) => H(x, z),
    terrain: (x, z) => archipelagoTerrain.getHeight(x, z),
    wind,
    sync() {
      wind.set(WI.vx, 0, WI.vz);
    }
  };
}

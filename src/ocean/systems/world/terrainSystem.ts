import { DEBUG_FLAGS } from '../../../core/debugProfiler';
import { archipelagoTerrain } from '../../../world/archipelago';
import { shipState, cameraState, playerState } from '../../../core/state';
import { debugProfiler } from '../../../core/debugProfiler';
import { playerEquipment } from '../../../ship/playerEquipment';
import type { SceneSystem } from '../types';

/** Terreno: streaming de chunks, efeitos e equipamento do jogador. */
export const terrainSystem: SceneSystem = {
  name: 'terrain',
  update(rt, frame) {
    const { dt } = frame;
    // Streaming contínuo dos chunks de ilhas ao redor do foco ativo e física de efeitos
    const followPlayer = cameraState.fpv && playerState.m === 'swim';
    const focusX = followPlayer ? playerState.wx : shipState.px;
    const focusZ = followPlayer ? playerState.wz : shipState.pz;
    const t0Terrain = performance.now();
    // Direção do navio: os chunks da frente nascem antes dos de trás (parado ou a nado, sem preferência)
    const moving = !followPlayer && Math.hypot(shipState.svx, shipState.svz) > 0.5;
    archipelagoTerrain.stream(focusX, focusZ, false, moving ? Math.sin(shipState.hd) : 0, moving ? Math.cos(shipState.hd) : 0);
    rt.farTerrain.update(focusX, focusZ);
    rt.terrainHeightmap.update(focusX, focusZ);
    rt.islandProps.update(rt.cameraWorldPos.x, rt.cameraWorldPos.z, performance.now() / 1000, rt.uniforms.uNight.value);
    if (DEBUG_FLAGS.terrainFx) archipelagoTerrain.updateEffects(dt);
    debugProfiler.recordTime('terrain', performance.now() - t0Terrain);
    playerEquipment.update(dt, rt.scene);
  },
};

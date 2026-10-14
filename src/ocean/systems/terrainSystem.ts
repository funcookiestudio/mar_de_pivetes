import { archipelagoTerrain } from '../../world/archipelago';
import { shipState, cameraState, playerState } from '../../core/state';
import { debugProfiler } from '../../core/debugProfiler';
import { playerEquipment } from '../../ship/playerEquipment';
import { terrainLOD } from '../../world/terrain';
import type { SceneSystem } from './types';

/** Terreno: streaming de chunks, LOD, efeitos e equipamento do jogador. */
export const terrainSystem: SceneSystem = {
  name: 'terrain',
  update(rt, frame) {
    const { dt } = frame;
    // Streaming contínuo dos chunks de ilhas ao redor do foco ativo e física de efeitos
    const followPlayer = cameraState.fpv && playerState.m === 'swim';
    const focusX = followPlayer ? playerState.wx : shipState.px;
    const focusZ = followPlayer ? playerState.wz : shipState.pz;
    const t0Terrain = performance.now();
    archipelagoTerrain.stream(focusX, focusZ);
    rt.farTerrain.update(focusX, focusZ);
    rt.terrainHeightmap.update(focusX, focusZ);
    terrainLOD.updateFocus(focusX, focusZ);
    archipelagoTerrain.updateEffects(dt);
    debugProfiler.recordTime('terrain', performance.now() - t0Terrain);
    playerEquipment.update(dt, rt.scene);
  },
};

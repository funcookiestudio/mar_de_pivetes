import * as THREE from 'three';
import { DEBUG_FLAGS } from '../../core/debugProfiler';
import { GRAPHICS } from '../../core/graphicsSettings';
import { archipelagoTerrain } from '../../world/archipelago';
import { shipModel } from '../../ship/ship';
import { WET_SAND_ENABLED } from '../../world/terrain/wetSand';
import { remoteShips } from './remoteShipsSystem';
import type { SceneSystem } from './types';

let lastShadows: boolean | null = null;

/**
 * Chaves de isolamento de custo (painel de FPS → Avançado): escondem uma parte da cena para medir quanto ela pesa.
 * Tudo ligado, que é o normal, não muda nada: só atribui valores que já são esses.
 */
export const debugFlagsSystem: SceneSystem = {
  name: 'debugFlags',
  update(rt) {
    rt.oceanMesh.visible = DEBUG_FLAGS.ocean;
    rt.farTerrain.group.visible = DEBUG_FLAGS.farTerrain;
    archipelagoTerrain.group.visible = DEBUG_FLAGS.nearTerrain;
    shipModel.ship.visible = DEBUG_FLAGS.ship;
    // A chave do navio esconde também os navios dos outros jogadores (e os nomes), para medir o custo de todos
    if (!DEBUG_FLAGS.ship) {
      for (const s of remoteShips()?.ships.values() ?? []) {
        s.group.visible = false;
        s.label.visible = false;
      }
    }
    WET_SAND_ENABLED.value = DEBUG_FLAGS.wetSand ? 1 : 0;

    const shadows = DEBUG_FLAGS.shadows && GRAPHICS.shadowQuality !== 'low';
    if (shadows !== lastShadows) {
      const first = lastShadows === null;
      lastShadows = shadows;
      if (rt.renderer.shadowMap.enabled !== shadows) {
        rt.renderer.shadowMap.enabled = shadows;
        // O three compila o código de sombra dentro dos programas: ao trocar, é preciso recompilar os materiais.
        if (!first) rt.scene.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
          else if (m) m.needsUpdate = true;
        });
      }
    }
  },
};

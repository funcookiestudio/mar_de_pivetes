import * as THREE from 'three';
import { DEBUG_FLAGS } from '../../core/debugProfiler';
import { GRAPHICS } from '../../core/graphicsSettings';
import { archipelagoTerrain } from '../../world/archipelago';
import { shipModel } from '../../ship/ship';
import { WET_SAND_ENABLED } from '../../world/terrain/wetSand';
import { remoteShips } from './remoteShipsSystem';
import type { SceneSystem } from './types';

let lastShadows: boolean | null = null;
let lastPbr = true;
/** Material simples (Lambert) de cada material PBR, criado na primeira troca e reaproveitado. */
const simple = new WeakMap<THREE.Material, THREE.Material>();
const original = new WeakMap<THREE.Material, THREE.Material>();

function lambertOf(m: THREE.MeshStandardMaterial): THREE.Material {
  let l = simple.get(m);
  if (!l) {
    l = new THREE.MeshLambertMaterial({
      color: m.color, map: m.map, vertexColors: m.vertexColors, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity,
      emissiveMap: m.emissiveMap, transparent: m.transparent, opacity: m.opacity, side: m.side, alphaTest: m.alphaTest,
      flatShading: m.flatShading,
    });
    simple.set(m, l);
    original.set(l, m);
  }
  return l;
}

/** Troca, em toda a cena, os materiais PBR pelos simples (ou volta aos originais). */
function swapPbr(scene: THREE.Scene, pbr: boolean): void {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (m: THREE.Material) => {
      if (pbr) return original.get(m) ?? m;
      return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial ? lambertOf(m as THREE.MeshStandardMaterial) : m;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}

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
    if (DEBUG_FLAGS.pbr !== lastPbr) {
      lastPbr = DEBUG_FLAGS.pbr;
      swapPbr(rt.scene, lastPbr);
    }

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

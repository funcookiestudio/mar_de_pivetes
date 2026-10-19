import * as THREE from 'three';
import { DEBUG_FLAGS } from '../../../core/debugProfiler';
import { GRAPHICS } from '../../../core/graphicsSettings';
import { archipelagoTerrain } from '../../../world/archipelago';
import { shipModel } from '../../../ship/ship';
import { WET_SAND_ENABLED } from '../../../world/terrain/wetSand';
import { setWeatherFxVisible } from '../../../world/weather';
import { setWindFxVisible } from '../../../world/windFx';
import { Audio } from '../../../core/audio';
import { remoteShips } from '../ship/remoteShipsSystem';
import type { SceneRuntime, SceneSystem } from '../types';

let lastShadows: boolean | null = null;
let lastAudio = true;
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

/** Esconde (ou devolve) um objeto, lembrando o que foi escondido aqui para não reacender o que outro código apagou. */
function hide(o: THREE.Object3D, off: boolean): void {
  if (off) {
    if (o.visible) {
      o.visible = false;
      o.userData.perfHidden = true;
    }
  } else if (o.userData.perfHidden) {
    o.visible = true;
    o.userData.perfHidden = false;
  }
}

/** Assinatura das chaves das ilhas no quadro anterior: com tudo ligado e nada mudado, o sistema não percorre nada. */
let lastIslandKey = '';

/**
 * Ilhas: `islandProps.update` (antes deste sistema) já decide a visibilidade da vegetação pela distância a cada
 * quadro, então basta apagá-la; as construções, as pessoas/animais (`userData.perfKind = 'fauna'`) e a fogueira
 * (`'effects'`) passam por `hide`. Ilhas que chegam depois entram no próximo quadro.
 */
function applyIslands(rt: SceneRuntime): void {
  const key = `${DEBUG_FLAGS.islands}${DEBUG_FLAGS.vegetation}${DEBUG_FLAGS.fauna}${DEBUG_FLAGS.effects}${rt.islandProps.islands.length}`;
  const allOn = DEBUG_FLAGS.islands && DEBUG_FLAGS.vegetation && DEBUG_FLAGS.fauna && DEBUG_FLAGS.effects;
  if (allOn && key === lastIslandKey) return;
  lastIslandKey = key;
  for (const isl of rt.islandProps.islands) {
    if (!DEBUG_FLAGS.vegetation) isl.vegetation.visible = isl.details.visible = false;
    for (const child of isl.root.children) {
      if (child === isl.vegetation || child === isl.details) continue;
      const kind = child.userData.perfKind as string | undefined;
      const flag = kind === 'fauna' ? DEBUG_FLAGS.fauna : kind === 'effects' ? DEBUG_FLAGS.effects : DEBUG_FLAGS.islands;
      hide(child, !flag);
    }
  }
}

/** Efeitos soltos na cena, cada um na sua chave: respingos e ondulações, riscos de vento, partículas da areia e dos canhões. */
let lastFx = '';
function applyEffects(rt: SceneRuntime): void {
  const key = `${DEBUG_FLAGS.weatherRipples}${DEBUG_FLAGS.windFx}${DEBUG_FLAGS.terrainFx}${DEBUG_FLAGS.shipFx}${rt.shipCannons?.rigs.length ?? 0}`;
  if (key === lastFx) return;
  lastFx = key;
  setWeatherFxVisible(DEBUG_FLAGS.weatherRipples);
  setWindFxVisible(DEBUG_FLAGS.windFx);
  archipelagoTerrain.setEffectsVisible(DEBUG_FLAGS.terrainFx);
  for (const r of rt.shipCannons?.rigs ?? []) r.setFxVisible(DEBUG_FLAGS.shipFx);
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
    rt.skyMesh.visible = DEBUG_FLAGS.sky;
    shipModel.ship.visible = DEBUG_FLAGS.ship;
    // Navios dos outros jogadores (e os nomes) numa chave à parte; o sistema deles acende de novo a cada quadro
    if (!DEBUG_FLAGS.remoteShips) {
      for (const s of remoteShips()?.ships.values() ?? []) {
        s.group.visible = false;
        s.label.visible = false;
      }
    }
    applyIslands(rt);
    applyEffects(rt);
    if (DEBUG_FLAGS.audio !== lastAudio) {
      lastAudio = DEBUG_FLAGS.audio;
      Audio.applyAmbientGain();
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

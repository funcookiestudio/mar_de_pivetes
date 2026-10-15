// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEBUG_FLAGS } from '../src/core/debugProfiler';
import { debugFlagsSystem } from '../src/ocean/systems/debugFlagsSystem';
import { archipelagoTerrain } from '../src/world/archipelago';
import { shipModel } from '../src/ship/ship';
import { WET_SAND_ENABLED } from '../src/world/terrain/wetSand';
import type { FrameState, SceneRuntime } from '../src/ocean/systems';

const frame: FrameState = { dt: 0.016, vwx: 0, vwz: 0, wang: 0 };
const KEYS = ['ocean', 'farTerrain', 'nearTerrain', 'ship', 'shadows', 'wetSand'] as const;

function fakeRuntime() {
  const mat = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);
  const scene = new THREE.Scene();
  scene.add(mesh);
  const rt = {
    oceanMesh: new THREE.Mesh(),
    farTerrain: { group: new THREE.Group() },
    renderer: { shadowMap: { enabled: true } },
    scene,
  };
  return { rt: rt as unknown as SceneRuntime, raw: rt, mat };
}

afterEach(() => {
  for (const k of KEYS) DEBUG_FLAGS[k] = true;
  archipelagoTerrain.group.visible = true;
  shipModel.ship.visible = true;
  WET_SAND_ENABLED.value = 1;
});

describe('ocean/systems/debugFlagsSystem', () => {
  it('com tudo ligado (o normal) deixa tudo visível e a areia molhada ligada', () => {
    const { rt, raw } = fakeRuntime();
    debugFlagsSystem.update(rt, frame);
    expect(raw.oceanMesh.visible).toBe(true);
    expect(raw.farTerrain.group.visible).toBe(true);
    expect(archipelagoTerrain.group.visible).toBe(true);
    expect(shipModel.ship.visible).toBe(true);
    expect(WET_SAND_ENABLED.value).toBe(1);
  });

  it('cada chave esconde a sua parte, e só ela', () => {
    const { rt, raw } = fakeRuntime();
    const state = () => ({
      ocean: raw.oceanMesh.visible,
      farTerrain: raw.farTerrain.group.visible,
      nearTerrain: archipelagoTerrain.group.visible,
      ship: shipModel.ship.visible,
      wetSand: WET_SAND_ENABLED.value === 1,
    });
    for (const k of ['ocean', 'farTerrain', 'nearTerrain', 'ship', 'wetSand'] as const) {
      DEBUG_FLAGS[k] = false;
      debugFlagsSystem.update(rt, frame);
      const s = state();
      expect(s[k], k).toBe(false);
      for (const other of Object.keys(s) as (keyof typeof s)[]) if (other !== k) expect(s[other], `${k} não deve afetar ${other}`).toBe(true);
      DEBUG_FLAGS[k] = true;
      debugFlagsSystem.update(rt, frame);
      expect(state()[k], `${k} volta`).toBe(true);
    }
  });

  it('as sombras desligam o shadowMap e mandam recompilar os materiais; ligar de novo faz o mesmo', () => {
    const { rt, raw, mat } = fakeRuntime();
    debugFlagsSystem.update(rt, frame); // estado inicial coerente
    const v0 = mat.version;
    DEBUG_FLAGS.shadows = false;
    debugFlagsSystem.update(rt, frame);
    expect(raw.renderer.shadowMap.enabled).toBe(false);
    expect(mat.version).toBeGreaterThan(v0);
    const v1 = mat.version;
    debugFlagsSystem.update(rt, frame); // sem mudança: não recompila de novo
    expect(mat.version).toBe(v1);
    DEBUG_FLAGS.shadows = true;
    debugFlagsSystem.update(rt, frame);
    expect(raw.renderer.shadowMap.enabled).toBe(true);
    expect(mat.version).toBeGreaterThan(v1);
  });
});

// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEBUG_FLAGS } from '../src/core/debugProfiler';
import { debugFlagsSystem } from '../src/ocean/systems/debug/debugFlagsSystem';
import { archipelagoTerrain } from '../src/world/archipelago';
import { shipModel } from '../src/ship/ship';
import { WET_SAND_ENABLED } from '../src/world/terrain/wetSand';
import type { FrameState, SceneRuntime } from '../src/ocean/systems';

const frame: FrameState = { dt: 0.016, vwx: 0, vwz: 0, wang: 0 };
const KEYS = ['ocean', 'farTerrain', 'nearTerrain', 'ship', 'shadows', 'wetSand', 'sky', 'islands', 'vegetation', 'fauna', 'effects', 'remoteShips'] as const;

function fakeRuntime() {
  const mat = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);
  const scene = new THREE.Scene();
  scene.add(mesh);
  // Uma ilha com construção, pessoas, fogueira, vegetação e enfeites
  const root = new THREE.Group();
  const building = new THREE.Mesh();
  const people = new THREE.Mesh();
  people.userData.perfKind = 'fauna';
  const fire = new THREE.Mesh();
  fire.userData.perfKind = 'effects';
  const vegetation = new THREE.Group();
  const details = new THREE.Group();
  root.add(building, people, fire, vegetation, details);
  const fx: boolean[] = [];
  const rt = {
    oceanMesh: new THREE.Mesh(),
    skyMesh: new THREE.Mesh(),
    islandProps: { islands: [{ root, vegetation, details }] },
    shipCannons: { rigs: [{ setFxVisible: (v: boolean) => fx.push(v) }] },
    farTerrain: { group: new THREE.Group() },
    renderer: { shadowMap: { enabled: true } },
    scene,
  };
  return { rt: rt as unknown as SceneRuntime, raw: rt, mat, isl: { building, people, fire, vegetation, details }, fx };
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
    const { rt, raw, isl, fx } = fakeRuntime();
    const state = () => ({
      ocean: raw.oceanMesh.visible,
      farTerrain: raw.farTerrain.group.visible,
      nearTerrain: archipelagoTerrain.group.visible,
      ship: shipModel.ship.visible,
      wetSand: WET_SAND_ENABLED.value === 1,
      sky: raw.skyMesh.visible,
      islands: isl.building.visible,
      vegetation: isl.vegetation.visible && isl.details.visible,
      fauna: isl.people.visible,
      effects: isl.fire.visible && fx[fx.length - 1] !== false,
    });
    for (const k of ['ocean', 'farTerrain', 'nearTerrain', 'ship', 'wetSand', 'sky', 'islands', 'vegetation', 'fauna', 'effects'] as const) {
      // a vegetação volta pelo `islandProps.update` de cada quadro (aqui, à mão)
      isl.vegetation.visible = isl.details.visible = true;
      DEBUG_FLAGS[k] = false;
      debugFlagsSystem.update(rt, frame);
      const s = state();
      expect(s[k], k).toBe(false);
      for (const other of Object.keys(s) as (keyof typeof s)[]) if (other !== k) expect(s[other], `${k} não deve afetar ${other}`).toBe(true);
      DEBUG_FLAGS[k] = true;
      isl.vegetation.visible = isl.details.visible = true;
      debugFlagsSystem.update(rt, frame);
      expect(state()[k], `${k} volta`).toBe(true);
    }
  });

  it('não reacende o que outro código escondeu', () => {
    const { rt, isl } = fakeRuntime();
    isl.building.visible = false; // escondido por quem o controla
    DEBUG_FLAGS.islands = false;
    debugFlagsSystem.update(rt, frame);
    DEBUG_FLAGS.islands = true;
    debugFlagsSystem.update(rt, frame);
    expect(isl.building.visible).toBe(false);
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

// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cameraState, fpvView, playerState } from '../src/core/state';
import { indoorAmount } from '../src/ocean/systems/light/exposureSystem';
import { CABIN } from '../src/ship/build/cabin';
import { HOLD } from '../src/ship/build/hold';
import { LANTERN, setLantern } from '../src/ship/lantern';
import { buildHouse } from '../src/world/islands/structures';
import { ColliderSet, moveCollider } from '../src/world/islands/colliders';
import { animateFire, FIRE_LIGHT } from '../src/world/islands/pirateOutpost';
import type { LanternItem } from '../src/ship/shipTypes';

describe('iluminação: interiores, lanternas e fogueira', () => {
  it('a casa marca o próprio interior (do piso ao forro), que acompanha a posição e o giro dela', () => {
    const b = buildHouse({ w: 6, d: 4, h: 3, wall: 0x5c4229, roof: 0x8d6b3c, ground: () => 1, rnd: () => 0.5 });
    expect(b.interiors).toHaveLength(1);
    const set = new ColliderSet();
    set.add(moveCollider(b.interiors[0], 100, 0, 50, Math.PI / 2));
    expect(set.contains(100, 50, 2.5)).toBe(true); // no meio, em pé
    expect(set.contains(100, 50, 0)).toBe(false); // abaixo do piso
    expect(set.contains(100, 50, 9)).toBe(false); // acima do telhado
    expect(set.contains(100 + 1.8, 50, 2.5)).toBe(true); // girada 90°: os 4 m de fundo ficam em x
    expect(set.contains(100 + 2.5, 50, 2.5)).toBe(false);
  });

  it('a bordo: convés é fora; cabine e fundo do porão são dentro; descendo a escada do alçapão escurece aos poucos', () => {
    cameraState.fpv = true;
    playerState.m = 'ship';
    Object.assign(fpvView, { x: 0, y: 0.35, z: 1 });
    expect(indoorAmount()).toBe(0);
    Object.assign(fpvView, { x: 0, y: CABIN.floor, z: CABIN.front - 1 });
    expect(indoorAmount()).toBe(1);
    Object.assign(fpvView, { x: 0, y: HOLD.floor, z: 0.5 });
    expect(indoorAmount()).toBe(1);
    Object.assign(fpvView, { x: 0, y: -0.5, z: -1 });
    const mid = indoorAmount();
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(1);
    // Câmera livre (fora da primeira pessoa): nada de adaptação
    cameraState.fpv = false;
    expect(indoorAmount()).toBe(0);
  });

  it('acender e apagar a lanterna usa a mesma força em todo lugar', () => {
    const l = { light: new THREE.PointLight(), mat: new THREE.MeshStandardMaterial(), on: false, index: 0, pos: new THREE.Vector3() } as LanternItem;
    setLantern(l, true);
    expect(l.on).toBe(true);
    expect(l.light.intensity).toBe(LANTERN.intensity);
    expect(l.mat.emissiveIntensity).toBe(LANTERN.glowOn);
    setLantern(l, false);
    expect(l.light.intensity).toBe(0);
  });

  it('a fogueira ilumina mais à noite e tremula', () => {
    const fire = new THREE.Mesh();
    const light = new THREE.PointLight();
    const seen = new Set<number>();
    let dayMax = 0;
    for (let t = 0; t < 3; t += 0.05) {
      animateFire(fire, light, t, 0);
      dayMax = Math.max(dayMax, light.intensity);
      seen.add(Math.round(light.intensity * 100));
    }
    animateFire(fire, light, 1, 1);
    expect(light.intensity).toBeGreaterThan(FIRE_LIGHT.night * 0.85);
    expect(dayMax).toBeLessThan(FIRE_LIGHT.day * 1.15);
    expect(seen.size).toBeGreaterThan(5);
  });
});

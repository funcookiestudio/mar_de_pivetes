import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { disableTinyShadows, meshWorldRadius, TINY_SHADOW_RADIUS } from '../src/core/shadowCull';

const mesh = (size: number, scale = 1) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
  m.castShadow = true;
  m.scale.setScalar(scale);
  return m;
};

describe('core/shadowCull', () => {
  it('desliga a sombra só das malhas pequenas, no espaço do mundo', () => {
    const root = new THREE.Group();
    root.scale.setScalar(2);
    const tiny = mesh(0.05); // raio ~0,04 * 2
    const big = mesh(1);
    const scaled = mesh(0.05, 10); // pequena na geometria, grande na cena
    root.add(tiny, big, scaled);
    const n = disableTinyShadows(root);
    expect(n).toBe(1);
    expect(tiny.castShadow).toBe(false);
    expect(big.castShadow).toBe(true);
    expect(scaled.castShadow).toBe(true);
  });

  it('não mexe em quem já não projeta sombra nem em malhas instanciadas', () => {
    const root = new THREE.Group();
    const off = mesh(0.01);
    off.castShadow = false;
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial(), 4);
    inst.castShadow = true;
    root.add(off, inst);
    expect(disableTinyShadows(root)).toBe(0);
    expect(inst.castShadow).toBe(true);
  });

  it('o limite padrão é o raio exposto e dá para passar outro', () => {
    const m = mesh(0.5); // raio ~0,43
    const root = new THREE.Group();
    root.add(m);
    expect(meshWorldRadius(m)).toBeGreaterThan(TINY_SHADOW_RADIUS);
    expect(disableTinyShadows(root)).toBe(0);
    expect(disableTinyShadows(root, 1)).toBe(1);
    expect(m.castShadow).toBe(false);
  });
});

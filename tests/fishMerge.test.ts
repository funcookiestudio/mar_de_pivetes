// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SPC, buildFish, swim } from '../src/world/fish';

/** Todas as pontas de triângulo do peixe no espaço do mundo, ordenadas (independe de índice e da ordem das malhas). */
function worldCorners(root: THREE.Object3D, only: (m: THREE.Mesh) => boolean): number[][] {
  root.updateMatrixWorld(true);
  const out: number[][] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || !only(m)) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
      out.push([v.x, v.y, v.z]);
    }
  });
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
}

describe('world/fishMerge', () => {
  for (const id of SPC.map((s) => s.id)) {
    it(`${id}: fundir o peixe em 2 malhas mantém todos os vértices no mesmo lugar ao nadar`, () => {
      const def = SPC.find((s) => s.id === id)!;
      const a = buildFish(def, false);
      const b = buildFish(def, true);
      for (const f of [a, b]) {
        f.g.position.set(3, -1, 2);
        f.g.rotation.set(0.1, 0.7, -0.2);
        swim(f, 1.37, 1, 1, 0.5);
      }
      let meshes = 0;
      b.g.traverse((o) => (o as THREE.Mesh).isMesh && meshes++);
      expect(meshes).toBeLessThanOrEqual(2);
      const pa = worldCorners(a.g, () => true);
      const pb = worldCorners(b.g, () => true);
      expect(pb.length).toBe(pa.length);
      for (let i = 0; i < pa.length; i++) {
        expect(pb[i][0]).toBeCloseTo(pa[i][0], 4);
        expect(pb[i][1]).toBeCloseTo(pa[i][1], 4);
        expect(pb[i][2]).toBeCloseTo(pa[i][2], 4);
      }
    });
  }

  it('as malhas fundidas têm atributo de normal (mesma variante de shader das demais) e o corpo tem cor por vértice', () => {
    const b = buildFish(SPC[0], true);
    b.g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      expect(m.geometry.attributes.normal).toBeDefined();
    });
    const body = b.g.children.find((o) => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).vertexColors) as THREE.Mesh;
    expect(body.geometry.attributes.color).toBeDefined();
  });
});

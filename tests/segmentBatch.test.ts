import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SegmentBatch } from '../src/ship/build/segmentBatch';

describe('ship/SegmentBatch', () => {
  const make = (n: number) => new SegmentBatch(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), n);

  it('uma única malha instanciada com tantas instâncias quantas peças foram criadas', () => {
    const b = make(5);
    expect(b.mesh.count).toBe(0);
    b.alloc();
    b.alloc();
    expect(b.size).toBe(2);
    expect(b.mesh.count).toBe(2);
    expect(b.mesh.castShadow).toBe(false);
    expect(b.mesh.frustumCulled).toBe(false);
  });

  it('flush copia posição, rotação e escala de cada peça; invisível vira escala zero', () => {
    const b = make(3);
    const a = b.alloc(2, 3, 4);
    const c = b.alloc();
    a.position.set(1, 2, 3);
    a.rotation.set(0, Math.PI / 2, 0);
    c.visible = false;
    b.flush();
    const m = new THREE.Matrix4();
    b.mesh.getMatrixAt(0, m);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    m.decompose(p, q, s);
    expect(p.toArray()).toEqual([1, 2, 3]);
    expect(s.toArray()).toEqual([2, 3, 4]);
    expect(new THREE.Euler().setFromQuaternion(q).y).toBeCloseTo(Math.PI / 2);
    b.mesh.getMatrixAt(1, m);
    // escala zero: nenhum triângulo aparece (a decomposição de uma matriz degenerada não serve para conferir)
    expect([m.elements[0], m.elements[5], m.elements[10]]).toEqual([0, 0, 0]);
    // volta a aparecer
    c.visible = true;
    c.position.set(5, 0, 0);
    b.flush();
    b.mesh.getMatrixAt(1, m);
    m.decompose(p, q, s);
    expect(p.x).toBe(5);
    expect(s.x).toBe(1);
  });

  it('recusa criar mais peças que a capacidade', () => {
    const b = make(1);
    b.alloc();
    expect(() => b.alloc()).toThrow();
  });

  it('entra como filha do pai dado e sai ao descartar', () => {
    const parent = new THREE.Group();
    const b = new SegmentBatch(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1, parent);
    expect(b.mesh.parent).toBe(parent);
    b.dispose();
    expect(b.mesh.parent).toBeNull();
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeStaticMeshes } from '../src/ship/build/mergeStatic';

const mat = new THREE.MeshStandardMaterial();
const other = new THREE.MeshStandardMaterial();
const box = (x: number, m = mat) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
  o.position.x = x;
  return o;
};

describe('ship/mergeStaticMeshes', () => {
  it('funde malhas de mesmo material em uma só, mantendo os vértices no lugar', () => {
    const root = new THREE.Group();
    const g = new THREE.Group();
    g.position.set(0, 5, 0);
    g.add(box(1), box(3));
    root.add(g, box(7), box(9, other));
    const r = mergeStaticMeshes(root, {});
    expect(r).toEqual({ before: 4, after: 2 });
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
    const merged = meshes.find((m) => m.material === mat)!;
    const bb = new THREE.Box3().setFromObject(merged);
    expect(bb.min.x).toBeCloseTo(0.5);
    expect(bb.max.x).toBeCloseTo(7.5);
    // caixas do grupo ficam em y=5 e a solta em y=0
    expect(bb.min.y).toBeCloseTo(-0.5);
    expect(bb.max.y).toBeCloseTo(5.5);
  });

  it('não mexe em objetos referenciados, nem em seus ancestrais e descendentes', () => {
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    const sail = box(1);
    const child = box(2);
    sail.add(child);
    pivot.add(sail);
    const free = [box(3), box(4)];
    root.add(pivot, ...free);
    const r = mergeStaticMeshes(root, { sails: [{ rg: sail }] });
    expect(r.after).toBe(r.before - 1);
    expect(sail.parent).toBe(pivot);
    expect(child.parent).toBe(sail);
    expect(free[0].parent).toBeNull();
  });

  it('não funde geometrias com atributos diferentes', () => {
    const root = new THREE.Group();
    const a = box(0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    b.geometry.deleteAttribute('uv');
    root.add(a, b);
    expect(mergeStaticMeshes(root, {})).toEqual({ before: 2, after: 2 });
  });
});

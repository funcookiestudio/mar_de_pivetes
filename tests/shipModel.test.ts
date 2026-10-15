// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shipModel } from '../src/ship/ship';

/**
 * Impressão digital do modelo 3D do navio. Foi gerada antes de dividir `ship.ts` em `ship/build/` e prova que a
 * divisão não alterou a geometria. Se você mudar o navio de propósito, atualize os números.
 */
describe('ship/shipModel', () => {
  const stats = { meshes: 0, groups: 0, verts: 0, lights: 0, sumPos: 0, tris: 0, wx: 0, wy: 0, wz: 0, wsq: 0 };
  const v = new THREE.Vector3();
  shipModel.ship.updateMatrixWorld(true);
  shipModel.ship.traverse((o: THREE.Object3D) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      stats.meshes++;
      const pos = mesh.geometry.attributes.position;
      stats.verts += pos.count;
      stats.tris += (mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        stats.wx += v.x;
        stats.wy += v.y;
        stats.wz += v.z;
        stats.wsq += v.lengthSq();
      }
    } else if ((o as THREE.Group).isGroup) stats.groups++;
    if ((o as THREE.Light).isLight) stats.lights++;
    stats.sumPos += o.position.x * 1.3 + o.position.y * 2.1 + o.position.z * 3.7;
  });

  it('mantém a contagem de malhas, vértices, grupos e luzes', () => {
    // 550 malhas antes de fundir as estáticas por material (mergeStaticMeshes); triângulos e vértices não mudam.
    expect(stats.meshes).toBe(201);
    expect(stats.tris).toBe(12686);
    expect(stats.verts).toBe(17893);
    expect(stats.groups).toBe(9);
    expect(stats.lights).toBe(6);
  });

  it('mantém as posições dos objetos restantes (soma ponderada; as malhas fundidas ficam na origem)', () => {
    expect(stats.sumPos).toBeCloseTo(324.8296, 2);
  });

  it('a fusão preserva a geometria em coordenadas de mundo (soma dos vértices igual à do modelo sem fusão)', () => {
    expect(stats.wx).toBeCloseTo(395.109, 2);
    expect(stats.wy).toBeCloseTo(37430.859, 1);
    expect(stats.wz).toBeCloseTo(-23308.063, 1);
    expect(stats.wsq).toBeCloseTo(382120.51, 0);
  });

  it('expõe as peças interativas e de gameplay', () => {
    expect(shipModel.sails).toHaveLength(5);
    expect(shipModel.rigs).toHaveLength(3);
    expect(shipModel.inter).toHaveLength(19);
    expect(shipModel.lanterns).toHaveLength(6);
    expect(shipModel.ladders).toHaveLength(2);
    expect(shipModel.mats).toHaveLength(115);
  });

  it('tem as velas esperadas e os tipos de interação', () => {
    expect(shipModel.sails.map((s) => s.name)).toEqual(['Bujarrona', 'Grande', 'Gávea', 'Joanete', 'Mezena']);
    const types = new Set(shipModel.inter.map((i) => i.t));
    for (const t of ['helm', 'anchor', 'hoist', 'rot', 'lantern']) expect(types.has(t as never)).toBe(true);
  });
});


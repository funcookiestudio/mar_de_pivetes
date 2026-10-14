// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shipModel } from '../src/ship/ship';

/**
 * Impressão digital do modelo 3D do navio. Foi gerada antes de dividir `ship.ts` em `ship/build/` e prova que a
 * divisão não alterou a geometria. Se você mudar o navio de propósito, atualize os números.
 */
describe('ship/shipModel', () => {
  const stats = { meshes: 0, groups: 0, verts: 0, lights: 0, sumPos: 0 };
  shipModel.ship.traverse((o: THREE.Object3D) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      stats.meshes++;
      stats.verts += mesh.geometry.attributes.position.count;
    } else if ((o as THREE.Group).isGroup) stats.groups++;
    if ((o as THREE.Light).isLight) stats.lights++;
    stats.sumPos += o.position.x * 1.3 + o.position.y * 2.1 + o.position.z * 3.7;
  });

  it('mantém a contagem de malhas, vértices, grupos e luzes', () => {
    expect(stats.meshes).toBe(550);
    expect(stats.verts).toBe(17893);
    expect(stats.groups).toBe(9);
    expect(stats.lights).toBe(6);
  });

  it('mantém as posições de todos os objetos (soma ponderada)', () => {
    expect(stats.sumPos).toBeCloseTo(-793.041, 2);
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


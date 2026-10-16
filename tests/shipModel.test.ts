// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shipModel } from '../src/ship/ship';

/**
 * Impressão digital do modelo 3D do navio. Foi gerada antes de dividir `ship.ts` em `ship/build/` e prova que a
 * divisão não alterou a geometria. Se você mudar o navio de propósito, atualize os números (última mudança: lanternas
 * presas na amurada e na parede da cabine, turco da âncora por fora do costado, escadas alinhadas à amurada).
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
    expect(stats.tris).toBe(12802);
    expect(stats.verts).toBe(18101);
    expect(stats.groups).toBe(9);
    expect(stats.lights).toBe(6);
  });

  it('mantém as posições dos objetos restantes (soma ponderada; as malhas fundidas ficam na origem)', () => {
    expect(stats.sumPos).toBeCloseTo(324.0481, 2);
  });

  it('a fusão preserva a geometria em coordenadas de mundo (soma dos vértices igual à do modelo sem fusão)', () => {
    expect(stats.wx).toBeCloseTo(311.184, 2);
    expect(stats.wy).toBeCloseTo(37807.259, 1);
    expect(stats.wz).toBeCloseTo(-23167.283, 1);
    expect(stats.wsq).toBeCloseTo(384164.81, 0);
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

  it('escadas de corda descem rente à amurada (cada corda na largura do casco na sua altura) e seguem a ordem', async () => {
    const { ladderState } = await import('../src/core/state');
    const W = shipModel.walk;
    for (const lad of shipModel.ladders) {
      for (const zz of lad.zOffsets) {
        const top = lad.getPt(0, zz);
        expect(Math.abs(Math.abs(top.x) - W.wr(zz)), `corda z=${zz}`).toBeLessThan(0.12);
      }
      ladderState.d = 0;
      for (let i = 0; i < 120; i++) lad.upd(1 / 30, 0, 0, 0, 0, 0, 0, 0);
      expect(lad.unroll).toBeLessThan(0.02);
      ladderState.d = 1;
      for (let i = 0; i < 120; i++) lad.upd(1 / 30, 0, 0, 0, 0, 0, 0, 0);
      expect(lad.unroll).toBeGreaterThan(0.98);
    }
  });

  it('nada invisível trava o convés perto da âncora e dá para ir até a proa', () => {
    const W = shipModel.walk;
    // Onde ficavam os obstáculos fantasmas das escadas
    for (const x of [-1.25, 1.25]) expect(W.ok(x, 2.1, x, 2.0, 0.35), `x=${x}`).toBeTruthy();
    // Até quase a ponta da proa (o casco estreito é que limita)
    expect(W.ok(0, 4.8, 0, 4.7, 0.35)).toBeTruthy();
    // A âncora e o cabo ficam por fora da amurada
    expect(shipModel.anc.position.x).toBeGreaterThan(W.wr(shipModel.anc.position.z));
  });
});

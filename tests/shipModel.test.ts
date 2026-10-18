// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shipModel } from '../src/ship/ship';

/**
 * Impressão digital do modelo 3D do navio. Foi gerada antes de dividir `ship.ts` em `ship/build/` e prova que a
 * divisão não alterou a geometria. Se você mudar o navio de propósito, atualize os números (última mudança: porão
 * sem anteparas, com o piso e os forros até onde o casco fecha, e as duas lanternas penduradas nos vaus; depois, a
 * bandeira da Marinha escondida no mesmo mastro da Jolly Roger, para o lado escolhido no multiplayer).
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
    // 550 malhas antes de fundir as estáticas por material (mergeStaticMeshes). Depois, as cordas e os degraus das
    // escadas (62 malhas, uma por peça) viraram 2 InstancedMesh (SegmentBatch: contam só a geometria-base) e as vergas
    // fundiram o que é fixo em cada pivô: 212 -> 140 malhas; o desenho do navio é o mesmo.
    expect(stats.meshes).toBe(140);
    expect(stats.tris).toBe(14416);
    expect(stats.verts).toBe(22790);
    expect(stats.groups).toBe(10);
    expect(stats.lights).toBe(8);
  });

  it('mantém as posições dos objetos restantes (soma ponderada; as malhas fundidas ficam na origem)', () => {
    expect(stats.sumPos).toBeCloseTo(22.356, 2);
  });

  it('a fusão preserva a geometria em coordenadas de mundo (soma dos vértices igual à do modelo sem fusão)', () => {
    expect(stats.wx).toBeCloseTo(-990.791, 2);
    expect(stats.wy).toBeCloseTo(37754.289, 1);
    expect(stats.wz).toBeCloseTo(-31889.838, 1);
    expect(stats.wsq).toBeCloseTo(470582.4, 0);
  });

  it('expõe as peças interativas e de gameplay', () => {
    expect(shipModel.sails).toHaveLength(5);
    expect(shipModel.rigs).toHaveLength(3);
    expect(shipModel.inter).toHaveLength(21);
    expect(shipModel.lanterns).toHaveLength(8);
    expect(shipModel.ladders).toHaveLength(2);
    // 118 antes: as 40 cordas das escadas tinham material próprio, sem motivo (agora compartilham o `rp`)
    expect(shipModel.mats).toHaveLength(78);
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

  it('cabine do capitão: desce-se pelos degraus da porta até o piso e os móveis bloqueiam', async () => {
    const { CABIN, CABIN_FURNITURE } = await import('../src/ship/build/cabin');
    const { START } = await import('../src/core/startConditions');
    const W = shipModel.walk;
    // Do convés (0,35) ao piso (-0,2), passo a passo pela porta, sem degrau acima do que se sobe andando
    const x = 0;
    let z = -2.0;
    let y = 0.35;
    while (z > -3.6) {
      const nz = z - 0.05;
      expect(W.ok(x, nz, x, z, y), `z=${nz.toFixed(2)}`).toBeTruthy();
      const ny = W.g(x, nz, y);
      expect(Math.abs(ny - y)).toBeLessThan(0.45);
      z = nz;
      y = ny;
    }
    expect(y).toBeCloseTo(CABIN.floor);
    // Pé-direito: do piso ao teto (tombadilho) cabe o jogador (1,75 m) com folga
    expect(2.55 - CABIN.floor).toBeGreaterThan(2.5);
    // Móveis bloqueiam; o ponto de partida está livre e sobre o piso
    for (const f of Object.values(CABIN_FURNITURE)) expect(W.hit(f.x, f.z, CABIN.floor), JSON.stringify(f)).toBe(true);
    expect(W.hit(START.spawn.x, START.spawn.z, CABIN.floor)).toBe(false);
    expect(W.g(START.spawn.x, START.spawn.z, 0.35)).toBeCloseTo(CABIN.floor);
    // As paredes da porta continuam bloqueando fora do vão
    expect(W.ok(0.52, -2.45, 0.52, -2.3, 0.35)).toBeFalsy();
  });

  it('porão: entra-se pela borda de ré do alçapão, desce-se de frente para vante e anda-se livre lá embaixo', async () => {
    const { HOLD, HOLD_LAMP } = await import('../src/ship/build/hold');
    const { HATCH } = await import('../src/ship/build/decks');
    const W = shipModel.walk;
    // Do convés, atrás do vão, até o piso do porão, passo a passo, em qualquer ponto da largura da escada
    for (const x of [-0.35, 0, 0.35]) {
      let z = HATCH.z0 - 0.3;
      let y = 0.35;
      while (z < HATCH.z1 + 0.8) {
        const nz = z + 0.05;
        expect(W.ok(x, nz, x, z, y), `x=${x} z=${nz.toFixed(2)} y=${y.toFixed(2)}`).toBeTruthy();
        const ny = W.g(x, nz, y);
        expect(Math.abs(ny - y)).toBeLessThan(0.45);
        z = nz;
        y = ny;
      }
      expect(y, `x=${x}`).toBeCloseTo(HOLD.floor);
    }
    // E sobe de volta pelo mesmo caminho
    let z = HATCH.z1 + 0.6;
    let y = HOLD.floor;
    while (z > HATCH.z0 - 0.3) {
      const nz = z - 0.05;
      expect(W.ok(0, nz, 0, z, y), `subindo z=${nz.toFixed(2)}`).toBeTruthy();
      y = W.g(0, nz, y);
      z = nz;
    }
    expect(y).toBeCloseTo(0.35);
    // Cabe o jogador em pé: do piso ao convés
    expect(0.35 - HOLD.floor).toBeGreaterThan(1.75);
    // Pelos lados e pela borda de vante do vão (a de baixo da escada) não se cai
    expect(W.ok(0.3, -0.95, 0.7, -0.95, 0.35)).toBeFalsy();
    expect(W.ok(0, HATCH.z1 - 0.05, 0, HATCH.z1 + 0.1, 0.35)).toBeFalsy();
    // Porão vazio: nada bloqueia no piso (nem o mastro, que assenta no convés)
    for (let z = HOLD.aft + 0.1; z < HOLD.fwd - 0.1; z += 0.2) {
      for (const xx of [-0.5, 0, 0.5]) {
        if (Math.abs(xx) < HATCH.x && z >= HATCH.z0 && z <= HATCH.z1) continue; // debaixo da escada
        expect(W.hit(xx, z, HOLD.floor), `(${xx}, ${z.toFixed(1)})`).toBe(false);
      }
    }
    // As lanternas penduradas ficam além de onde se anda (não batem na cabeça)
    for (const z of [HOLD_LAMP.z, -1.9]) expect(HOLD_LAMP.x - 0.1).toBeGreaterThan(W.edge(z, HOLD.floor) - 0.22);
    // Sem anteparas: anda-se de pé de sob a frente da cabine até onde o fundo da proa deixa o teto baixo demais
    let zz = -1.0;
    let yy = HOLD.floor;
    while (zz < HOLD.fwd - 0.05) {
      expect(W.ok(0, zz + 0.05, 0, zz, yy), `vante z=${zz.toFixed(2)}`).toBeTruthy();
      zz += 0.05;
      yy = W.g(0, zz, yy);
    }
    expect(HOLD.fwd).toBeGreaterThan(1.5); // antes a antepara de vante ficava em 1,4
    expect(W.ok(0, HOLD.fwd + 0.1, 0, HOLD.fwd - 0.05, HOLD.floor)).toBeFalsy();
    expect(W.ok(0, HOLD.aft + 0.05, 0, -1.6, HOLD.floor)).toBeTruthy();
    expect(W.ok(0, HOLD.aft - 0.1, 0, HOLD.aft + 0.05, HOLD.floor)).toBeFalsy(); // sob o piso da cabine não se fica em pé
  });
});

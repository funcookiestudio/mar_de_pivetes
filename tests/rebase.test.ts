// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { REBASE_LIMIT, rebaseK, rebaseShift } from '../src/core/rebaseMath';
import { canonicalPos, onRebase, rebaseState, rebaseWorld } from '../src/core/rebase';
import { anchorState, playerState, shipState } from '../src/core/state';
import { WORLD_SIZE, nearestImage, wrap } from '../src/core/torus';
import { ArchipelagoTerrainManager, ILHAS, CW } from '../src/world/archipelago';
import { KRAKEN, PIRATE_OUTPOST } from '../src/world/islands/landmarks';
import { WORLD_COLLIDERS } from '../src/world/islands/colliders';
import { teleportTarget } from '../src/player/teleportSpots';

const W = WORLD_SIZE;

describe('core/rebaseMath', () => {
  it('só dispara depois do limite e leva o foco de volta a [-W/2, W/2]', () => {
    expect(rebaseK(0)).toBe(0);
    expect(rebaseK(REBASE_LIMIT)).toBe(0);
    expect(rebaseK(-REBASE_LIMIT)).toBe(0);
    for (const v of [REBASE_LIMIT + 1, 2.2 * W, -2.2 * W, 5 * W + 100, -7.9 * W]) {
      const k = rebaseK(v);
      expect(k).not.toBe(0);
      expect(Math.abs(v - rebaseShift(k))).toBeLessThanOrEqual(W / 2);
    }
  });

  it('o deslocamento é múltiplo de W: a posição canônica não muda', () => {
    for (const v of [12400.37, -13000.5, 2.2 * W + 3.25]) {
      expect(wrap(v - rebaseShift(rebaseK(v)))).toBeCloseTo(wrap(v), 9);
    }
  });
});

describe('core/rebase: rebaseWorld', () => {
  it('subtrai k·W do navio, da âncora e do jogador, chama os ouvintes e conta', () => {
    shipState.px = 2.2 * W + 5; shipState.pz = -40;
    anchorState.ax = shipState.px + 4; anchorState.az = -40;
    playerState.wx = shipState.px - 3; playerState.wz = 1;
    const [cx0] = canonicalPos(shipState.px, shipState.pz);
    let got: [number, number] | null = null;
    const off = onRebase((dx, dz) => (got = [dx, dz]));
    const n0 = rebaseState.count;
    rebaseWorld(2, 0);
    off();
    expect(got).toEqual([2 * W, 0]);
    expect(rebaseState.count).toBe(n0 + 1);
    expect(shipState.px).toBeCloseTo(5 + 0.2 * W, 6);
    expect(anchorState.ax - shipState.px).toBeCloseTo(4, 9);
    expect(playerState.wx - shipState.px).toBeCloseTo(-3, 9);
    expect(canonicalPos(shipState.px, shipState.pz)[0]).toBeCloseTo(cx0, 6);
    shipState.px = shipState.pz = 0;
    anchorState.ax = anchorState.az = 0;
    playerState.wx = playerState.wz = 0;
  });
});

describe('mundo em toro: consultas em coordenadas não embrulhadas', () => {
  it('a altura do terreno é a mesma em x, x + 2W e x - W', () => {
    for (const [x, z] of [[PIRATE_OUTPOST.x + 5, PIRATE_OUTPOST.z + 9], [KRAKEN.x, KRAKEN.z + 12], [3, 7]]) {
      const h = ILHAS.tH(x, z);
      expect(ILHAS.tH(x + 2 * W, z)).toBeCloseTo(h, 6);
      expect(ILHAS.tH(x - W, z + W)).toBeCloseTo(h, 6);
    }
  });

  it('o teletransporte funciona e o ponto de destino mapeia à imagem mais perto', () => {
    const t = teleportTarget(4)!;
    expect(t).not.toBeNull();
    const ref = 2 * W + 100;
    const x = nearestImage(t.x, ref);
    expect(Math.abs(x - ref)).toBeLessThanOrEqual(W / 2);
    expect(ILHAS.tH(x, t.z)).toBeCloseTo(ILHAS.tH(t.x, t.z), 6);
    // chão sólido na imagem: o topo dos colisores é o mesmo
    expect(WORLD_COLLIDERS.topAt(x, t.z, 99)).toBe(WORLD_COLLIDERS.topAt(t.x, t.z, 99));
  });
});

describe('terreno: rebase dos chunks', () => {
  it('move as chaves e as malhas em k·W e mantém as alturas', () => {
    const t = new ArchipelagoTerrainManager();
    const fx = 2 * W + PIRATE_OUTPOST.x, fz = PIRATE_OUTPOST.z;
    t.stream(fx, fz, true);
    const before = new Map([...t.chunks].map(([k, c]) => [k, c.hh.slice()]));
    expect(t.chunks.size).toBe(64);
    t.rebase(2 * W, 0);
    expect(t.chunks.size).toBe(64);
    for (const c of t.chunks.values()) {
      expect(c.mesh.position.x).toBe(c.cx * CW);
      expect(Math.abs(c.cx * CW)).toBeLessThan(W);
    }
    const sample = [...before.entries()][0];
    const [cx, cz] = sample[0].split(',').map(Number);
    const moved = t.chunks.get(`${cx - 2 * (W / CW)},${cz}`)!;
    expect(moved.hh).toEqual(sample[1]);
    // o foco novo já está coberto: nada a construir
    t.stream(fx - 2 * W, fz, false);
    expect(t.chunks.size).toBe(64);
    t.dispose();
  });
});

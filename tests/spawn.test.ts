import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '../src/net/protocol';
import { BERTH_GAP, pickSpawn, SPAWN_GAP, spawnSpots } from '../src/net/spawn';
import { ILHAS } from '../src/world/archipelago';
import { DOCK_SPAWNS, SPAWN } from '../src/world/islands/landmarks';

const deep = () => -20;
const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const D = DOCK_SPAWNS.length;

describe('multiplayer: vagas de partida', () => {
  it('as vagas do píer vêm primeiro, lado a lado; as outras ficam à frente dele, no mar', () => {
    const spots = spawnSpots(DOCK_SPAWNS);
    expect(D).toBe(5);
    expect(spots[0]).toEqual(SPAWN);
    expect(spots.slice(0, D)).toEqual(DOCK_SPAWNS);
    for (let k = 1; k < D; k++) {
      expect(DOCK_SPAWNS[k].z).toBe(SPAWN.z);
      expect(DOCK_SPAWNS[k - 1].x - DOCK_SPAWNS[k].x).toBeCloseTo(10, 6);
    }
    expect(spots.length).toBeGreaterThanOrEqual(MAX_PLAYERS * 2);
    for (const s of spots.slice(D)) expect(s.z - SPAWN.z).toBeGreaterThan(0);
  });

  it('os lugares no mar ficam a SPAWN_GAP uns dos outros e das vagas do píer', () => {
    const spots = spawnSpots(DOCK_SPAWNS);
    for (let i = D; i < spots.length; i++) {
      for (let j = 0; j < spots.length; j++) if (j !== i) expect(near(spots[i], spots[j])).toBeGreaterThanOrEqual(SPAWN_GAP);
    }
  });

  it('as 5 primeiras vagas da sala ficam no píer, cada uma numa vaga', () => {
    const picks = Array.from({ length: MAX_PLAYERS }, (_, slot) => pickSpawn(slot, [], deep, DOCK_SPAWNS));
    expect(picks.slice(0, D)).toEqual(DOCK_SPAWNS);
    for (let i = 0; i < picks.length; i++) {
      for (let j = i + 1; j < picks.length; j++) expect(near(picks[i], picks[j])).toBeGreaterThanOrEqual(i < D && j < D ? 10 - 1e-6 : SPAWN_GAP);
    }
  });

  it('no mapa de verdade, as vagas do píer e as do mar ficam em mar fundo', () => {
    const picks = Array.from({ length: MAX_PLAYERS }, (_, slot) => pickSpawn(slot, [], (x, z) => ILHAS.tH(x, z), DOCK_SPAWNS));
    expect(picks.slice(0, D)).toEqual(DOCK_SPAWNS);
    for (const p of picks.slice(0, D)) {
      for (let x = -3; x <= 3; x += 1) for (let z = -6; z <= 9; z += 1) expect(ILHAS.tH(p.x + x, p.z + z)).toBeLessThan(-3);
    }
    for (const p of picks.slice(D)) {
      expect(ILHAS.tH(p.x, p.z)).toBeLessThan(-6);
      for (const [dx, dz] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) expect(ILHAS.tH(p.x + dx, p.z + dz)).toBeLessThan(-3);
    }
  });

  it('pula a vaga que já tem um navio por perto, sem repetir a de ninguém', () => {
    const spots = spawnSpots(DOCK_SPAWNS);
    // Alguém parou em cima do lugar 7 (no mar)
    const taken = [{ x: spots[7].x + 5, z: spots[7].z - 4 }];
    const p = pickSpawn(7, taken, deep, DOCK_SPAWNS);
    expect(p).not.toEqual(spots[7]);
    expect(near(p, taken[0])).toBeGreaterThanOrEqual(SPAWN_GAP);
    expect(pickSpawn(6, taken, deep, DOCK_SPAWNS)).toEqual(spots[6]);
    expect(pickSpawn(8, taken, deep, DOCK_SPAWNS)).toEqual(spots[8]);
  });

  it('vaga do píer ocupada passa para a vizinha livre', () => {
    const taken = [{ x: DOCK_SPAWNS[1].x + 1, z: DOCK_SPAWNS[1].z }];
    expect(pickSpawn(1, taken, deep, DOCK_SPAWNS)).toBe(DOCK_SPAWNS[2]);
    // Navio na vaga vizinha (a 10 m) não toma a vaga
    expect(pickSpawn(0, taken, deep, DOCK_SPAWNS)).toBe(SPAWN);
    expect(BERTH_GAP).toBeLessThan(10);
  });

  it('pula lugar raso e não repete quando o mar é pouco fundo', () => {
    const spots = spawnSpots(DOCK_SPAWNS);
    const shallowAt7 = (x: number, z: number) => (near({ x, z }, spots[7]) < 12 ? -2 : -20);
    expect(pickSpawn(7, [], shallowAt7, DOCK_SPAWNS)).not.toEqual(spots[7]);
    // Sem nenhum lugar bom (mar raso e o píer todo ocupado): devolve a vaga de mesmo número
    expect(pickSpawn(8, DOCK_SPAWNS.map((d) => ({ x: d.x, z: d.z })), () => -1, DOCK_SPAWNS)).toEqual(spots[8]);
    // Mais vagas que lugares: dá a volta
    expect(pickSpawn(spots.length + 2, [], deep, DOCK_SPAWNS)).toEqual(spots[2]);
  });

  it('o píer não precisa ser fundo, mas respeita navio parado nele', () => {
    const shallow = () => -1;
    expect(pickSpawn(0, [], shallow, DOCK_SPAWNS)).toBe(SPAWN);
    expect(pickSpawn(0, [{ x: SPAWN.x + 3, z: SPAWN.z }], deep, DOCK_SPAWNS)).not.toBe(SPAWN);
  });
});

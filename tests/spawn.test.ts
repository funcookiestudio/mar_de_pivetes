import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '../src/net/protocol';
import { pickSpawn, SPAWN_GAP, spawnSpots } from '../src/net/spawn';
import { ILHAS } from '../src/world/archipelago';
import { SPAWN } from '../src/world/islands/landmarks';

const deep = () => -20;
const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('multiplayer: vagas de partida', () => {
  it('o píer é a primeira vaga e as outras ficam à frente dele, no mar', () => {
    const spots = spawnSpots(SPAWN);
    expect(spots[0]).toEqual(SPAWN);
    expect(spots.length).toBeGreaterThanOrEqual(MAX_PLAYERS * 2);
    for (const s of spots.slice(1)) {
      // À frente do píer (para onde aponta o rumo dele) e olhando para longe
      const forward = (s.x - SPAWN.x) * Math.sin(SPAWN.heading) + (s.z - SPAWN.z) * Math.cos(SPAWN.heading);
      expect(forward).toBeGreaterThan(0);
      expect(Math.cos(s.heading - Math.atan2(s.x - SPAWN.x, s.z - SPAWN.z))).toBeCloseTo(1, 6);
    }
  });

  it('nenhuma vaga fica a menos de SPAWN_GAP de outra', () => {
    const spots = spawnSpots(SPAWN);
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) expect(near(spots[i], spots[j])).toBeGreaterThanOrEqual(SPAWN_GAP);
    }
  });

  it('cada vaga da sala nasce num lugar diferente e a vaga 0 fica no píer', () => {
    const picks = Array.from({ length: MAX_PLAYERS }, (_, slot) => pickSpawn(slot, [], deep, SPAWN));
    expect(picks[0]).toBe(SPAWN);
    for (let i = 0; i < picks.length; i++) {
      for (let j = i + 1; j < picks.length; j++) expect(near(picks[i], picks[j])).toBeGreaterThanOrEqual(SPAWN_GAP);
    }
  });

  it('no mapa de verdade, as 16 vagas ficam em mar fundo e longe umas das outras', () => {
    const picks = Array.from({ length: MAX_PLAYERS }, (_, slot) =>
      pickSpawn(slot, [], (x, z) => ILHAS.tH(x, z), SPAWN),
    );
    for (const p of picks.slice(1)) {
      expect(ILHAS.tH(p.x, p.z)).toBeLessThan(-6);
      for (const [dx, dz] of [
        [9, 0],
        [-9, 0],
        [0, 9],
        [0, -9],
      ])
        expect(ILHAS.tH(p.x + dx, p.z + dz)).toBeLessThan(-3);
    }
    for (let i = 0; i < picks.length; i++) {
      for (let j = i + 1; j < picks.length; j++) expect(near(picks[i], picks[j])).toBeGreaterThanOrEqual(SPAWN_GAP);
    }
  });

  it('pula a vaga que já tem um navio por perto, sem repetir a de ninguém', () => {
    const spots = spawnSpots(SPAWN);
    // Alguém parou em cima da vaga 3
    const taken = [{ x: spots[3].x + 5, z: spots[3].z - 4 }];
    const p = pickSpawn(3, taken, deep, SPAWN);
    expect(p).not.toEqual(spots[3]);
    expect(near(p, taken[0])).toBeGreaterThanOrEqual(SPAWN_GAP);
    // A vaga 2, livre, continua a mesma
    expect(pickSpawn(2, taken, deep, SPAWN)).toEqual(spots[2]);
    // A vaga 4 não cai na que a 3 escolheu: a 3 foi para a seguinte livre, e a 4 tem a própria
    expect(pickSpawn(4, taken, deep, SPAWN)).toEqual(spots[4]);
  });

  it('pula lugar raso e não repete quando o mar é pouco fundo', () => {
    const spots = spawnSpots(SPAWN);
    const shallowAt3 = (x: number, z: number) => (near({ x, z }, spots[3]) < 12 ? -2 : -20);
    expect(pickSpawn(3, [], shallowAt3, SPAWN)).not.toEqual(spots[3]);
    // Sem nenhum lugar bom (mar raso e o píer ocupado): devolve a vaga de mesmo número, em vez de ficar sem navio
    expect(pickSpawn(5, [{ x: SPAWN.x, z: SPAWN.z }], () => -1, SPAWN)).toEqual(spots[5]);
    // Mais vagas que lugares: dá a volta
    expect(pickSpawn(spots.length + 2, [], deep, SPAWN)).toEqual(spots[2]);
  });

  it('o píer não precisa ser fundo, mas respeita navio parado nele', () => {
    const shallow = () => -1;
    expect(pickSpawn(0, [], shallow, SPAWN)).toBe(SPAWN);
    expect(pickSpawn(0, [{ x: SPAWN.x + 3, z: SPAWN.z }], deep, SPAWN)).not.toBe(SPAWN);
  });
});

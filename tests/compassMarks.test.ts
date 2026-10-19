// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DISCOVERED_KEY, SHOW_RADIUS, allBearings, viewHeadingDeg, discoverNear, shipMark, distanceLabel, initialDiscovered, islandBearings, loadDiscovered, marksChanged, saveDiscovered,
} from '../src/world/islands/compassMarks';

const none = new Set<string>();
const get = (x: number, z: number, hd: number, d: Set<string> = none) => allBearings(x, z, hd, d);
const find = (m: ReturnType<typeof get>, id: string) => m.find((e) => e.id === id)!;

describe('islandBearings', () => {
  it('rumo e distância simples (Kraken a +z, proa para +z)', () => {
    const m = get(0, -500, 0);
    expect(m[0].id).toBe('kraken');
    expect(m[0].distance).toBeCloseTo(500, 6);
    expect(m[0].bearing).toBeCloseTo(0, 6);
  });
  it('rumo relativo à proa', () => {
    expect(get(0, -500, Math.PI / 2)[0].bearing).toBeCloseTo(-90, 6);
    expect(get(0, -500, -Math.PI / 2)[0].bearing).toBeCloseTo(90, 6);
    expect(Math.abs(get(0, -500, Math.PI)[0].bearing)).toBeCloseTo(180, 6);
  });
  it('emenda: navio em x=4000, Lua (-3136, 704) fica a 1056 m a leste (+x), não a 7136 m a oeste', () => {
    const lua = find(get(4000, 704, 0), 'lua');
    expect(lua.distance).toBeCloseTo(1056, 6);
    expect(lua.bearing).toBeCloseTo(90, 6);
  });
  it('emenda em z: navio em z=4000, Vulcão (-1472, 3136) a sul (-z)', () => {
    const v = find(get(-1472, -4000, 0), 'volcano');
    expect(v.distance).toBeCloseTo(1056, 6);
    expect(Math.abs(v.bearing)).toBeCloseTo(180, 6);
  });
  it('todas as ilhas, da mais perto para a mais longe', () => {
    const m = get(100, 100, 0);
    expect(m).toHaveLength(6);
    for (let i = 1; i < m.length; i++) expect(m[i].distance).toBeGreaterThanOrEqual(m[i - 1].distance);
  });
  it('faixas: exata se descoberta, grossa se não', () => {
    expect(distanceLabel(499, true)).toBe('500 m');
    expect(distanceLabel(1000, true)).toBe('1.0 km');
    expect(distanceLabel(1549, true)).toBe('1.5 km');
    expect(distanceLabel(900, false)).toBe('< 1 km');
    expect(distanceLabel(1000, false)).toBe('~1–2 km');
    expect(distanceLabel(1999, false)).toBe('~1–2 km');
    expect(distanceLabel(2000, false)).toBe('~2–4 km');
    expect(distanceLabel(3999, false)).toBe('~2–4 km');
    expect(distanceLabel(4000, false)).toBe('> 4 km');
  });
});

describe('descoberta', () => {
  beforeEach(() => localStorage.clear());
  it('iniciais: pirata offline; pirata + marinha para a Marinha', () => {
    expect(initialDiscovered('pirata')).toEqual(new Set(['pirate']));
    expect(initialDiscovered('marinha')).toEqual(new Set(['pirate', 'marinha']));
  });
  it('raio de 600 m', () => {
    const s = initialDiscovered('pirata');
    expect(discoverNear(s, [{ x: 601, z: 0 }])).toBe(false);
    expect(discoverNear(s, [{ x: 600, z: 0 }])).toBe(true);
    expect(s.has('kraken')).toBe(true);
    expect(discoverNear(s, [{ x: 0, z: 0 }])).toBe(false);
  });
  it('raio vale pela emenda (Lua em x=-3136 vista de x=4096-... )', () => {
    const s = initialDiscovered('pirata');
    expect(discoverNear(s, [{ x: 4000 + 100, z: 704 }])).toBe(false); // 1056-100 = 956 m
    expect(discoverNear(s, [{ x: 4096 + 500, z: 704 }])).toBe(true); // x=4596 = -3596: 460 m
    expect(s.has('lua')).toBe(true);
  });
  it('persistência no aparelho e tolerância a lixo', () => {
    const s = initialDiscovered('pirata');
    discoverNear(s, [{ x: 0, z: 0 }]);
    saveDiscovered(s);
    expect(loadDiscovered('pirata').has('kraken')).toBe(true);
    expect(loadDiscovered('marinha').has('marinha')).toBe(true);
    localStorage.setItem(DISCOVERED_KEY, '{lixo');
    expect(loadDiscovered('pirata')).toEqual(new Set(['pirate']));
    localStorage.setItem(DISCOVERED_KEY, JSON.stringify(['lua', 'nada', 5, null]));
    expect(loadDiscovered('pirata')).toEqual(new Set(['pirate', 'lua']));
    localStorage.setItem(DISCOVERED_KEY, '42');
    expect(loadDiscovered('pirata')).toEqual(new Set(['pirate']));
  });
});

describe('marksChanged', () => {
  const a = get(0, -1000, 0);
  it('primeira vez e igual', () => {
    expect(marksChanged(undefined, a)).toBe(true);
    expect(marksChanged(a, get(0, -1000, 0))).toBe(false);
  });
  it('movimento sub-grau não conta; ≥ 1° conta', () => {
    expect(marksChanged(a, get(0, -1000, (0.5 * Math.PI) / 180))).toBe(false);
    expect(marksChanged(a, get(0, -1000, (1.5 * Math.PI) / 180))).toBe(true);
  });
  it('mudança do texto da distância ou da descoberta conta', () => {
    const k = new Set(['kraken']);
    expect(marksChanged(get(0, -1000, 0, k), get(0, -1100, 0, k))).toBe(true);
    expect(marksChanged(a, get(0, -2100, 0))).toBe(true);
    expect(marksChanged(a, get(0, -1000, 0, new Set(['kraken'])))).toBe(true);
  });
});

describe('só perto e o próprio navio', () => {
  it('ilha só aparece a até 400 m', () => {
    expect(SHOW_RADIUS).toBe(400);
    expect(islandBearings(0, -399, 0, none).map((m) => m.id)).toEqual(['kraken']);
    expect(islandBearings(0, -401, 0, none)).toEqual([]);
    expect(islandBearings(3000, 3000, 0, none)).toEqual([]);
  });
  it('o navio aparece a qualquer distância, com rumo relativo à proa', () => {
    const m = shipMark(0, 0, 0, 3000, 0);
    expect(m.id).toBe('ship');
    expect(m.distance).toBeCloseTo(3000, 6);
    expect(m.bearing).toBeCloseTo(0, 6);
    expect(shipMark(0, 0, 500, 0, 0).bearing).toBeCloseTo(90, 6);
    expect(shipMark(0, 0, 500, 0, Math.PI / 2).bearing).toBeCloseTo(0, 6);
  });
  it('o navio atravessa a emenda pelo caminho mais curto', () => {
    const m = shipMark(4000, 0, -4000, 0, 0);
    expect(m.distance).toBeCloseTo(192, 6);
    expect(m.bearing).toBeCloseTo(90, 6);
  });
});

describe('mostrador pelo olhar', () => {
  it('a guinada da câmera vira rumo: guinada 0 olha para −Z (180°) e guinada π para +Z (0°/360°)', () => {
    expect(viewHeadingDeg(0)).toBeCloseTo(180, 6);
    expect(viewHeadingDeg(Math.PI) % 360).toBeCloseTo(0, 6);
    expect(viewHeadingDeg(Math.PI / 2)).toBeCloseTo(270, 6);
  });
});

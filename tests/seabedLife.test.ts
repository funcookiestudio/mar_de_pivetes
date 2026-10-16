// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { cellLife, LIFE_CELL, LIFE_TRIES, SeabedLife } from '../src/world/sea/seabedLife';

describe('world/sea/seabedLife: espalhamento', () => {
  it('a mesma célula dá sempre o mesmo recife', () => {
    const h = () => -5;
    expect(cellLife(3, -7, h)).toEqual(cellLife(3, -7, h));
    expect(cellLife(3, -7, h)).not.toEqual(cellLife(4, -7, h));
  });

  it('nada nasce em terra nem na beira da praia', () => {
    expect(cellLife(0, 0, () => 2)).toHaveLength(0);
    expect(cellLife(0, 0, () => -0.5)).toHaveLength(0);
    expect(cellLife(0, 0, () => -5).length).toBe(LIFE_TRIES);
  });

  it('as peças ficam dentro da célula e assentadas no fundo', () => {
    for (const it of cellLife(2, 5, (x) => -3 - x * 0.01)) {
      expect(it.x).toBeGreaterThanOrEqual(2 * LIFE_CELL);
      expect(it.x).toBeLessThan(3 * LIFE_CELL);
      expect(it.z).toBeGreaterThanOrEqual(5 * LIFE_CELL);
      expect(it.y).toBeCloseTo(-3 - it.x * 0.01 - 0.04, 6);
    }
  });

  it('o raso tem recife colorido e o fundo tem algas e pedras', () => {
    const kinds = (depth: number) => {
      const seen = new Set<string>();
      for (let i = 0; i < 30; i++) for (const it of cellLife(i, 1, () => -depth)) seen.add(it.kind);
      return seen;
    };
    const shallow = kinds(4);
    const deep = kinds(20);
    expect(shallow.has('grass') && shallow.has('brain')).toBe(true);
    expect(shallow.has('kelp')).toBe(false);
    expect(deep.has('kelp') && deep.has('rock')).toBe(true);
    expect(deep.has('grass') || deep.has('branch')).toBe(false);
  });
});

describe('world/sea/seabedLife: instâncias e cardumes', () => {
  it('só aparece mergulhando e enche as instâncias ao redor da câmera', () => {
    const life = new SeabedLife(() => -8, () => 0);
    life.update(false, 0, -3, 0, 0.1);
    expect(life.group.visible).toBe(false);
    life.update(true, 0, -3, 0, 0.1);
    expect(life.group.visible).toBe(true);
    const total = Object.values(life.counts()).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(500);
    life.dispose();
  });

  it('os peixes ficam entre o fundo e a superfície', () => {
    const life = new SeabedLife(() => -6, () => 0);
    for (let k = 0; k < 200; k++) life.update(true, 0, -3, 0, 1 / 30);
    for (let f = 0; f < 50; f++) {
      const [, y] = life.fishAt(f);
      expect(y).toBeGreaterThan(-6.4);
      expect(y).toBeLessThan(0);
    }
    life.dispose();
  });
});

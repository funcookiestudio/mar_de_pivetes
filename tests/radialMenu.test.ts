// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { angDiff, getSubTabAngles, hasSubs, resolveStickSelection } from '../src/ui/radialOrders';

const TAU = Math.PI * 2;
const items = (n: number, withSubs: number[] = []) =>
  Array.from({ length: n }, (_, i) => ({
    id: `i${i}`,
    subTabs: withSubs.includes(i) ? [{ id: 'a' }, { id: 'b' }, { id: 'c' }] : undefined,
  }));
const none = { index: -1, sub: -1, ring: false };

describe('ui/radialOrders', () => {
  describe('angDiff', () => {
    it('devolve a menor diferença angular com sinal', () => {
      expect(angDiff(0.1, 0)).toBeCloseTo(0.1, 10);
      expect(angDiff(0, 0.1)).toBeCloseTo(-0.1, 10);
      expect(angDiff(TAU - 0.1, 0.1)).toBeCloseTo(-0.2, 10);
    });
  });

  describe('hasSubs', () => {
    it('detecta subtabs e ignora itens desabilitados ou vazios', () => {
      expect(hasSubs(items(1, [0])[0])).toBe(true);
      expect(hasSubs(items(1)[0])).toBe(false);
      expect(hasSubs({ disabled: true, subTabs: [{}] })).toBe(false);
      expect(hasSubs(null)).toBe(false);
    });
  });

  describe('getSubTabAngles', () => {
    it('devolve um ângulo por subtab, em [0, 2PI)', () => {
      const list = items(6, [2]);
      const angles = getSubTabAngles(2, 6, list[2]);
      expect(angles).toHaveLength(3);
      for (const a of angles) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThan(TAU);
      }
    });

    it('as subtabs ficam em leque ao redor do item pai', () => {
      const list = items(6, [2]);
      const centre = (2 * TAU) / 6;
      const angles = getSubTabAngles(2, 6, list[2]);
      expect(angDiff(angles[1], centre)).toBeCloseTo(0, 8);
      expect(angDiff(angles[0], centre)).toBeLessThan(0);
      expect(angDiff(angles[2], centre)).toBeGreaterThan(0);
    });

    it('item sem subtabs não gera ângulos', () => {
      expect(getSubTabAngles(0, 4, items(4)[0])).toEqual([]);
    });
  });

  describe('resolveStickSelection', () => {
    // Ângulo 0 do menu = para cima (jdy negativo na tela).
    it('dentro da zona morta não seleciona nada', () => {
      expect(resolveStickSelection(2, 2, items(4), none)).toEqual(none);
    });

    it('sem itens não seleciona nada', () => {
      expect(resolveStickSelection(0, -50, [], none)).toEqual(none);
    });

    it('seleciona o item pela direção do analógico', () => {
      const list = items(4);
      expect(resolveStickSelection(0, -15, list, none).index).toBe(0); // cima
      expect(resolveStickSelection(15, 0, list, none).index).toBe(1); // direita
      expect(resolveStickSelection(0, 15, list, none).index).toBe(2); // baixo
      expect(resolveStickSelection(-15, 0, list, none).index).toBe(3); // esquerda
    });

    it('não entra no anel externo perto do centro', () => {
      expect(resolveStickSelection(0, -15, items(4, [0]), none).ring).toBe(false);
    });

    it('no anel externo trava o item pai e escolhe a subtab', () => {
      const list = items(4, [0]);
      const prev = { index: 0, sub: -1, ring: false };
      const r = resolveStickSelection(0, -40, list, prev);
      expect(r.ring).toBe(true);
      expect(r.index).toBe(0);
      expect(r.sub).toBe(1); // subtab central do leque
    });

    it('histerese: já no anel externo, continua nele a uma distância menor', () => {
      const list = items(4, [0]);
      const inside = resolveStickSelection(0, -23, list, { index: 0, sub: 1, ring: true });
      const outside = resolveStickSelection(0, -23, list, { index: 0, sub: -1, ring: false });
      expect(inside.ring).toBe(true);
      expect(outside.ring).toBe(false);
    });
  });
});

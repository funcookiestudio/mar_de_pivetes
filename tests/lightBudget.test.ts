import { describe, expect, it } from 'vitest';
import { LIGHT_SLOTS, pickLights } from '../src/core/lightBudget';

const L = (x: number, intensity: number, distance = 9) => ({ x, y: 0, z: 0, intensity, distance });

describe('core/lightBudget', () => {
  it('escolhe no máximo LIGHT_SLOTS luzes, as acesas e ao alcance, da que mais pesa para a que menos', () => {
    const lights = [L(1, 5), L(0.5, 0), L(3, 5), L(40, 9), L(2, 2), L(5, 5), L(4, 5), L(6, 5)];
    const pick = pickLights(lights, 0, 0, 0);
    expect(pick.length).toBe(LIGHT_SLOTS);
    expect(pick).not.toContain(1); // apagada
    expect(pick).not.toContain(3); // longe demais para o alcance dela
    expect(pick[0]).toBe(0);
    expect(pick.slice(1)).toEqual([2, 6, 5]);
  });

  it('luz sem limite de alcance conta de qualquer distância', () => {
    expect(pickLights([L(500, 3, 0)], 0, 0, 0)).toEqual([0]);
  });
});

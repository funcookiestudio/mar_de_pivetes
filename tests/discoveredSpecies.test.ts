// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { loadDiscoveredSpecies, parseDiscoveredSpecies, saveDiscoveredSpecies } from '../src/core/discoveredSpecies';

afterEach(() => localStorage.clear());

describe('core/discoveredSpecies', () => {
  it('guarda e recupera as espécies descobertas', () => {
    saveDiscoveredSpecies([0, 4, 9]);
    expect(loadDiscoveredSpecies()).toEqual([0, 4, 9]);
  });

  it('sem nada salvo, começa vazio', () => {
    expect(loadDiscoveredSpecies()).toEqual([]);
  });

  it('descarta dados inválidos, negativos e repetidos', () => {
    expect(parseDiscoveredSpecies('{"a":1}')).toEqual([]);
    expect(parseDiscoveredSpecies('lixo{')).toEqual([]);
    expect(parseDiscoveredSpecies(null)).toEqual([]);
    expect(parseDiscoveredSpecies('[1, 1, -2, 3.5, "x", 2]')).toEqual([1, 2]);
  });
});

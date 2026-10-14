// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { fishingSystem } from '../src/world/fishing';
import { RODS } from '../src/world/fishing/rods';

/**
 * Carretel/nó de linha de cada vara. Varas com molinete (`r > 0`) têm um carretel animado; varas com guias mas sem
 * molinete (`q > 0`, `r = 0`) têm um pequeno nó de linha perto do cabo; as mais simples não têm nenhum dos dois.
 */
describe('world/fishing rodModel: carretel', () => {
  RODS.forEach((rod, k) => {
    it(`vara ${k} "${rod.n}"`, () => {
      fishingSystem.buildRod(k);
      if (rod.r > 0) {
        expect(fishingSystem.spool, 'carretel').not.toBeNull();
        expect(fishingSystem.crank, 'manivela').not.toBeNull();
      } else if (rod.q > 0) {
        expect(fishingSystem.spool, 'nó de linha').not.toBeNull();
        expect(fishingSystem.crank, 'sem manivela').toBeNull();
      } else {
        expect(fishingSystem.spool, 'sem carretel').toBeNull();
        expect(fishingSystem.crank).toBeNull();
      }
    });
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AMMO } from '../src/combat/cannon/ammo';
import { BAL, DEFAULT_BALLISTICS_ENV, dmgOf, isTerrainImpact, launch, sim, step } from '../src/combat/cannon/ballistics';
import { LV } from '../src/combat/cannon/levels';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const calm = v3();

describe('combat/cannon/ballistics', () => {
  describe('step', () => {
    it('aplica gravidade a um projétil parado', () => {
      const p = v3(0, 10, 0);
      const v = v3();
      step(p, v, 1, calm);
      expect(v.y).toBeCloseTo(-BAL.g * BAL.DT, 10);
      expect(p.y).toBeLessThan(10);
    });

    it('o arrasto reduz a velocidade horizontal', () => {
      const p = v3();
      const v = v3(20, 0, 0);
      step(p, v, 1, calm);
      expect(v.x).toBeLessThan(20);
      expect(v.x).toBeGreaterThan(0);
    });

    it('vento a favor reduz o arrasto relativo', () => {
      const a = v3(20, 0, 0);
      const b = v3(20, 0, 0);
      step(v3(), a, 1, calm);
      step(v3(), b, 1, v3(10, 0, 0));
      expect(b.x).toBeGreaterThan(a.x);
    });
  });

  describe('sim', () => {
    it('um disparo horizontal de altura 5 m cai no mar (y = -4) à frente', () => {
      const r = sim(v3(0, 5, 0), v3(0, 0, 20), 1);
      expect(r.land.y).toBeCloseTo(-4, 5);
      expect(r.land.z).toBeGreaterThan(0);
      expect(r.rng).toBeGreaterThan(5);
      expect(r.ang).toBeGreaterThan(0);
    });

    it('maior elevação, em ângulos baixos, aumenta o alcance', () => {
      const v = 25;
      const at = (deg: number) => {
        const e = (deg * Math.PI) / 180;
        return sim(v3(0, 0, 0), v3(0, Math.sin(e) * v, Math.cos(e) * v), 1).rng;
      };
      expect(at(15)).toBeGreaterThan(at(5));
      expect(at(30)).toBeGreaterThan(at(15));
    });

    it('um projétil mais arrastado (cd maior) cai mais perto', () => {
      const shot = (cd: number) => sim(v3(0, 2, 0), v3(0, 8, 25), cd).rng;
      expect(shot(3)).toBeLessThan(shot(1));
    });

    it('respeita o relevo: bate numa colina antes do mar', () => {
      // Rampa contínua: sobe 5 m a cada metro além de z = 10.
      const ramp = (_x: number, z: number) => Math.max(-4, (z - 10) * 5 - 4);
      const env = { ...DEFAULT_BALLISTICS_ENV, terrain: ramp };
      const r = sim(v3(0, 5, 0), v3(0, 0, 20), 1, env);
      const sea = sim(v3(0, 5, 0), v3(0, 0, 20), 1);
      expect(r.land.z).toBeLessThan(sea.land.z);
      expect(r.land.y).toBeCloseTo(ramp(r.land.x, r.land.z), 3);
      expect(r.land.y).toBeGreaterThan(-4);
    });
  });

  describe('isTerrainImpact', () => {
    it('é verdadeiro só quando o terreno supera a água em mais de 5 cm', () => {
      const env = { ...DEFAULT_BALLISTICS_ENV, water: () => 0, terrain: () => 0.04 };
      expect(isTerrainImpact(0, 0, env)).toBe(false);
      expect(isTerrainImpact(0, 0, { ...env, terrain: () => 0.06 })).toBe(true);
    });
  });

  describe('launch', () => {
    it('com elevação 0 e azimute 0 a direção é +X e a velocidade é a nominal', () => {
      const c = LV[0];
      const r = launch(c, 1, 0, 0, 0, 0);
      expect(r.d.x).toBeCloseTo(1, 8);
      expect(r.vn).toBeCloseTo(c.vel * BAL.CH[1], 8);
      expect(r.v.length()).toBeCloseTo(r.vn, 8);
    });

    it('soma a velocidade do navio ao projétil', () => {
      const r = launch(LV[0], 1, 0, 0, 0, v3(0, 0, 4));
      expect(r.v.z).toBeCloseTo(4, 8);
    });

    it('aceita a velocidade do navio como número (eixo Z)', () => {
      const r = launch(LV[0], 1, 0, 0, 0, 3);
      expect(r.v.z).toBeCloseTo(3, 8);
    });
  });

  describe('dmgOf', () => {
    it('usa o multiplicador da munição por tipo de alvo', () => {
      const b = { dano: 10, am: 1, v: v3(0, 0, 20), vn: 20 };
      expect(dmgOf(b, 'sail')).toBeCloseTo(10 * AMMO[1].k.sail, 8);
      expect(dmgOf(b, 'hull')).toBeCloseTo(10 * AMMO[1].k.hull, 8);
    });

    it('cresce com o quadrado da velocidade e satura em 1,3x', () => {
      const slow = dmgOf({ dano: 10, am: 0, v: v3(0, 0, 10), vn: 20 }, 'hull');
      const nominal = dmgOf({ dano: 10, am: 0, v: v3(0, 0, 20), vn: 20 }, 'hull');
      const fast = dmgOf({ dano: 10, am: 0, v: v3(0, 0, 200), vn: 20 }, 'hull');
      expect(slow).toBeCloseTo(nominal / 4, 8);
      expect(fast).toBeCloseTo(10 * 1.3 * 1.3, 8);
    });
  });
});

describe('combat/cannon dados', () => {
  it('os níveis de canhão crescem em dano', () => {
    for (let i = 1; i < LV.length; i++) expect(LV[i].dano).toBeGreaterThan(LV[i - 1].dano);
  });

  it('toda munição define multiplicadores para casco, mastro e vela', () => {
    for (const a of AMMO) {
      expect(a.k.hull).toBeGreaterThan(0);
      expect(a.k.mast).toBeGreaterThan(0);
      expect(a.k.sail).toBeGreaterThan(0);
    }
  });

  it('a corrente é a melhor contra velas e a maciça contra o casco', () => {
    expect(AMMO[1].k.sail).toBeGreaterThan(AMMO[0].k.sail);
    expect(AMMO[0].k.hull).toBeGreaterThan(AMMO[1].k.hull);
  });
});

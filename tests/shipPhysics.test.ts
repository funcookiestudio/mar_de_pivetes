// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { AN, HM, ST, WI } from '../src/core/state';
import { SH } from '../src/ship/ship';
import { updShipPhysics } from '../src/ship/updShipPhysics';

const DT = 1 / 60;

/** Vento soprando para +Z (de popa para quem navega com rumo 0), em m/s. */
const WIND = { ang: 0, vx: 0, vz: 10 };

function resetShip() {
  Object.assign(ST, { px: 0, pz: 0, v: 0, sw: 0, hd: 0, r: 0, heel: 0, hr: 0, y: 0, vy: 0 });
  Object.assign(AN, { d: 0, t: 0, set: 0 });
  HM.a = 0;
  HM.t = 0;
  WI.s = 10;
  WI.vx = WIND.vx;
  WI.vz = WIND.vz;
  for (const s of SH.sails) {
    s.t = 1;
    s.d = 1;
  }
}

function run(seconds: number) {
  let last = updShipPhysics(DT, 0.4, 1, WIND.ang, WIND.vx, WIND.vz);
  for (let i = 1; i < seconds / DT; i++) last = updShipPhysics(DT, 0.4, 1, WIND.ang, WIND.vx, WIND.vz);
  return last;
}

describe('ship/updShipPhysics (caracterização)', () => {
  beforeEach(resetShip);

  it('o navio tem velas', () => {
    expect(SH.sails.length).toBeGreaterThan(0);
  });

  it('com velas abertas e vento de popa o navio ganha velocidade para a frente', () => {
    run(10);
    expect(ST.v).toBeGreaterThan(0.5);
    expect(Number.isFinite(ST.v)).toBe(true);
  });

  it('sem velas o navio fica muito mais lento que com velas', () => {
    run(10);
    const withSails = ST.v;

    resetShip();
    for (const s of SH.sails) {
      s.t = 0;
      s.d = 0;
    }
    run(10);
    expect(ST.v).toBeLessThan(withSails);
  });

  it('a velocidade permanece finita e limitada em 60 s de simulação', () => {
    run(60);
    expect(Number.isFinite(ST.v)).toBe(true);
    expect(Math.abs(ST.v)).toBeLessThan(40);
  });

  it('o resultado não contém NaN', () => {
    const r = run(1);
    for (const k of ['hb', 'hs', 'hp', 'ht', 'shipY', 'ax', 'az'] as const) {
      expect(Number.isFinite(r[k]), k).toBe(true);
    }
  });

  it('a âncora desce até 1 e é recolhida até 0', () => {
    AN.t = 1;
    run(3);
    expect(AN.d).toBe(1);
    AN.t = 0;
    run(4);
    expect(AN.d).toBe(0);
  });
});

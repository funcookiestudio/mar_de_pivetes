// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { anchorState, resetGameWorld, SEAS, shipState, windState } from '../src/core/state';
import { archipelagoTerrain } from '../src/world/archipelago';
import { SPAWN } from '../src/world/islands/landmarks';
import { shipModel } from '../src/ship/ship';
import { updShipPhysics } from '../src/ship/updShipPhysics';

const DT = 1 / 60;

/** Vento soprando para +Z (de popa para quem navega com rumo 0), em m/s. */
const WIND = { ang: 0, vx: 0, vz: 10 };

function resetShip() {
  resetGameWorld();
  // a origem do mundo é a Ilha do Kraken: o navio parte do píer pirata
  shipState.px = SPAWN.x;
  shipState.pz = SPAWN.z;
  shipState.hd = SPAWN.heading;
  windState.s = 10;
  windState.vx = WIND.vx;
  windState.vz = WIND.vz;
  for (const s of shipModel.sails) {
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
    expect(shipModel.sails.length).toBeGreaterThan(0);
  });

  it('com velas abertas e vento de popa o navio ganha velocidade para a frente', () => {
    run(10);
    expect(shipState.v).toBeGreaterThan(0.5);
    expect(Number.isFinite(shipState.v)).toBe(true);
  });

  it('sem velas o navio fica muito mais lento que com velas', () => {
    run(10);
    const withSails = shipState.v;

    resetShip();
    for (const s of shipModel.sails) {
      s.t = 0;
      s.d = 0;
    }
    run(10);
    expect(shipState.v).toBeLessThan(withSails);
  });

  it('a velocidade permanece finita e limitada em 60 s de simulação', () => {
    run(60);
    expect(Number.isFinite(shipState.v)).toBe(true);
    expect(Math.abs(shipState.v)).toBeLessThan(40);
  });

  it('o resultado não contém NaN', () => {
    const r = run(1);
    for (const k of ['hb', 'hs', 'hp', 'ht', 'shipY', 'ax', 'az'] as const) {
      expect(Number.isFinite(r[k]), k).toBe(true);
    }
  });

  it('a âncora desce até 1 e é recolhida até 0', () => {
    anchorState.t = 1;
    run(3);
    expect(anchorState.d).toBe(1);
    anchorState.t = 0;
    run(4);
    expect(anchorState.d).toBe(0);
  });

  describe('integração vento x ondas', () => {
    /** Navio com o rumo travado, sem terreno e sem ondas; vento soprando para +Z. */
    function speedWithHeading(hd: number, seconds: number) {
      vi.spyOn(archipelagoTerrain, 'getHeight').mockReturnValue(-50);
      SEAS.amp = 0;
      shipState.hd = hd;
      for (let i = 0; i < seconds / DT; i++) {
        SEAS.wt += DT;
        updShipPhysics(DT, 0.4, 1, WIND.ang, WIND.vx, WIND.vz);
        shipState.hd = hd;
        shipState.r = 0;
      }
      vi.restoreAllMocks();
      return shipState.v;
    }

    it('contra o vento (zona morta) o navio não anda mais rápido que com vento de popa', () => {
      // hd = π: proa para -Z, de frente para o vento que sopra para +Z
      const upwind = speedWithHeading(Math.PI, 20);
      resetShip();
      const downwind = speedWithHeading(0, 20);
      expect(upwind).toBeLessThan(1);
      expect(downwind).toBeGreaterThan(upwind + 2);
    });

    it('a força das ondas sobre o casco não depende da taxa de quadros', () => {
      const meanWaveForce = (dt: number) => {
        resetShip();
        for (const s of shipModel.sails) {
          s.t = 0;
          s.d = 0;
        }
        SEAS.amp = 1;
        SEAS.wt = 3;
        let sum = 0;
        let n = 0;
        for (let i = 0; i < 20 / dt; i++) {
          SEAS.wt += dt;
          updShipPhysics(dt, 0.4, 1, 0, 0, 0);
          sum += Math.abs(shipState.surge) + Math.abs(shipState.sway);
          n++;
        }
        return sum / n;
      };
      const at60 = meanWaveForce(1 / 60);
      const at144 = meanWaveForce(1 / 144);
      expect(at144 / at60).toBeGreaterThan(0.85);
      expect(at144 / at60).toBeLessThan(1.15);
    });

    it('com vento pelo través o navio inclina para sotavento (~10°), simetricamente nos dois bordos', () => {
      const heelAt = (hd: number) => {
        resetShip();
        vi.spyOn(archipelagoTerrain, 'getHeight').mockReturnValue(-50);
        SEAS.amp = 0;
        shipState.hd = hd;
        for (let i = 0; i < 25 / DT; i++) {
          SEAS.wt += DT;
          const ch = Math.cos(hd);
          const sh = Math.sin(hd);
          const a = Math.max(-1.2, Math.min(1.2, Math.atan2(WIND.vx * ch - WIND.vz * sh, WIND.vx * sh + WIND.vz * ch)));
          for (const g of shipModel.rigs) g.t = a;
          updShipPhysics(DT, 0.4, 1, WIND.ang, WIND.vx, WIND.vz);
          shipState.hd = hd;
          shipState.r = 0;
        }
        vi.restoreAllMocks();
        return shipState.heel;
      };
      // hd = -π/2: o vento (para +Z) chega por +X do navio, então a banda é positiva (sotavento a +X)
      const star = heelAt(-Math.PI / 2);
      const port = heelAt(Math.PI / 2);
      expect(star).toBeGreaterThan(0.1);
      expect(star).toBeLessThan(0.3);
      expect(port).toBeCloseTo(-star, 1);
    });
  });
});

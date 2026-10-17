import { describe, expect, it } from 'vitest';
import { stepSurface, StrideTracker, strideLength, type GroundInfo } from '../src/core/footsteps';
import { renderFootstep, STEP_SURFACES, STEP_VARIANTS } from '../src/core/footstepSynth';
import { GROUND } from '../src/world/islands/palette';

const ground = (over: Partial<GroundInfo>): GroundInfo => ({
  h: 5,
  soil: 'soil',
  ground: 0,
  dirt: 0,
  onStructure: false,
  ...over,
});

describe('footsteps: superfície pisada', () => {
  it('escolhe a superfície pela altura e pelo solo, como as cores do relevo', () => {
    expect(stepSurface(ground({ h: 0.8 }))).toBe('sand');
    expect(stepSurface(ground({ h: 5 }))).toBe('grass');
    expect(stepSurface(ground({ h: 5, dirt: 0.8 }))).toBe('dirt');
    expect(stepSurface(ground({ h: 15, soil: 'rock' }))).toBe('stone');
    expect(stepSurface(ground({ h: 0.05 }))).toBe('water');
    expect(stepSurface(ground({ h: -0.3 }))).toBe('water');
  });

  it('usa o material das ilhas desenhadas', () => {
    expect(stepSurface(ground({ h: 3, ground: GROUND.sand }))).toBe('sand');
    expect(stepSurface(ground({ h: 3, ground: GROUND.path }))).toBe('dirt');
    expect(stepSurface(ground({ h: 3, ground: GROUND.jungle }))).toBe('grass');
    expect(stepSurface(ground({ h: 3, soil: 'rock', ground: GROUND.cliff }))).toBe('stone');
  });

  it('construção vence o terreno e a água debaixo dela', () => {
    expect(stepSurface(ground({ h: -2, onStructure: true }))).toBe('wood');
  });
});

describe('footsteps: passada', () => {
  it('passo mais longo quanto mais rápido', () => {
    expect(strideLength(5)).toBeGreaterThan(strideLength(2));
  });

  it('dá um passo a cada passada, alternando os pés', () => {
    const t = new StrideTracker();
    const feet: string[] = [];
    for (let i = 0; i < 100; i++) {
      const f = t.advance(0.05, 2.75);
      if (f) feet.push(f);
    }
    // 5 m a ~0,93 m por passo
    expect(feet.length).toBe(5);
    expect(feet[0]).not.toBe(feet[1]);
    expect(feet[0]).toBe(feet[2]);
  });

  it('depois de parar, o primeiro passo demora meia passada', () => {
    const t = new StrideTracker();
    t.reset();
    const stride = strideLength(2.75);
    expect(t.advance(stride * 0.4, 2.75)).toBeNull();
    expect(t.advance(stride * 0.2, 2.75)).not.toBeNull();
  });
});

describe('footsteps: síntese', () => {
  const brightness = (x: Float32Array): number => {
    let d = 0;
    let e = 0;
    for (let i = 1; i < x.length; i++) {
      d += (x[i] - x[i - 1]) ** 2;
      e += x[i] ** 2;
    }
    return d / e;
  };

  it('é determinística', () => {
    expect(renderFootstep('sand', 1)).toEqual(renderFootstep('sand', 1));
  });

  it.each(STEP_SURFACES)('%s: amostras válidas, normalizadas, curtas e sem corte no fim', (surface) => {
    for (let v = 0; v < STEP_VARIANTS; v++) {
      const x = renderFootstep(surface, v);
      expect(x.length / 44100).toBeLessThan(0.55);
      let peak = 0;
      for (const s of x) {
        expect(Number.isFinite(s)).toBe(true);
        peak = Math.max(peak, Math.abs(s));
      }
      expect(peak).toBeCloseTo(0.9, 2);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(0.01);
    }
  });

  it('as versões de uma superfície são diferentes entre si', () => {
    for (const surface of STEP_SURFACES) {
      const a = renderFootstep(surface, 0);
      const b = renderFootstep(surface, 1);
      expect(a).not.toEqual(b);
    }
  });

  it('pedra é mais brilhante que terra e que grama', () => {
    const avg = (s: (typeof STEP_SURFACES)[number]) => {
      let sum = 0;
      for (let v = 0; v < STEP_VARIANTS; v++) sum += brightness(renderFootstep(s, v));
      return sum / STEP_VARIANTS;
    };
    expect(avg('stone')).toBeGreaterThan(avg('dirt'));
    expect(avg('grass')).toBeGreaterThan(avg('dirt'));
  });
});

import { describe, expect, it } from 'vitest';
import { approach, createViewBlend, resetViewBlend, stepViewBlend, VIEW_BLEND, VIEW_DIVE, VIEW_SWIM, VIEW_WALK } from '../src/player/viewBlend';

const DT = 1 / 60;

/** Roda `t` segundos no modo `mode` com alvo fixo; devolve as alturas na tela, quadro a quadro. */
function run(b: ReturnType<typeof createViewBlend>, mode: number, y: number, t: number, pit = 0, roll = 0): number[] {
  const ys: number[] = [];
  for (let i = 0; i < Math.round(t / DT); i++) ys.push(stepViewBlend(b, mode, 0, y, 0, pit, roll, DT).y);
  return ys;
}

describe('player/viewBlend: transições da visão', () => {
  it('primeiro quadro (ou depois de reiniciar) vai direto ao alvo', () => {
    const b = createViewBlend();
    expect(stepViewBlend(b, VIEW_WALK, 3, 1.65, -2, 0.1, 0, DT)).toMatchObject({ x: 3, y: 1.65, z: -2, pit: 0.1, roll: 0 });
    resetViewBlend(b);
    expect(stepViewBlend(b, VIEW_SWIM, 3, 0.16, -2, 0, 0, DT).y).toBe(0.16);
  });

  it('caminhar → nadar: os olhos descem sem degrau e chegam em ~0,4 s', () => {
    const b = createViewBlend();
    run(b, VIEW_WALK, 1.25, 0.5);
    const ys = run(b, VIEW_SWIM, 0.16, 0.6);
    // Sem salto no quadro da troca (começa devagar), descida monótona sem passar do ponto
    expect(1.25 - ys[0]).toBeLessThan(0.03);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1]);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0.16);
    // ~95% do caminho em 0,4 s
    expect(ys[Math.round(0.4 / DT) - 1] - 0.16).toBeLessThan(0.05 * 1.09);
    expect(ys[ys.length - 1]).toBeCloseTo(0.16, 1);
  });

  it('nadar → caminhar: sobe contínuo; inclinação e balanço também somem aos poucos', () => {
    const b = createViewBlend();
    run(b, VIEW_SWIM, 0.16, 0.3, 0.05, 0.04);
    const v = stepViewBlend(b, VIEW_WALK, 0, 1.9, 0, 0, 0, DT);
    expect(v.y).toBeLessThan(0.2);
    expect(v.pit).toBeGreaterThan(0.04);
    expect(v.roll).toBeGreaterThan(0.03);
    run(b, VIEW_WALK, 1.9, 0.8);
    expect(b.y).toBeCloseTo(1.9, 2);
    expect(b.roll).toBeCloseTo(0, 3);
  });

  it('nadar ↔ mergulhar: a câmera atravessa a superfície contínua nos dois sentidos', () => {
    const b = createViewBlend();
    run(b, VIEW_SWIM, 0.16, 0.3);
    const down = run(b, VIEW_DIVE, -0.2, 0.6);
    expect(0.16 - down[0]).toBeLessThan(0.05);
    const up = run(b, VIEW_SWIM, 0.16, 0.6);
    expect(up[0] - down[down.length - 1]).toBeLessThan(0.05);
    expect(up[up.length - 1]).toBeCloseTo(0.16, 2);
  });

  it('teleporte (mais longe que MAX_JUMP) troca na hora', () => {
    const b = createViewBlend();
    run(b, VIEW_SWIM, 0.16, 0.2);
    expect(stepViewBlend(b, VIEW_WALK, 0, VIEW_BLEND.MAX_JUMP + 1, 0, 0, 0, DT).y).toBe(VIEW_BLEND.MAX_JUMP + 1);
  });

  it('não depende da taxa de quadros', () => {
    const a = createViewBlend();
    const c = createViewBlend();
    stepViewBlend(a, VIEW_WALK, 0, 1, 0, 0, 0, DT);
    stepViewBlend(c, VIEW_WALK, 0, 1, 0, 0, 0, DT);
    for (let i = 0; i < 12; i++) stepViewBlend(a, VIEW_SWIM, 0, 0, 0, 0, 0, 1 / 60);
    for (let i = 0; i < 6; i++) stepViewBlend(c, VIEW_SWIM, 0, 0, 0, 0, 0, 1 / 30);
    expect(a.y).toBeGreaterThan(0.1);
    expect(a.y).toBeCloseTo(c.y, 6);
    expect(approach(1, 0, 0.1, 0.1)).toBeCloseTo(Math.exp(-1));
  });
});

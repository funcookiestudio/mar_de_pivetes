// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { arcPath, RING, ringPoint, vitalColor } from '../src/components/vitalsRing';
import { VitalsRing } from '../src/components/VitalsRing';

describe('anel de vida da bússola', () => {
  it('os pontos do anel ficam a RING.r do centro; a esquerda e a direita são espelhadas', () => {
    for (const deg of [0, 22, 90, 172, 180]) {
      const [lx, ly] = ringPoint('left', deg);
      const [rx, ry] = ringPoint('right', deg);
      expect(Math.hypot(lx - RING.cx, ly - RING.cy)).toBeCloseTo(RING.r, 9);
      expect(lx - RING.cx).toBeCloseTo(-(rx - RING.cx), 9);
      expect(ly).toBeCloseTo(ry, 9);
    }
    expect(ringPoint('left', 0)[1]).toBeGreaterThan(RING.cy); // 0° é a base do anel
    expect(ringPoint('left', 180)[1]).toBeLessThan(RING.cy);
  });

  it('o arco enche da base para cima: começa no mesmo ponto e termina mais alto quanto mais cheio', () => {
    const endY = (d: string) => Number(d.split(' ').at(-1));
    const half = arcPath('left', 0.5);
    const full = arcPath('left', 1);
    expect(half.startsWith(arcPath('left', 1).slice(0, 12))).toBe(true);
    expect(endY(full)).toBeLessThan(endY(half));
    expect(endY(half)).toBeLessThan(ringPoint('left', RING.from)[1]);
    // esquerda: sentido horário (sweep 1); direita: anti-horário (sweep 0)
    expect(arcPath('left')).toMatch(/ 0 [01] 1 /);
    expect(arcPath('right')).toMatch(/ 0 [01] 0 /);
    // cheio passa de 90° mas não de 180°: arco pequeno
    expect(arcPath('left')).toMatch(/ 0 0 1 /);
    expect(arcPath('left', 0)).toContain(arcPath('left', 0).split(' ')[0]);
  });

  it('as cores: verde do jogador, azul do casco; âmbar abaixo de 30% e vermelho abaixo de 15%', () => {
    expect(vitalColor('player', 100)).toBe('#38ef7d');
    expect(vitalColor('ship', 100)).toBe('#3aa8ff');
    expect(vitalColor('ship', 30)).toBe('#f59e0b');
    expect(vitalColor('player', 15)).toBe('#ff4d4d');
  });

  it('desenha as duas metades com coração à esquerda e chaves cruzadas à direita, e a vida de cada uma', () => {
    const full = renderToStaticMarkup(React.createElement(VitalsRing, { player: 100, ship: 100 }));
    expect(full).toContain('Vida do jogador: 100%');
    expect(full).toContain('Casco do navio: 100%');
    expect(full).toContain('#38ef7d');
    expect(full).toContain('#3aa8ff');
    const low = renderToStaticMarkup(React.createElement(VitalsRing, { player: 12, ship: 0 }));
    expect(low).toContain('health-blink');
    expect(low).toContain('Casco do navio: 0%');
    // casco zerado: sem trecho cheio azul além do distintivo
    expect((low.match(/stroke="#3aa8ff"/g) ?? []).length).toBeLessThan((full.match(/stroke="#3aa8ff"/g) ?? []).length);
  });
});

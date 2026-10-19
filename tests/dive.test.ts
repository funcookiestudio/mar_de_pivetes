// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DIVE, hullHalfWidth, keelAt, pushOutOfHull, stepBreath, swimDirection } from '../src/player/dive';
import { HULL_B, HULL_W } from '../src/ship/build/hull';
import { boxCollider, ColliderSet, cylCollider } from '../src/world/islands/colliders';
import { toDisplay, underwaterFogDensity, waterColor } from '../src/ocean/systems/sea/underwaterSystem';

describe('player/dive: fôlego', () => {
  it('fôlego cheio dura BREATH s nadando normal e menos acelerando', () => {
    let o2 = 1;
    for (let t = 0; t < DIVE.BREATH - 0.5; t += 0.5) o2 = stepBreath(o2, 0.5, true, false);
    expect(o2).toBeGreaterThan(0);
    expect(stepBreath(o2, 1, true, false)).toBe(0);
    expect(1 - stepBreath(1, 1, true, true)).toBeCloseTo(DIVE.SPRINT_DRAIN / DIVE.BREATH);
  });

  it('na superfície enche de vazio a cheio em REFILL s e não passa de 1', () => {
    expect(stepBreath(0, DIVE.REFILL / 2, false, false)).toBeCloseTo(0.5);
    expect(stepBreath(0.9, 10, false, false)).toBe(1);
  });
});

describe('player/dive: direção de nado', () => {
  it('olhando para frente (yaw 0 = −z) nada reto; olhando para baixo, afunda', () => {
    const d = swimDirection(0, 0, 1, 0);
    expect(d.z).toBeCloseTo(-1);
    expect(d.y).toBeCloseTo(0);
    const down = swimDirection(0, -Math.PI / 4, 1, 0);
    expect(down.y).toBeCloseTo(-Math.SQRT1_2);
    expect(Math.hypot(down.x, down.y, down.z)).toBeCloseTo(1);
  });

  it('de lado (strafe) não sobe nem desce', () => {
    const d = swimDirection(0.7, 0.9, 0, 1);
    expect(d.y).toBe(0);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(1);
  });
});

describe('player/dive: casco do navio embaixo d\'água', () => {
  it('quilha e meia boca seguem as estações do casco', () => {
    expect(keelAt(-6)).toBeCloseTo(HULL_B[0]);
    expect(keelAt(-6 + 1.2 * 3)).toBeCloseTo(HULL_B[3]);
    // No fundo a boca é 20% da da amurada (mesma forma de buildHull)
    expect(hullHalfWidth(-2.4, HULL_B[3])).toBeCloseTo(HULL_W[3] * 0.2);
  });

  it('fora do casco nada muda; abaixo da quilha passa livre', () => {
    const out = { x: 0, y: 0, z: 0 };
    expect(pushOutOfHull(4, -1, 0, 0.3, out)).toBe(false);
    expect(pushOutOfHull(0, -2.5, 0, 0.3, out)).toBe(false);
    expect(pushOutOfHull(0, -1, 9, 0.3, out)).toBe(false);
  });

  it('no costado é empurrado para o lado; colado no fundo, para baixo da quilha', () => {
    const out = { x: 0, y: 0, z: 0 };
    // A 1 m de profundidade, encostando no costado de boreste
    expect(pushOutOfHull(1.2, -1, 0, 0.3, out)).toBe(true);
    expect(out.x).toBeCloseTo(hullHalfWidth(0, -1) + 0.3);
    expect(out.y).toBe(-1);
    // Logo acima da quilha, no meio: sai por baixo
    expect(pushOutOfHull(0, keelAt(0) + 0.05, 0, 0.3, out)).toBe(true);
    expect(out.y).toBeLessThan(keelAt(0));
    expect(out.x).toBe(0);
  });
});

describe('world/islands/colliders: teto (bottomAt)', () => {
  it('a base mais baixa acima de minY é o teto; o que está embaixo não conta', () => {
    const set = new ColliderSet();
    set.add(boxCollider(0, 0, 4, 4, 0, 0.6, 0.9)); // laje do píer
    set.add(cylCollider(0, 0, 0.3, -5, 0.9)); // estaca
    expect(set.bottomAt(1, 1, -2)).toBeCloseTo(0.6);
    expect(set.bottomAt(1, 1, 1)).toBe(Infinity);
    expect(set.bottomAt(0, 0, -6)).toBeCloseTo(-5);
    expect(set.bottomAt(9, 9, -2)).toBe(Infinity);
  });
});

describe('ocean/systems/underwater: visibilidade', () => {
  it('rente à superfície a água é limpa e quanto mais fundo menos se vê', () => {
    // Distância em que metade da cor some: exp(-(d·k)²) = 0,5
    const half = (k: number) => Math.sqrt(Math.LN2) / k;
    expect(half(underwaterFogDensity(1))).toBeGreaterThan(50);
    expect(half(underwaterFogDensity(24))).toBeLessThan(20);
    expect(underwaterFogDensity(10)).toBeGreaterThan(underwaterFogDensity(3));
    expect(underwaterFogDensity(80)).toBe(underwaterFogDensity(24));
  });
});

describe('ocean/systems/underwater: cores', () => {
  it('a água escurece com a fundura e à noite', () => {
    const a = waterColor(1, 1, new THREE.Color());
    const b = waterColor(20, 1, new THREE.Color());
    const n = waterColor(1, 0, new THREE.Color());
    expect(b.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(a.getHSL({ h: 0, s: 0, l: 0 }).l);
    expect(n.g).toBeLessThan(a.g * 0.3);
  });

  it('cor na tela (ACES + sRGB): preto continua preto, mais luz dá mais brilho, nada passa de 1', () => {
    const out = new THREE.Color();
    toDisplay(new THREE.Color(0, 0, 0), 1, out);
    expect(out.r + out.g + out.b).toBeLessThan(0.01);
    const lo = toDisplay(new THREE.Color(0.05, 0.2, 0.25), 1, new THREE.Color()).g;
    const hi = toDisplay(new THREE.Color(0.05, 0.2, 0.25), 2, new THREE.Color()).g;
    expect(hi).toBeGreaterThan(lo);
    toDisplay(new THREE.Color(50, 50, 50), 3, out);
    expect(Math.max(out.r, out.g, out.b)).toBeLessThanOrEqual(1);
  });
});

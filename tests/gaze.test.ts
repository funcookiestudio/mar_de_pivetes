import { describe, expect, it } from 'vitest';
import { GAZE, gazeDir, pickByGaze } from '../src/player/gaze';

describe('player/gaze: interação pelo centro da tela', () => {
  const dir = (yaw: number, pit: number) => gazeDir(yaw, pit, { x: 0, y: 0, z: 0 });
  // As três talhas do mastro grande, lado a lado (como no navio)
  const talhas = [{ x: -0.45, y: 1.34, z: -0.1 }, { x: 0, y: 1.34, z: -0.1 }, { x: 0.45, y: 1.34, z: -0.1 }];
  const eye = { x: 0, y: 2.0, z: 1.0 };
  // Olhar de (0, 2, 1) para um ponto
  const lookAt = (t: { x: number; y: number; z: number }) => {
    const dx = t.x - eye.x, dy = t.y - eye.y, dz = t.z - eye.z;
    return dir(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  };

  it('a direção segue o rumo e a inclinação (yaw 0 olha para −z; pit > 0 para cima)', () => {
    const d = dir(0, 0);
    expect(d.z).toBeCloseTo(-1);
    expect(dir(Math.PI / 2, 0).x).toBeCloseTo(-1);
    expect(dir(0, 0.5).y).toBeGreaterThan(0);
  });

  it('escolhe a talha para onde se olha, inclusive a do meio', () => {
    for (let i = 0; i < 3; i++) expect(pickByGaze(talhas, eye.x, eye.y, eye.z, lookAt(talhas[i]))).toBe(i);
  });

  it('nada fora do alcance, atrás ou longe do centro da tela', () => {
    expect(pickByGaze([{ x: 0, y: 2, z: -GAZE.reach - 0.5 }], 0, 2, 0, dir(0, 0))).toBe(-1); // longe
    expect(pickByGaze([{ x: 0, y: 2, z: 1 }], 0, 2, 0, dir(0, 0))).toBe(-1); // atrás
    expect(pickByGaze([{ x: 1, y: 2, z: -1 }], 0, 2, 0, dir(0, 0))).toBe(-1); // 45° de lado
    expect(pickByGaze([{ x: 0.1, y: 2, z: -1.5 }], 0, 2, 0, dir(0, 0))).toBe(0); // perto do centro
  });
});

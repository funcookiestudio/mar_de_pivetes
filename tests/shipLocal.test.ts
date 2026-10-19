import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { shipLocalMatrix, shipLocalPoint } from '../src/ocean/sea/shipLocal';

describe('ocean: matriz do quadro do navio', () => {
  it('mat3 × vetor = as 6 sin/cos do shader antigo, em várias poses e pontos', () => {
    let seed = 7;
    const r = (a: number, b: number) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const m = new THREE.Matrix3();
    const ref: [number, number, number] = [0, 0, 0];
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      const hd = r(-7, 7), pt = r(-0.4, 0.4), rl = r(-0.5, 0.5);
      shipLocalMatrix(m, hd, pt, rl);
      const p = new THREE.Vector3(r(-90, 90), r(-6, 6), r(-90, 90));
      shipLocalPoint(p.x, p.y, p.z, hd, pt, rl, ref);
      const q = p.clone().applyMatrix3(m);
      worst = Math.max(worst, Math.abs(q.x - ref[0]), Math.abs(q.y - ref[1]), Math.abs(q.z - ref[2]));
    }
    expect(worst).toBeLessThan(1e-9);
  });

  it('pose neutra = identidade; só heading gira em torno de y', () => {
    const m = new THREE.Matrix3();
    shipLocalMatrix(m, 0, 0, 0);
    expect(Array.from(m.elements)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const ref: [number, number, number] = [0, 0, 0];
    shipLocalPoint(0, 0, 10, Math.PI / 2, 0, 0, ref);
    expect(ref[0]).toBeCloseTo(-10, 9);
    expect(ref[2]).toBeCloseTo(0, 9);
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { blendWaterFog, commitFog } from '../src/ocean/sky/fogControl';

const uni = () => ({ uFogDensity: { value: 0 } });

describe('neblina: um só arquivo escreve no shader', () => {
  it('commitFog leva a densidade ao quadrado ao shader do mar', () => {
    const fog = new THREE.FogExp2(0xffffff, 0.003);
    const u = uni();
    commitFog(fog, u);
    expect(u.uFogDensity.value).toBeCloseTo(0.003 * 0.003, 12);
  });

  it('sem mistura (fora d\'água) fica a neblina de cima; com mistura total, a d\'água', () => {
    const water = new THREE.Color(0x062a44);
    const up = new THREE.FogExp2(0xf2d2a8, 0.004);
    const u = uni();
    const out0 = blendWaterFog(up, u, water, 0.02, 0).getHex();
    expect(out0).toBe(new THREE.Color(0xf2d2a8).getHex());
    expect(u.uFogDensity.value).toBeCloseTo(0.004 * 0.004, 12);
    const full = new THREE.FogExp2(0xf2d2a8, 0.004);
    blendWaterFog(full, u, water, 0.02, 1);
    expect(full.color.getHex()).toBe(water.getHex());
    expect(u.uFogDensity.value).toBeCloseTo(0.02 * 0.02, 12);
  });

  it('a mistura parcial fica entre as duas (densidade e cor)', () => {
    const fog = new THREE.FogExp2(0xffffff, 0.004);
    const u = uni();
    blendWaterFog(fog, u, new THREE.Color(0x000000), 0.012, 0.5);
    expect(fog.density).toBeCloseTo(0.008, 9);
    expect(fog.color.r).toBeCloseTo(0.5, 6);
    expect(u.uFogDensity.value).toBeCloseTo(0.008 * 0.008, 12);
  });
});

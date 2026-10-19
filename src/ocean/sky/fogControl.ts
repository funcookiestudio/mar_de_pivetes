import * as THREE from 'three';
import type { OceanUniforms } from '../types';

/**
 * Neblina e horizonte, em três passos que sempre rodam na mesma ordem a cada quadro (antes cada sistema mexia na neblina
 * por conta própria):
 *  1. `DayNightCycle.setTime` põe a neblina de cima: cor do horizonte e densidade pela hora (ver `DayNightCycle.ts`);
 *  2. `commitFog` (iluminação) leva a densidade ao shader do mar (neblina de distância, em densidade ao quadrado);
 *  3. `blendWaterFog` (mergulho) mistura a neblina de cima com a d'água e leva o resultado ao shader (e ao fundo da água).
 * Este arquivo é o único que escreve `uFogDensity` (o `uUnderC`, cor da água vista de baixo, é do `underwaterSystem`).
 */

/** Leva a neblina da cena (já posta pela hora do dia) ao shader do mar. */
export function commitFog(fog: THREE.FogExp2, uniforms: Pick<OceanUniforms, 'uFogDensity'>): void {
  uniforms.uFogDensity.value = fog.density * fog.density;
}

/**
 * Mistura a neblina de cima com a d'água (`color`, `density`) por `mix` (0 = só a de cima, 1 = só a d'água) e leva o
 * resultado ao shader. Devolve a cor final da neblina (o fundo da água usa a mesma).
 */
export function blendWaterFog(
  fog: THREE.FogExp2,
  uniforms: Pick<OceanUniforms, 'uFogDensity'>,
  color: THREE.Color,
  density: number,
  mix: number,
): THREE.Color {
  fog.color.lerp(color, mix);
  fog.density += (density - fog.density) * mix;
  commitFog(fog, uniforms);
  return fog.color;
}

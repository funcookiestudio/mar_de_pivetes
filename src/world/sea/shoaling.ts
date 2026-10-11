import { archipelagoTerrain } from '../archipelago';
export const SHOAL_MIN = 0.10;
export const SHOAL_DEPTH = 7.0;
export function shoalFactor(x: number, z: number): number {
  const depth = -archipelagoTerrain.getHeight(x, z);
  const t = Math.min(1, Math.max(0, depth / SHOAL_DEPTH));
  return SHOAL_MIN + (1 - SHOAL_MIN) * t * t * (3 - 2 * t);
}

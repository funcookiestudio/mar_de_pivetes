/**
 * Utilitários matemáticos para simulação de física, navegação e rotações.
 */

export const D2 = Math.PI / 180; // Graus para radianos

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Normaliza um ângulo em radianos para o intervalo [-PI, PI].
 */
export function wrapA(a: number): number {
  while (a < -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

/**
 * Interpolação linear.
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Retorna um número pseudoaleatório entre min e max, ou entre 0 e 1 se não especificado.
 */
export function rnd(min?: number, max?: number): number {
  if (min !== undefined && max !== undefined) {
    return min + Math.random() * (max - min);
  }
  return Math.random();
}

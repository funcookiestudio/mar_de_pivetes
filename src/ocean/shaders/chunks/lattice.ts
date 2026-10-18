import { snapWavenumber } from '../../../core/torus';

/** Número de onda (rad/m) levado à rede do toro (múltiplo de 2π/W), escrito como literal GLSL. */
export const snapGlsl = (freq: number): string => snapWavenumber(freq).toFixed(9);

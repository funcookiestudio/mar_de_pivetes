export const MIN_HEIGHT = -24; // Profundidade mínima da base
export const MAX_HEIGHT = 60;  // Altura máxima do relevo

/**
 * O oceano é opaco (cor sólida) e a cada instante a superfície fica no máximo ~3,6 x altura-da-onda abaixo de y = 0.
 * Terreno mais fundo que isto nunca aparece, e só custa vértices, pixels e draw calls: é escondido.
 */
export const UNDERWATER_HIDE_Y = -10;
/** Raio (m) ao redor do foco em que o oceano cobre a vista (o mar tem ±420 m): só aí o terreno submerso é escondido. */
export const OCEAN_COVER_RADIUS = 380;

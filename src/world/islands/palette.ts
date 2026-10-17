import * as THREE from 'three';

/**
 * Materiais do chão das ilhas desenhadas (cores dos modelos). O código 0 deixa a cor padrão do jogo. O terreno perto
 * usa a cor exata; o terreno distante (shader) recebe o código por vértice e usa `PALETTE_GLSL`.
 */
export const GROUND = {
  none: 0,
  grass: 1,
  sand: 2,
  village: 3,
  path: 4,
  rock: 5,
  grassDark: 6,
  // Ilha da Caveira
  wetSand: 7,
  swamp: 8,
  boneRock: 9,
  cliff: 10,
  jungle: 11,
  jungleDark: 12,
  // Ilha do Vulcão
  lava: 13,
  lavaCrust: 14,
  ash: 15,
  scoria: 16,
  moss: 17,
  // Ilha do Kraken
  goldSand: 18,
  goldSandDark: 19,
  cliffBrown: 20,
  pit: 21,
  // Posto da Marinha
  taupe: 22,
  taupeMoss: 23,
} as const;

export const GROUND_COLORS: Record<number, number> = {
  [GROUND.grass]: 0x56ad3d,
  [GROUND.grassDark]: 0x3a8a30,
  [GROUND.sand]: 0xf0e4c2,
  [GROUND.village]: 0xdcc48d,
  [GROUND.path]: 0x9b7b4c,
  [GROUND.rock]: 0x8f9088,
  [GROUND.wetSand]: 0xd8c597,
  [GROUND.swamp]: 0x4f5a34,
  [GROUND.boneRock]: 0x8a8574,
  [GROUND.cliff]: 0x7d7868,
  [GROUND.jungle]: 0x4d9a38,
  [GROUND.jungleDark]: 0x2a6a28,
  [GROUND.lava]: 0xff7a14,
  [GROUND.lavaCrust]: 0x8f1d12,
  [GROUND.ash]: 0x4b433f,
  [GROUND.scoria]: 0x5a4a40,
  [GROUND.moss]: 0x5b6a2e,
  [GROUND.goldSand]: 0xe2b867,
  [GROUND.goldSandDark]: 0xcf9f52,
  [GROUND.cliffBrown]: 0x8a5b38,
  [GROUND.pit]: 0x3a2a1c,
  [GROUND.taupe]: 0x9a8e7c,
  [GROUND.taupeMoss]: 0x6f9a3c,
};

const hexToVec3 = (hex: number) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/** Trecho GLSL: `groundColor(code, base)` devolve a cor do material ou `base` quando o código é 0. */
export const PALETTE_GLSL = `
vec3 groundColor(float code, vec3 base) {
  if (code < 0.5) return base;
  ${Object.entries(GROUND_COLORS)
    .map(([k, hex]) => `if (code < ${Number(k) + 0.5}) return ${hexToVec3(hex)};`)
    .join('\n  ')}
  return base;
}`;

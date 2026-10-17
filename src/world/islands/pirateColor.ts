import { hyp, mixHex, nz, ss, vnoise } from './islandMath';
import { trailDistance } from './pirateIsland';

/** Cores da Ilha Pirata (sRGB). Tudo é misturado por pesos suaves, sem cortes: cada vértice tem a sua cor. */
const K = {
  grassLight: 0x66b845,
  grassMid: 0x4aa03a,
  grassDark: 0x347f2c,
  grassDry: 0x9db453,
  dirt: 0xa68253,
  dirtDark: 0x86663d,
  dirtLight: 0xc2a06a,
  plaza: 0xd6bc86,
  sand: 0xf0e4c2,
  sandWet: 0xd8c596,
  sandDry: 0xe8d6a4,
  rock: 0x938e82,
  rockDark: 0x6f6a60,
  rockWarm: 0xa49880,
  moss: 0x66903a,
};

/** Até onde vai a areia da praia (mais larga na praia leste). */
const sandLine = (x: number, z: number) => 1 + 1.8 * ss(14, 30, x) * ss(-16, -6, z);

/**
 * Cor do chão da Ilha Pirata no ponto local (x, z) de altura `h` e inclinação `slope` (|gradiente|), como 0xRRGGBB, (o fundo
 * do mar vira areia úmida). Grama em manchas largas, areia úmida junto d'água, faixa de capim seco
 * entre a praia e a mata, praça e trilhas de terra batida com borda irregular, rocha nas encostas com musgo no alto.
 */
export function pirateColor(x: number, z: number, h: number, slope: number): number {
  // Fundo raso: areia úmida que escurece com a profundidade (nunca corta a cor da ilha de um triângulo para outro)
  if (h < -0.45) return mixHex(K.sandWet, 0xc4c0a2, ss(-0.45, -3.5, h));
  const n1 = vnoise(x * 0.11 + 4.2, z * 0.11 - 7.7);
  const n2 = vnoise(x * 0.42 - 1.3, z * 0.42 + 5.9);
  const n3 = vnoise(x * 1.6 + 9.1, z * 1.6 - 3.3);
  // Grama: três tons em manchas largas e uma pitada de claro nas encostas ao sol
  let c = mixHex(K.grassDark, K.grassMid, ss(0.2, 0.55, n1));
  c = mixHex(c, K.grassLight, ss(0.5, 0.85, n1 * 0.6 + n2 * 0.5) * 0.85);
  c = mixHex(c, K.grassDry, ss(4, 13, h + n2 * 2) * 0.28 + ss(0.55, 0.9, n3) * 0.12);
  // Faixa de capim seco entre a areia e a grama
  const sl = sandLine(x, z) + (n2 - 0.5) * 0.7;
  c = mixHex(c, K.grassDry, (1 - ss(sl + 0.2, sl + 2.0, h)) * 0.75);
  // Areia: seca no alto, úmida e escura junto d'água; some nas encostas íngremes
  const sandW = (1 - ss(sl - 0.15, sl + 0.55, h)) * (1 - ss(0.55, 1.0, slope));
  let sand = mixHex(K.sandDry, K.sand, ss(0.2, 0.9, n2 + 0.2));
  sand = mixHex(K.sandWet, sand, ss(-0.2, 0.55, h + (n3 - 0.5) * 0.25));
  c = mixHex(c, sand, sandW);
  // Praça da vila e trilhas: terra batida, com a borda desfiada pelo ruído e o miolo gasto
  const plazaW = 1 - ss(13.5, 17.2, hyp(x, z - 2) + (n1 - 0.5) * 3 + (n3 - 0.5) * 0.8);
  const pd = trailDistance(x, z) + (n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.35;
  const trailW = (1 - ss(0.95, 1.75, pd)) * ss(0.1, 0.45, h);
  const fringe = (1 - ss(1.5, 3.2, pd)) * 0.55 * ss(0.1, 0.45, h);
  c = mixHex(c, K.grassDry, fringe * (1 - sandW));
  let dirt = mixHex(K.dirt, K.dirtLight, ss(0.3, 0.8, n2));
  dirt = mixHex(dirt, K.dirtDark, (1 - ss(0, 0.9, pd)) * 0.5 * ss(0.35, 0.7, n3));
  c = mixHex(c, mixHex(K.plaza, dirt, 0.15 + 0.35 * (1 - plazaW)), Math.max(plazaW * (1 - sandW * 0.3), 0) * 0.92);
  c = mixHex(c, dirt, trailW * 0.95);
  // Rocha nas encostas: escurece nas fendas, quente nas faces ao sol, musgo onde a pedra é mais suave
  const rockW = ss(0.78, 1.25, slope + (n2 - 0.5) * 0.3) * ss(1.2, 3.4, h);
  let rock = mixHex(K.rock, K.rockWarm, ss(0.3, 0.75, n1));
  rock = mixHex(rock, K.rockDark, ss(0.55, 0.9, n3) * 0.7);
  rock = mixHex(rock, K.moss, (1 - ss(0.8, 1.4, slope)) * ss(0.4, 0.75, n2) * ss(2, 6, h) * 0.8);
  c = mixHex(c, rock, rockW * (1 - trailW));
  // Granulado fino de cada face
  return mixHex(c, (n3 > 0.5 ? 0xffffff : 0x000000), Math.abs(n3 - 0.5) * 0.07 + nz(x * 3.1, z * 2.7) * 0.004);
}

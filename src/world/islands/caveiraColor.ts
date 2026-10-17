import { hyp, mixHex, ss, vnoise } from './islandMath';
import { caveiraTrailDistance, LAKE, SKULL } from './caveiraIsland';

/** Cores da Ilha da Caveira (sRGB). */
const K = {
  jungle: 0x4d9a38,
  jungleDark: 0x2a6a28,
  jungleMoss: 0x3f8a3a,
  fern: 0x6ab04a,
  swamp: 0x4f5a34,
  swampDark: 0x3a4526,
  mud: 0x5d5a3a,
  sand: 0xf0e4c2,
  sandDry: 0xe8d6a4,
  sandWet: 0xd8c597,
  dirt: 0x9b7b4c,
  dirtDark: 0x7f6238,
  dirtLight: 0xb89868,
  bone: 0x9a9582,
  boneLight: 0xb5b09c,
  cliff: 0x857f6e,
  cliffDark: 0x625d50,
  moss: 0x5b7a34,
};

/**
 * Cor contínua do chão da Caveira no ponto local (x, z): selva em manchas, pântano que escurece junto ao lago, areia seca
 * e úmida, terra batida nas trilhas (borda irregular), pedra clara de osso em volta da caveira e paredões de rocha nas
 * colinas com musgo. Tudo por pesos suaves, sem cortes.
 */
export function caveiraColor(x: number, z: number, h: number, slope: number): number {
  if (h < -0.45) return mixHex(K.sandWet, 0xc4c0a2, ss(-0.45, -3.5, h));
  const n1 = vnoise(x * 0.12 + 1.7, z * 0.12 - 5.3);
  const n2 = vnoise(x * 0.45 - 6.1, z * 0.45 + 2.2);
  const n3 = vnoise(x * 1.7 + 3.3, z * 1.7 - 8.4);
  // Selva: escura e clara em manchas largas, samambaia nas clareiras
  let c = mixHex(K.jungleDark, K.jungle, ss(0.2, 0.6, n1));
  c = mixHex(c, K.jungleMoss, ss(0.45, 0.8, n2) * 0.5);
  c = mixHex(c, K.fern, ss(0.7, 0.95, n1 * 0.5 + n3 * 0.6) * 0.45);
  // Pântano em volta do lago: lama escura que clareia para a selva
  const dl = hyp(x - LAKE.x, z - LAKE.z) + (n2 - 0.5) * 2.4;
  const swampW = 1 - ss(LAKE.r - 1, LAKE.r + 4.5, dl);
  c = mixHex(c, mixHex(K.swamp, K.swampDark, ss(0.35, 0.8, n3)), swampW * 0.95);
  c = mixHex(c, K.mud, swampW * ss(0.5, 0.9, n2) * 0.35);
  // Areia: seca no alto da praia, úmida junto d'água, desfiada pelo ruído
  const sl = 1.7 + (n2 - 0.5) * 0.7;
  const sandW = (1 - ss(sl - 0.2, sl + 0.5, h)) * (1 - ss(0.55, 1.0, slope)) * (1 - swampW * 0.8);
  let sand = mixHex(K.sandDry, K.sand, ss(0.2, 0.9, n2 + 0.2));
  sand = mixHex(K.sandWet, sand, ss(-0.2, 0.7, h + (n3 - 0.5) * 0.3));
  c = mixHex(c, sand, sandW);
  // Rocha clara de osso em volta da caveira (some com a distância e nas bordas do platô)
  const ds = hyp(x - SKULL.x, z - SKULL.z) + (n1 - 0.5) * 3;
  const boneW = (1 - ss(10, 17, ds)) * ss(3.2, 4.2, h);
  c = mixHex(c, mixHex(K.bone, K.boneLight, ss(0.3, 0.8, n2)), boneW * 0.9);
  // Paredões das colinas: pedra escura em fendas, musgo nas saliências
  const rockW = ss(0.75, 1.25, slope + (n2 - 0.5) * 0.3) * ss(2.5, 4.5, h) * (1 - boneW);
  let rock = mixHex(K.cliff, K.cliffDark, ss(0.5, 0.9, n3) * 0.7);
  rock = mixHex(rock, K.moss, (1 - ss(0.8, 1.4, slope)) * ss(0.4, 0.75, n2) * ss(3, 7, h) * 0.8);
  c = mixHex(c, rock, rockW);
  // Trilhas de terra batida com a borda desfiada e o miolo gasto
  const pd = caveiraTrailDistance(x, z) + (n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.35;
  const trailW = (1 - ss(0.95, 1.75, pd)) * ss(0.4, 0.9, h);
  let dirt = mixHex(K.dirt, K.dirtLight, ss(0.3, 0.8, n2));
  dirt = mixHex(dirt, K.dirtDark, (1 - ss(0, 0.9, pd)) * 0.5 * ss(0.35, 0.7, n3));
  c = mixHex(c, dirt, trailW * 0.95);
  return mixHex(c, n3 > 0.5 ? 0xffffff : 0x000000, Math.abs(n3 - 0.5) * 0.07);
}

export const TP = {
  warpAmp: 15.0, warpFreq: 0.004,
  shelfSlope: 0.15, shelfRange: 9.0,
  seaSlope: 0.35, seaRange: 10.0,
  detailStart: 3.0, detailFull: 16.0,
  lagoonFreq: 0.01,
  detailFreq: 0.03, detailAmp: 35.0,
  pitFreq: 0.05, pitDepth: 12.0,
  // Arquipélago: no máximo uma ilha por célula de grade, com centro afastado das bordas.
  // Com o centro em [jitter, 1 - jitter] da célula, duas ilhas vizinhas ficam a pelo menos
  // (1 - 2 * jitter) * islandCell uma da outra; raio máximo x distorção da costa deixa canais.
  islandCell: 800.0, islandJitter: 0.32,
  // Aglomerados: a chance de haver ilha na célula varia suavemente (grupos de ilhas e mar vazio)
  clusterScale: 0.35, clusterGain: 2.6, clusterBias: -0.55, chanceMax: 1.0,
  islandRadiusMin: 55.0, islandRadiusMax: 175.0, islandAspectMin: 0.35,
  islandPeakMin: 12.0, islandPeakMax: 42.0,
  // Ilhotas satélites (por ilha principal): distância em raios da principal, raio e pico
  isletCount: 3, isletDistMin: 1.5, isletDistMax: 2.1,
  isletRadiusMin: 20.0, isletRadiusMax: 48.0, isletPeakMin: 8.0, isletPeakMax: 16.0,
  coastFreq: 0.015, coastWobble: 0.6,
  // Mar: profundidade máxima e quão rápido o fundo desce a partir da praia
  seaDepth: 24.0, seaGradient: 25.0,
  openSea: -10.0
};

import { TERRAIN_SAMPLE_GLSL } from './terrainSample';

/**
 * Shader Chunk: Costa e Águas Rasas (Shoreline & Shallows)
 * Amostra o heightmap do terreno para produzir cor turquesa de águas rasas e espuma de arrebentação na praia.
 */
export const SHORELINE_GLSL = /* glsl */ `
${TERRAIN_SAMPLE_GLSL}

/**
 * Calcula a profundidade da coluna d'água no ponto (nível da água do mar menos cota do relevo).
 */
float computeWaterDepth(vec3 worldPos) {
  float terrainH = sampleTerrainHeight(worldPos.xz);
  return max(worldPos.y - terrainH, 0.0);
}

/**
 * Modula a cor da água com tonalidades tropicais turquesa/esmeralda em regiões costeiras rasas.
 */
vec3 applyShallowWaterColor(vec3 baseColor, float waterDepth, float lit, float su) {
  // Transição de profundidade costeira (0m a 6.5m)
  float shallowFactor = 1.0 - smoothstep(0.1, 6.5, waterDepth);
  if (shallowFactor <= 0.001) {
    return baseColor;
  }

  // Tonalidades paradisíacas de recife/areia rasa: turquesa vibrante e esmeralda translúcida
  vec3 reefTurquoise = vec3(0.08, 0.72, 0.65) * (0.65 + 0.45 * lit * su);
  vec3 shallowsEmerald = vec3(0.12, 0.60, 0.55) * (0.60 + 0.40 * lit);

  vec3 shallowTint = mix(shallowsEmerald, reefTurquoise, shallowFactor * 0.85);

  // Mistura suave conforme a proximidade com o fundo do mar
  return mix(baseColor, shallowTint, shallowFactor * 0.78);
}

/**
 * Gera a máscara de espuma de praia e arrebentação costeira.
 */
float computeShorelineFoam(vec3 worldPos, float t) {
  float terrainH = sampleTerrainHeight(worldPos.xz);
  float rawDepth = worldPos.y - terrainH;

  // Zona ativa de arrebentação na praia: entre a areia molhada e 1.6m de profundidade
  if (rawDepth < -0.45 || rawDepth > 2.2) {
    return 0.0;
  }

  // 1. Linha de orla de contato com a areia (beach wash)
  float washLine = smoothstep(1.3, 0.02, max(0.0, rawDepth));

  // 2. Ondulação rítmica e vaivém das marés na praia (pulsação natural)
  float shoreWave = sin(t * 2.4 - rawDepth * 4.5 + sin(worldPos.x * 0.35 + worldPos.z * 0.35) * 1.8) * 0.5 + 0.5;
  shoreWave = pow(shoreWave, 2.0);

  // 3. Ruído de microbolhas e textura de arrebentação
  float shoreNoise = sin(worldPos.x * 1.8 + worldPos.z * 1.2 + t * 0.8) * 0.2
                   + cos(worldPos.x * 0.9 - worldPos.z * 1.7 - t * 0.6) * 0.2 + 0.6;

  // 4. Espuma estática na beira imediata da praia (borda d'água onde a areia encontra o mar)
  float sandRim = smoothstep(0.35, 0.0, abs(rawDepth - 0.05)) * 0.85;

  // Combinação dos componentes de arrebentação costeira
  float breakingSurf = washLine * shoreWave * shoreNoise * 0.88;

  return clamp(breakingSurf + sandRim, 0.0, 1.0);
}
`;

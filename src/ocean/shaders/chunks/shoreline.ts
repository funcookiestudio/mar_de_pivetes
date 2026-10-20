import { TERRAIN_SAMPLE_GLSL } from './terrainSample';
import { snapGlsl as K } from './lattice';

/**
 * Shader Chunk: Costa e Águas Rasas (Shoreline & Shallows)
 * Amostra o heightmap do terreno para produzir cor turquesa de águas rasas e espuma de arrebentação na praia.
 */
export const SHORELINE_GLSL = /* glsl */ `
${TERRAIN_SAMPLE_GLSL}

/**
 * Modula a cor da água com tonalidades tropicais turquesa/esmeralda em regiões costeiras rasas.
 */
vec3 applyShallowWaterColor(vec3 baseColor, float waterDepth, float lit, float su) {
  // Três camadas suaves por profundidade, sem degrau até o mar aberto (baseColor, ~24 m = fim do mapa de altura):
  // 1. clara: cristalina na beira e turquesa viva até ~3 m
  // 2. média: azul-celeste de ~3 a ~6 m, escurecendo aos poucos
  // 3. escura: de ~10 a ~24 m a cor vai se fundindo ao azul do mar aberto
  float w = 1.0 - smoothstep(10.0, 24.0, waterDepth);
  if (w <= 0.001) {
    return baseColor;
  }
  vec3 clearAqua = vec3(0.62, 0.97, 0.92);
  vec3 turquoise = vec3(0.10, 0.84, 0.82);
  vec3 azure = vec3(0.07, 0.58, 0.86);
  vec3 tint = mix(clearAqua, turquoise, smoothstep(0.3, 2.5, waterDepth));
  tint = mix(tint, azure, smoothstep(3.0, 6.0, waterDepth));
  tint *= mix(1.0, 0.6, smoothstep(5.0, 14.0, waterDepth));
  tint *= 0.55 + 0.5 * lit * su;
  return mix(baseColor, tint, w * 0.9);
}

/**
 * Gera a máscara de espuma de praia e arrebentação costeira. terrainH é a cota do relevo em worldPos (amostrada uma só vez por fragmento).
 */
float computeShorelineFoam(vec3 worldPos, float t, float terrainH) {
  float rawDepth = worldPos.y - terrainH;

  // Zona ativa de arrebentação na praia: entre a areia molhada e 1.6m de profundidade
  if (rawDepth < -0.45 || rawDepth > 2.2) {
    return 0.0;
  }

  // 1. Linha de orla de contato com a areia (beach wash)
  float washLine = smoothstep(1.3, 0.02, max(0.0, rawDepth));

  // 2. Ondulação rítmica e vaivém das marés na praia (pulsação natural)
  float shoreWave = sin(t * 2.4 - rawDepth * 4.5 + sin(worldPos.x * ${K(0.35)} + worldPos.z * ${K(0.35)}) * 1.8) * 0.5 + 0.5;
  shoreWave = pow(shoreWave, 2.0);

  // 3. Ruído de microbolhas e textura de arrebentação
  float shoreNoise = sin(worldPos.x * ${K(1.8)} + worldPos.z * ${K(1.2)} + t * 0.8) * 0.2
                   + cos(worldPos.x * ${K(0.9)} - worldPos.z * ${K(1.7)} - t * 0.6) * 0.2 + 0.6;

  // 4. Espuma estática na beira imediata da praia (borda d'água onde a areia encontra o mar)
  float sandRim = smoothstep(0.35, 0.0, abs(rawDepth - 0.05)) * 0.85;

  // Combinação dos componentes de arrebentação costeira
  float breakingSurf = washLine * shoreWave * shoreNoise * 0.88;

  return clamp(breakingSurf + sandRim, 0.0, 1.0);
}
`;

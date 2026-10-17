export const TERRAIN_SAMPLE_GLSL = /* glsl */ `
uniform sampler2D uTerrainHeightmap;
uniform vec4 uTerrainBounds;      // xy = centroXZ do mapa, z = dimensão do mapa no mundo, w = 1.0 / dimensão
uniform vec2 uTerrainHeightRange; // x = MIN_HEIGHT (-24.0), y = MAX_HEIGHT (60.0)
uniform int uTerrainHeightmapReady;

/**
 * Amostra a altitude do terreno a partir da textura de heightmap dinâmica.
 */
float sampleTerrainHeight(vec2 worldXZ) {
  if (uTerrainHeightmapReady == 0) {
    return -24.0;
  }
  vec2 uv = (worldXZ - uTerrainBounds.xy) * uTerrainBounds.w + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return -24.0; // Alto mar além da cobertura do heightmap
  }
  // Funde com o mar aberto nos últimos 4% da borda: sem um quadrado de cor da água que anda com o jogador
  float edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
  return mix(texture2D(uTerrainHeightmap, uv).r, -24.0, smoothstep(0.46, 0.5, edge));
}
`;

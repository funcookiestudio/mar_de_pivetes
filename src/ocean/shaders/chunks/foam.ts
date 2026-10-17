/**
 * Shader Chunk: Espuma Unificada (Unified Foam)
 * Compartilhada por cristas de ondas, arrebentação de praia/costa e esteira de navios/nadadores.
 */
export const FOAM_GLSL = /* glsl */ `
uniform float uF;

/**
 * Aplica a coloração e iluminação unificada da espuma sobre a cor da água.
 * Produz a estética low-poly com degraus facetados e iluminação reativa ao Sol e Lua.
 */
vec3 applyUnifiedFoam(
  vec3 baseColor,
  float totalFoam,
  vec3 N,
  vec3 L,
  vec3 Lm,
  vec3 sunC,
  vec3 moonC,
  float lit,
  float su,
  float mu,
  float ndl,
  float ndm
) {
  float foamClamped = clamp(totalFoam * uF, 0.0, 1.0);
  if (foamClamped < 0.01) {
    return baseColor;
  }

  // Low poly: espuma em 3 degraus; liso: contínua (os degraus piscavam nas bordas com a água lisa)
  float fo = uFlat > 0.5 ? floor(foamClamped * 3.0 + 0.5) / 3.0 : smoothstep(0.04, 0.9, foamClamped);

  // Iluminação da espuma: resposta difusa da crista branca iluminada pelo ambiente e fontes celestes
  float lf = 0.08 + 0.62 * lit * ndl + 0.35 * lit + 1.2 * dot(moonC, vec3(0.33)) * ndm;
  vec3 foamColor = vec3(0.93, 0.97, 0.99) * lf + sunC * su * 0.06;

  // Mistura preservando o contraste e o reflexo especular
  return mix(baseColor, foamColor, fo * 0.96);
}
`;

export const FOAM_MASK_GLSL = /* glsl */ `
float foamFromMask(float mask, float r) { return smoothstep(0.30, 0.72, mask + (r - 0.5) * 0.35); }
`;

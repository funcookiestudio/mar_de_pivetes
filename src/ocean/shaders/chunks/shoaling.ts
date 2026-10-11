export const SHOALING_GLSL = /* glsl */ `
float shoalAt(vec2 p) {
  if (uTerrainHeightmapReady == 0) return 1.0;
  vec2 q = abs(p - uTerrainBounds.xy);
  float edgeD = max(q.x, q.y);
  float hSize = uTerrainBounds.z * 0.5;
  float inside = 1.0 - smoothstep(hSize - 40.0, hSize - 8.0, edgeD);
  float depth = -sampleTerrainHeight(p);
  float s = 0.10 + 0.90 * smoothstep(0.0, 7.0, depth);
  return mix(1.0, s, inside);
}
`;

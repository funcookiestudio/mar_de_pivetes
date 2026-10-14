import { TP } from './terrainParams';

const g = (n: number) => n.toFixed(5);

export const TERRAIN_GLSL = /* glsl */ `
float tHash(int x, int y) {
  uint h = uint(x) * 374761393u + uint(y) * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h ^ (h >> 16u)) / 4294967296.0;
}
float tNoise(float x, float y) {
  int xi = int(floor(x)); int yi = int(floor(y));
  float xf = x - floor(x); float yf = y - floor(y);
  float u = xf * xf * (3.0 - 2.0 * xf);
  float v = yf * yf * (3.0 - 2.0 * yf);
  float a = tHash(xi, yi); float b = tHash(xi + 1, yi);
  float c = tHash(xi, yi + 1); float d = tHash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
float tFbm(float x, float z, int oct) {
  float a = 1.0, f = 1.0, s = 0.0, n = 0.0;
  for (int k = 0; k < 5; k++) {
    if (k >= oct) break;
    s += tNoise(x * f + float(k) * 17.3, z * f - float(k) * 9.1) * a;
    n += a; a *= 0.5; f *= 2.03;
  }
  return s / n;
}
float terrainBaseH(vec2 p, vec2 seed) {
  float wx = p.x + seed.x; float wz = p.y + seed.y;
  float qx = tNoise(wx * ${g(TP.warpFreq)} + 11.7, wz * ${g(TP.warpFreq)} - 5.3) - 0.5;
  float qz = tNoise(wx * ${g(TP.warpFreq)} - 31.1, wz * ${g(TP.warpFreq)} + 17.9) - 0.5;
  wx += qx * 2.0 * ${g(TP.warpAmp)}; wz += qz * 2.0 * ${g(TP.warpAmp)};
  float dist = length(vec2(wx, wz));
  float farFactor = smoothstep(${g(TP.farStart)}, ${g(TP.farEnd)}, dist);
  float freqMul = 1.0 - farFactor * ${g(TP.farFreqCut)};
  float h0 = (tFbm(wx * ${g(TP.baseFreq)} * freqMul, wz * ${g(TP.baseFreq)} * freqMul, ${TP.baseOctaves}) - 0.5) * ${g(TP.baseAmp)};
  float h;
  if (h0 >= 0.0) {
    h = h0 * (${g(TP.shelfSlope)} + (1.0 - ${g(TP.shelfSlope)}) * smoothstep(${g(TP.shelfRange)}, ${g(3 * TP.shelfRange)}, h0));
    float lagoonNoise = tFbm(wx * ${g(TP.lagoonFreq)}, wz * ${g(TP.lagoonFreq)}, 2);
    if (h0 > 5.0 && h0 < 20.0 && lagoonNoise < 0.4) {
      h -= (0.4 - lagoonNoise) * 15.0;
    }
  } else {
    float m = -h0;
    float m2 = m * (${g(TP.seaSlope)} + (1.0 - ${g(TP.seaSlope)}) * smoothstep(${g(TP.seaRange)}, ${g(3 * TP.seaRange)}, m));
    h = -16.0 * (1.0 - exp(-m2 / 9.0));
  }
  float w = smoothstep(${g(TP.detailStart)}, ${g(TP.detailFull)}, h);
  h += (tFbm(wx * ${g(TP.detailFreq)} + 300.0, wz * ${g(TP.detailFreq)} - 300.0, 4) - 0.5) * ${g(TP.detailAmp)} * w;
  h -= smoothstep(0.58, 0.7, tFbm(wx * ${g(TP.pitFreq)} - 77.0, wz * ${g(TP.pitFreq)} + 55.0, 3)) * w * ${g(TP.pitDepth)};
  return h;
}
`;

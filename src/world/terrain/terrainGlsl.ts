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
float blobT(float dx, float dz, float radius, float ang, float aspect, float wobble) {
  float c = cos(ang);
  float s = sin(ang);
  float u = dx * c + dz * s;
  float v = (-dx * s + dz * c) / aspect;
  return 1.0 - (sqrt(u * u + v * v) / radius) * wobble;
}
// Campo de ilhas: espelha islandField de heightField.ts (mesmos hashes e parâmetros)
float islandT(float wx, float wz, out float bestPeak) {
  int cx = int(floor(wx / ${g(TP.islandCell)}));
  int cz = int(floor(wz / ${g(TP.islandCell)}));
  float wobble = 1.0 + (tFbm(wx * ${g(TP.coastFreq)} + 91.7, wz * ${g(TP.coastFreq)} - 47.3, 3) - 0.5) * ${g(TP.coastWobble)};
  float bestT = ${g(TP.openSea)};
  bestPeak = 0.0;
  float span = ${g(1 - 2 * TP.islandJitter)};
  for (int dz = -1; dz <= 1; dz++) {
    for (int dx = -1; dx <= 1; dx++) {
      int ix = cx + dx;
      int iz = cz + dz;
      float cluster = tNoise(float(ix) * ${g(TP.clusterScale)} + 3.1, float(iz) * ${g(TP.clusterScale)} - 8.7);
      float chance = min(${g(TP.chanceMax)}, max(0.0, cluster * ${g(TP.clusterGain)} + ${g(TP.clusterBias)}));
      if (tHash(ix * 3 + 1, iz * 7 + 2) >= chance) continue;
      float px = (float(ix) + ${g(TP.islandJitter)} + span * tHash(ix * 5 + 3, iz * 11 + 4)) * ${g(TP.islandCell)};
      float pz = (float(iz) + ${g(TP.islandJitter)} + span * tHash(ix * 13 + 5, iz * 17 + 6)) * ${g(TP.islandCell)};
      float radius = ${g(TP.islandRadiusMin)} + ${g(TP.islandRadiusMax - TP.islandRadiusMin)} * sqrt(tHash(ix * 19 + 7, iz * 23 + 8));
      float ang = 6.2831853 * tHash(ix * 29 + 9, iz * 31 + 10);
      float aspect = ${g(TP.islandAspectMin)} + ${g(1 - TP.islandAspectMin)} * tHash(ix * 37 + 11, iz * 41 + 12);
      float t = blobT(wx - px, wz - pz, radius, ang, aspect, wobble);
      if (t > bestT) {
        bestT = t;
        bestPeak = ${g(TP.islandPeakMin)} + ${g(TP.islandPeakMax - TP.islandPeakMin)} * tHash(ix * 43 + 13, iz * 47 + 14);
      }
      for (int k = 0; k < ${TP.isletCount}; k++) {
        int hk = ix * 53 + k * 101 + 15;
        float ia = 6.2831853 * tHash(hk, iz * 59 + 16);
        float ir = ${g(TP.isletRadiusMin)} + ${g(TP.isletRadiusMax - TP.isletRadiusMin)} * tHash(hk + 1, iz * 61 + 17);
        float dist = radius * (${g(TP.isletDistMin)} + ${g(TP.isletDistMax - TP.isletDistMin)} * tHash(hk + 2, iz * 67 + 18)) + ir;
        float it = blobT(wx - px - cos(ia) * dist, wz - pz - sin(ia) * dist, ir, ia, 0.6, wobble);
        if (it > bestT) {
          bestT = it;
          bestPeak = ${g(TP.isletPeakMin)} + ${g(TP.isletPeakMax - TP.isletPeakMin)} * tHash(hk + 3, iz * 71 + 19);
        }
      }
    }
  }
  return bestT;
}
float terrainBaseH(vec2 p, vec2 seed) {
  float wx = p.x + seed.x; float wz = p.y + seed.y;
  float qx = tNoise(wx * ${g(TP.warpFreq)} + 11.7, wz * ${g(TP.warpFreq)} - 5.3) - 0.5;
  float qz = tNoise(wx * ${g(TP.warpFreq)} - 31.1, wz * ${g(TP.warpFreq)} + 17.9) - 0.5;
  wx += qx * 2.0 * ${g(TP.warpAmp)}; wz += qz * 2.0 * ${g(TP.warpAmp)};
  float peak;
  float it = islandT(wx, wz, peak);
  float h0 = it >= 0.0 ? peak * it : it * ${g(TP.seaGradient)};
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
    h = -${g(TP.seaDepth)} * (1.0 - exp(-m2 / 9.0));
  }
  float w = smoothstep(${g(TP.detailStart)}, ${g(TP.detailFull)}, h);
  h += (tFbm(wx * ${g(TP.detailFreq)} + 300.0, wz * ${g(TP.detailFreq)} - 300.0, 4) - 0.5) * ${g(TP.detailAmp)} * w;
  h -= smoothstep(0.58, 0.7, tFbm(wx * ${g(TP.pitFreq)} - 77.0, wz * ${g(TP.pitFreq)} + 55.0, 3)) * w * ${g(TP.pitDepth)};
  return h;
}
`;

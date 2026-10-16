/**
 * Shader Chunk: Casco e Esteira do Navio / Nadador (Ship Wake & Contact Foam Mask)
 * Modela a geometria do casco e produz máscaras escalares de espuma para o chunk unificado de espuma.
 */
import { HULL_B, HULL_S, HULL_W } from '../../../ship/build/hull';

const glslArray = (a: number[]) => `float[${a.length}](${a.map((v) => v.toFixed(4)).join(', ')})`;

export const SHIP_WAKE_GLSL = /* glsl */ `
uniform vec3 uShipPos;
uniform float uShipHeading;
uniform float uShipPitch;
uniform float uShipRoll;
uniform float uShipSpeed;

uniform vec3 uPlayerPos;
uniform float uPlayerSpeed;
uniform float uPlayerYaw;
uniform float uPlayerInWater;

void getHullProfile(float z, out float keelB, out float sheerS, out float maxW) {
  float f = clamp((z + 6.0) / 1.2, 0.0, 10.0);
  int i = int(f);
  if (i > 9) i = 9;
  float t = f - float(i);

  float b0, b1, s0, s1, w0, w1;
  if (i == 0) { b0 = -0.8; b1 = -1.1; s0 = 2.5; s1 = 2.2; w0 = 1.5; w1 = 1.9; }
  else if (i == 1) { b0 = -1.1; b1 = -1.3; s0 = 2.2; s1 = 1.9; w0 = 1.9; w1 = 2.1; }
  else if (i == 2) { b0 = -1.3; b1 = -1.35; s0 = 1.9; s1 = 1.6; w0 = 2.1; w1 = 2.2; }
  else if (i == 3) { b0 = -1.35; b1 = -1.35; s0 = 1.6; s1 = 1.1; w0 = 2.2; w1 = 2.2; }
  else if (i == 4) { b0 = -1.35; b1 = -1.3; s0 = 1.1; s1 = 0.95; w0 = 2.2; w1 = 2.1; }
  else if (i == 5) { b0 = -1.3; b1 = -1.2; s0 = 0.95; s1 = 0.95; w0 = 2.1; w1 = 1.85; }
  else if (i == 6) { b0 = -1.2; b1 = -1.0; s0 = 0.95; s1 = 1.2; w0 = 1.85; w1 = 1.4; }
  else if (i == 7) { b0 = -1.0; b1 = -0.7; s0 = 1.2; s1 = 1.5; w0 = 1.4; w1 = 0.9; }
  else if (i == 8) { b0 = -0.7; b1 = -0.3; s0 = 1.5; s1 = 1.8; w0 = 0.9; w1 = 0.4; }
  else { b0 = -0.3; b1 = 0.1; s0 = 1.8; s1 = 2.1; w0 = 0.4; w1 = 0.0; }

  keelB = mix(b0, b1, t);
  sheerS = mix(s0, s1, t);
  maxW = mix(w0, w1, t);
}

float getHullHalfWidthAt(float z, float y, out float keelB, out float sheerS) {
  if (z < -6.0 || z > 6.0) {
    keelB = 0.0;
    sheerS = 0.0;
    return 0.0;
  }
  float maxW;
  getHullProfile(z, keelB, sheerS, maxW);
  float u = clamp((y - keelB) / (sheerS - keelB + 0.001), 0.0, 1.0);
  return maxW * (0.2 + 0.8 * pow(u, 0.6));
}

vec3 toShipLocal(vec3 p) {
  vec3 rel = p - uShipPos;

  // 1. Inverso da rotação Y (Heading)
  float ch = cos(uShipHeading), sh = sin(uShipHeading);
  vec3 rY = vec3(rel.x * ch - rel.z * sh, rel.y, rel.x * sh + rel.z * ch);

  // 2. Inverso da rotação X (Pitch)
  float cp = cos(uShipPitch), sp = sin(uShipPitch);
  vec3 rX = vec3(rY.x, rY.y * cp + rY.z * sp, -rY.y * sp + rY.z * cp);

  // 3. Inverso da rotação Z (Roll)
  float cr = cos(uShipRoll), sr = sin(uShipRoll);
  return vec3(rX.x * cr + rX.y * sr, -rX.x * sr + rX.y * cr, rX.z);
}

// Medidas reais do casco (as mesmas de ship/build/hull.ts), para descartar a água em todo o volume interno: o perfil
// acima é mais estreito (serve à espuma e à esteira) e deixava um filete de mar visível rente às paredes do porão.
const float HULL_W[11] = ${glslArray(HULL_W)};
const float HULL_B[11] = ${glslArray(HULL_B)};
const float HULL_S[11] = ${glslArray(HULL_S)};

float realHullHalfWidth(float z, float y, out float keelB, out float sheerS) {
  float f = clamp((z + 6.0) / 1.2, 0.0, 10.0);
  int i = min(int(f), 9);
  float t = f - float(i);
  keelB = mix(HULL_B[i], HULL_B[i + 1], t);
  sheerS = mix(HULL_S[i], HULL_S[i + 1], t);
  float u = clamp((y - keelB) / (sheerS - keelB + 0.001), 0.0, 1.0);
  return mix(HULL_W[i], HULL_W[i + 1], t) * (0.2 + 0.8 * pow(u, 0.6));
}

/**
 * Retorna true se o fragmento estiver contido no volume interno estanque do casco do navio.
 */
bool shouldDiscardInsideHull(vec3 loc, float hw, float keelB, float sheerS) {
  if (loc.z < -6.0 || loc.z > 6.0) return false;
  float kb, ss;
  float rw = realHullHalfWidth(loc.z, loc.y, kb, ss);
  return loc.y >= kb && loc.y <= ss + 0.2 && abs(loc.x) < rw - 0.02;
}

/**
 * Calcula a intensidade da máscara de espuma de contato com o costado do navio.
 */
float computeHullContactFoam(vec3 loc, float hw, float keelB, float sheerS, float t) {
  if (loc.z >= -6.0 && loc.z <= 6.0 && loc.y >= keelB && loc.y <= sheerS + 0.2) {
    float distToHull = abs(loc.x) - hw;
    if (distToHull >= -0.06 && distToHull < 0.50) {
      float waveLap = sin(t * 3.2 + loc.z * 1.8 + loc.x * 2.5) * 0.25 + 0.75;
      float edgeFade = smoothstep(0.50, 0.0, max(0.0, distToHull));
      return edgeFade * waveLap * 0.70;
    }
  }
  return 0.0;
}

/**
 * Calcula a intensidade da máscara do rastro de esteira hidrodinâmica (V de Kelvin e turbulência).
 */
float computeShipWakeFoam(vec3 loc, float hw, float speed, float t) {
  if (loc.z > 5.2 || loc.z < -70.0 || speed <= 0.15) {
    return 0.0;
  }

  float latDist = abs(loc.x);
  float speedNorm = clamp(speed / 6.0, 0.0, 1.0);

  // Envelope contínuo de abertura do funil de esteira
  float kb2, sh2;
  float sternHw = getHullHalfWidthAt(-6.0, loc.y, kb2, sh2);
  float wakeSpread;
  float distBehind = 0.0;
  if (loc.z >= -6.0) {
    wakeSpread = hw + (5.2 - loc.z) * 0.09;
  } else {
    distBehind = -6.0 - loc.z;
    wakeSpread = sternHw + 1.008 + distBehind * 0.35;
  }

  // Braços em V que nascem na proa e se abrem pela popa
  float vArmDist = abs(latDist - wakeSpread);
  float vArmFoam = smoothstep(0.85, 0.0, vArmDist) * 0.90;

  // Turbulência central interna (água branca agitada atrás do leme)
  float innerFoam = 0.0;
  if (loc.z < -6.0) {
    float centerRatio = latDist / max(wakeSpread, 0.01);
    innerFoam = smoothstep(0.70, 0.0, centerRatio) * smoothstep(52.0, 0.0, distBehind) * 0.65;
  } else {
    innerFoam = smoothstep(wakeSpread, hw, latDist) * 0.50;
  }

  float bowStart = smoothstep(5.4, 4.6, loc.z);
  float wakeFade = (loc.z < -6.0) ? smoothstep(65.0, 0.0, distBehind) : 1.0;

  // Micro-ondulação e ruído de água agitada
  float wakeNoise = sin(t * 6.0 + loc.z * 1.5 + loc.x * 2.2) * 0.25
                  + cos(t * 3.8 - loc.z * 2.0 + loc.x * 3.2) * 0.20 + 0.65;

  return (vArmFoam + innerFoam) * bowStart * wakeFade * wakeNoise * speedNorm;
}

/**
 * Calcula a intensidade da máscara de espuma sutil para jogador nadando.
 */
float computePlayerWaterFoam(vec3 worldPos, float t) {
  if (uPlayerInWater <= 0.5) {
    return 0.0;
  }

  vec2 dP = worldPos.xz - uPlayerPos.xz;
  float distToPlayer = length(dP);
  float foam = 0.0;

  // Auréola sutil de contato do corpo com a superfície da água
  if (distToPlayer < 0.65) {
    float playerLap = sin(t * 3.5 + dP.x * 5.0 + dP.y * 5.0) * 0.2 + 0.8;
    float bodyContact = smoothstep(0.62, 0.20, distToPlayer);
    foam += bodyContact * playerLap * 0.35;
  }

  // Esteira de nado proporcional à velocidade de natação
  if (uPlayerSpeed > 0.15) {
    float sn = sin(uPlayerYaw), cs = cos(uPlayerYaw);
    float longBehind = dP.x * sn + dP.y * cs;
    float latOff = abs(dP.x * cs - dP.y * sn);

    if (longBehind > 0.08 && longBehind < 2.8) {
      float swimWakeFade = smoothstep(2.8, 0.1, longBehind);
      float swimSpread = 0.18 + longBehind * 0.14;
      if (latOff < swimSpread) {
        float latRatio = latOff / swimSpread;
        float wakeCore = smoothstep(1.0, 0.0, latRatio);
        float speedNorm = clamp(uPlayerSpeed / 2.2, 0.0, 1.0);
        foam += wakeCore * swimWakeFade * speedNorm * 0.38;
      }
    }
  }

  return foam;
}
`;

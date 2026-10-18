/**
 * wetSandGlsl.ts — Funções GLSL para simulação de umidade na areia (maré/ondas).
 */
export const WET_SAND_GLSL = /* glsl */ `
varying vec3 vWetP;
uniform float uWetDry;
uniform float uWetEnabled;
uniform float uT;

float wetHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float wetNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x),
    mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

uniform float uCaustic;
// Soma dos rebases do quadro local: o ruído por posição continua o mesmo depois de um rebase
uniform vec2 uRebaseOff;
uniform float uLit;

/** Cáusticas: a luz do sol focada pelas ondas dançando no fundo raso (só mergulhando). */
float causticLight(vec3 P) {
  if (uCaustic < 0.01 || P.y > -0.2) return 0.0;
  vec2 q = (P.xz + uRebaseOff) * 0.45;
  float t = uT * 0.8;
  float a = sin(q.x * 1.7 + t + sin(q.y * 1.3 - t * 0.7) * 1.6);
  float b = sin(q.y * 1.9 - t * 0.9 + sin(q.x * 1.1 + t * 0.6) * 1.6);
  float c = pow(max(1.0 - abs(a + b) * 0.5, 0.0), 5.0);
  float fade = smoothstep(-0.2, -1.5, P.y) * (1.0 - smoothstep(8.0, 22.0, -P.y));
  return c * fade * 0.6 * uCaustic * uLit;
}

float sandWetness(vec3 P) {
  float y = P.y;
  if (uWetEnabled < 0.5 || y > 4.0 || y < -0.6) return 0.0;
  vec3 d; float J;
  float shoal = 0.10 + 0.90 * smoothstep(0.0, 7.0, -y);
  float dry = uWetDry * (0.7 + 0.6 * wetNoise((P.xz + uRebaseOff) * 0.35));
  float jit = wetHash((P.xz + uRebaseOff) * 3.1);
  float wet = 0.0;
  for (int k = 0; k < 12; k++) {
    float age = (float(k) + jit) * 1.2;
    if (age > dry) break;
    waves(P.xz, uT - age, d, J);
    float cover = smoothstep(-0.04, 0.10, d.y * shoal - y);
    wet = max(wet, cover * (1.0 - smoothstep(0.0, 1.0, age / dry)));
  }
  return wet;
}
`;

/**
 * Funções de onda de Gerstner e cálculo de Jacobiano para geração de espuma e relevo.
 */
export const WAVES_GLSL = /* glsl */ `
uniform vec4 uWa[6];
uniform vec2 uWb[6];
uniform float uH, uC;

void waves(vec2 p, float t, out vec3 d, out float J) {
  d = vec3(0.0);
  float jxx = 0.0, jzz = 0.0, jxz = 0.0;
  for (int i = 0; i < 6; i++) {
    vec2 D = uWa[i].xy;
    float k = uWa[i].z;
    float w = uWa[i].w;
    float A = uWb[i].x * uH;
    float s = uWb[i].y * uC * min(uH, 1.0);
    float ph = k * dot(D, p) - w * t;
    float sn = sin(ph);
    float cs = cos(ph);
    d.y += A * sn;
    d.xz += D * (s / k * cs);
    jxx -= s * D.x * D.x * sn;
    jzz -= s * D.y * D.y * sn;
    jxz -= s * D.x * D.y * sn;
  }
  J = (1.0 + jxx) * (1.0 + jzz) - jxz * jxz;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
`;

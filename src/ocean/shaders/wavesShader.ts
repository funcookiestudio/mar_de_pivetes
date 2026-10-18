/**
 * Funções de onda de Gerstner e cálculo de Jacobiano para geração de espuma e relevo.
 */
export const WAVES_GLSL = /* glsl */ `
// 12 vagas: as 6 principais e 6 de transição (só somadas enquanto o mar troca de direção: uWn = 12; em repouso uWn = 6).
// Todas na rede do toro (k·D = 2π(m,n)/W): o mar é periódico em W. Os mesmos valores alimentam a CPU (world/waveLattice.ts).
uniform vec4 uWa[12];
uniform vec2 uWb[12];
uniform float uWn;
uniform float uH, uC;

void waves(vec2 p, float t, out vec3 d, out float J) {
  d = vec3(0.0);
  float jxx = 0.0, jzz = 0.0, jxz = 0.0;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= uWn) break;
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

/**
 * Normal suave da superfície de Gerstner em p (a mesma soma de ondas de waves()): a inclinação de cada onda em x e z e a
 * compressão do chop em y. Dá a água lisa e contínua, sem facetas por triângulo. spacing é o espaçamento (m) da
 * malha ali: as ondas que a grade não consegue amostrar saem da normal.
 */
vec3 waveNormal(vec2 p, float t, float spacing) {
  float nx = 0.0, nz = 0.0, ny = 1.0;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= uWn) break;
    vec2 D = uWa[i].xy;
    float k = uWa[i].z;
    // Ondas curtas demais para a grade (comprimento < ~4 espaçamentos) sairiam sorteadas por vértice, e a malha
    // andando faria esse ruído cintilar: somem aos poucos com a distância
    float keep = smoothstep(2.0 * spacing, 6.0 * spacing, 6.2831853 / k);
    float A = uWb[i].x * uH * keep;
    float s = uWb[i].y * uC * min(uH, 1.0) * keep;
    float ph = k * dot(D, p) - uWa[i].w * t;
    float cs = cos(ph);
    nx -= D.x * k * A * cs;
    nz -= D.y * k * A * cs;
    ny -= s * sin(ph);
  }
  return vec3(nx, ny, nz);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
`;

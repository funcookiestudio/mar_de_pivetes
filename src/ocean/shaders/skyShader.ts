/**
 * Shader do céu procedimental low-poly com gradiente atmosférico,
 * Sol direcional, Lua facetada e estrelas cintilantes.
 */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uTop, uHor, uSunC, uSunD, uMoonD, uCamDir, uMoonDiskC;
uniform float uNight, uT, uMoonScale, uMoonPhase, uGreenFlash;

float h3(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

/**
 * detail 1 = céu completo (domo); 0 = versão para o reflexo na água: sem estrelas, disco do sol, raio verde nem disco
 * da lua. Esses detalhes duros, vistos por uma superfície ondulada, viram pontinhos que piscam; o brilho do sol e da lua
 * na água vem do especular, calculado à parte.
 */
vec3 skyCore(vec3 d, float detail) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHor, uTop, pow(h, 0.5));
  float s = max(dot(d, uSunD), 0.0);

  // Halo solar reativo ao olhar da câmera (intensifica quando o jogador olha para o sol)
  float sunLook = max(dot(uCamDir, uSunD), 0.0);
  float sunHaloBoost = 1.0 + pow(sunLook, 4.0) * 2.2;
  float sunDisc = smoothstep(0.9995, 0.9999, s) * 4.5 * smoothstep(-0.06, 0.03, d.y) * detail;
  c += uSunC * (pow(s, 6.0) * 0.28 * sunHaloBoost + pow(s, 42.0) * 0.45 * sunHaloBoost + sunDisc);

  // Fenômeno óptico náutico: Raio Verde (Green Flash) no último instante do pôr do sol sobre o mar
  if (detail > 0.5 && uGreenFlash > 0.0) {
    float flashArea = smoothstep(0.9992, 0.99995, s) * smoothstep(-0.012, 0.015, d.y) * smoothstep(0.04, 0.012, d.y);
    vec3 emeraldColor = vec3(0.08, 0.98, 0.42);
    c += emeraldColor * flashArea * uGreenFlash * 4.0;
  }

  float m = dot(d, uMoonD);

  // Estrelas cintilantes com atenuação de proximidade angular em torno da lua
  float r = h3(floor(d * 190.0));
  float moonProximity = max(m, 0.0);
  float starFade = (1.0 - smoothstep(0.82, 0.992, moonProximity) * 0.92);
  c += vec3(0.9, 0.95, 1.0) * step(0.9965, r) * (0.6 + 0.4 * sin(uT * 3.0 + r * 90.0)) * uNight * smoothstep(0.02, 0.25, d.y) * starFade * detail;

  // Lua com escala dinâmica no horizonte (ilusão de ótica da lua gigante) e cor aquecida no nascente
  vec3 t1 = normalize(cross(uMoonD, vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(uMoonD, t1);
  float moonRadius = 0.04 * max(1.0, uMoonScale);
  vec2 uv = vec2(dot(d, t1), dot(d, t2)) / moonRadius;
  float r2 = dot(uv, uv);

  if (detail > 0.5 && m > 0.0 && r2 < 1.0) {
    // Cálculo do terminador tridimensional da fase lunar (0.0=Nova, 0.25=Crescente, 0.5=Cheia, 0.75=Minguante)
    float phaseRad = uMoonPhase * 6.2831853;
    vec3 phaseLightDir = normalize(vec3(sin(phaseRad), 0.0, -cos(phaseRad)));
    vec3 normalMoon = vec3(uv, sqrt(max(0.0, 1.0 - r2)));
    float phaseDot = dot(normalMoon, phaseLightDir);
    float illuminated = smoothstep(-0.07, 0.07, phaseDot);

    // Earthshine sutil (brilho difuso da terra refletido no lado escuro da lua)
    float litFactor = mix(0.075, 1.0, illuminated);

    float tx = 0.78 + 0.22 * h3(vec3(floor(uv * 4.5 + 4.0), 1.0));
    vec3 diskTone = mix(uMoonDiskC, vec3(0.95, 0.97, 1.0), 0.42);
    c = mix(c, diskTone * tx * litFactor * (0.55 + 0.45 * uNight), smoothstep(1.0, 0.88, r2) * smoothstep(-0.02, 0.03, d.y));
  }

  // Halo lunar reativo à direção de visão da câmera e modulado pela fase da lua
  float moonLook = max(dot(uCamDir, uMoonD), 0.0);
  float moonHaloBoost = 1.0 + pow(moonLook, 4.0) * 1.6;
  float phaseFullness = 0.35 + 0.65 * (0.5 - 0.5 * cos(uMoonPhase * 6.2831853));
  c += uMoonDiskC * pow(max(m, 0.0), 50.0) * 0.35 * uNight * moonHaloBoost * phaseFullness * smoothstep(-0.1, 0.1, d.y);
  return c;
}

vec3 sky(vec3 d) { return skyCore(d, 1.0); }
vec3 skyRefl(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHor, uTop, pow(h, 0.5));
  float s = max(dot(d, uSunD), 0.0);
  float sunLook = max(dot(uCamDir, uSunD), 0.0);
  float sunHaloBoost = 1.0 + pow(sunLook, 4.0) * 2.2;
  c += uSunC * (pow(s, 6.0) * 0.28 * sunHaloBoost + pow(s, 42.0) * 0.45 * sunHaloBoost);
  float m = dot(d, uMoonD);
  float moonLook = max(dot(uCamDir, uMoonD), 0.0);
  float moonHaloBoost = 1.0 + pow(moonLook, 4.0) * 1.6;
  float phaseFullness = 0.35 + 0.65 * (0.5 - 0.5 * cos(uMoonPhase * 6.2831853));
  c += uMoonDiskC * pow(max(m, 0.0), 50.0) * 0.35 * uNight * moonHaloBoost * phaseFullness * smoothstep(-0.1, 0.1, d.y);
  return c;
}
`;


/**
 * Nuvens volumétricas procedurais (estilo cúmulos de Red Dead Redemption 2): ray march numa camada de nuvens
 * ancorada no mundo, ruído 3D em fbm (forma) + erosão de alta frequência (bordas), base chata e topo estufado.
 * Luz: Beer-Lambert + "powder" (miolo escuro, borda clara) + fase Henyey-Greenstein de dois lóbulos (borda prateada
 * contra o sol), cor do sol/crepúsculo e ambiente do céu. Só entra no domo do céu (o reflexo do mar não paga o custo).
 */
export const CLOUD_GLSL = /* glsl */ `
uniform float uClouds;
uniform vec3 uCamPos;

const float CLOUD_BASE = 1300.0;
const float CLOUD_TOP = 2500.0;
const float CLOUD_MAX_DIST = 26000.0;

float ch(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float cn(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(ch(i), ch(i + vec3(1, 0, 0)), f.x), mix(ch(i + vec3(0, 1, 0)), ch(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(ch(i + vec3(0, 0, 1)), ch(i + vec3(1, 0, 1)), f.x), mix(ch(i + vec3(0, 1, 1)), ch(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

float cloudCoverage(vec2 xz) {
  return cn(vec3(xz * 0.00028, 7.3)) * 0.65 + cn(vec3(xz * 0.0009, 3.1)) * 0.35;
}

// detail: 0 = só forma (barato, para a luz), 1 = com erosão das bordas
float cloudDensity(vec3 p, float detail) {
  float h = clamp((p.y - CLOUD_BASE) / (CLOUD_TOP - CLOUD_BASE), 0.0, 1.0);
  vec2 wind = vec2(5.0, 2.0) * uT;
  vec3 q = vec3(p.x + wind.x, p.y + uT * 0.6, p.z + wind.y);
  float cov = cloudCoverage(q.xz);
  float profile = smoothstep(0.0, 0.1, h) * smoothstep(1.0, 0.45, h);
  float shape = cn(q * 0.0011) * 0.55 + cn(q * 0.0023) * 0.30 + cn(q * 0.0049) * 0.15;
  float d = shape * profile - (0.86 - cov * 0.62);
  if (detail > 0.5 && d > -0.06) {
    float erosion = cn(q * 0.0105) * 0.65 + cn(q * 0.023) * 0.35;
    d -= (1.0 - erosion) * 0.2 * (1.0 - h * 0.35);
  }
  return clamp(d * 3.4, 0.0, 1.0);
}

float hg(float cosA, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (12.566371 * pow(1.0 + g2 - 2.0 * g * cosA, 1.5));
}

vec4 cloudLayer(vec3 d, vec3 baseSky) {
  if (uClouds < 0.5 || d.y < 0.012) return vec4(0.0, 0.0, 0.0, 1.0);

  float t0 = (CLOUD_BASE - uCamPos.y) / d.y;
  float t1 = min((CLOUD_TOP - uCamPos.y) / d.y, CLOUD_MAX_DIST);
  if (t0 >= t1) return vec4(0.0, 0.0, 0.0, 1.0);

  const int STEPS = 20;
  float dt = (t1 - t0) / float(STEPS);
  // ruído de intercalação: esconde as camadas do march sem custo extra
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + dt * jitter;

  float sunVis = smoothstep(-0.14, 0.1, uSunD.y);
  vec3 L = normalize(mix(uMoonD, uSunD, sunVis));
  vec3 lightCol = uSunC * 2.4 * sunVis + uMoonDiskC * 0.22 * uNight * (1.0 - sunVis);
  float cosA = dot(d, L);
  float phase = mix(hg(cosA, -0.25), hg(cosA, 0.62), 0.55) * 12.566371 * 0.42 + 0.35;

  vec3 ambTop = mix(uTop, vec3(0.82, 0.88, 1.0), 0.35) * (0.55 + 0.45 * (1.0 - uNight));
  vec3 ambBot = mix(uHor, uTop, 0.35) * 0.42;

  float trans = 1.0;
  vec3 col = vec3(0.0);

  for (int i = 0; i < STEPS; i++) {
    vec3 p = uCamPos + d * t;
    float dens = cloudDensity(p, 1.0);
    if (dens > 0.004) {
      // profundidade óptica rumo à luz (4 amostras)
      float tau = 0.0;
      for (int j = 1; j <= 4; j++) {
        tau += cloudDensity(p + L * (float(j) * float(j) * 38.0), 0.0);
      }
      float beer = exp(-tau * 1.15);
      float powder = 1.0 - exp(-dens * 4.5);
      float h = clamp((p.y - CLOUD_BASE) / (CLOUD_TOP - CLOUD_BASE), 0.0, 1.0);
      vec3 amb = mix(ambBot, ambTop, smoothstep(0.0, 0.85, h));
      vec3 lit = lightCol * (beer * (0.55 + 0.9 * powder) * phase) + amb * (0.55 + 0.45 * exp(-tau * 0.5));
      float a = 1.0 - exp(-dens * dt * 0.0042);
      col += trans * a * lit;
      trans *= 1.0 - a;
      if (trans < 0.03) { trans = 0.0; break; }
    }
    t += dt;
  }

  // perspectiva aérea: nuvens longe se dissolvem na cor do horizonte, e somem rente ao horizonte
  float far = 1.0 - exp(-t0 * 0.000055);
  vec3 haze = baseSky;
  col = mix(col, haze * (1.0 - trans), far * 0.85);
  float horizonFade = smoothstep(0.012, 0.12, d.y);
  return vec4(col * horizonFade, 1.0 - (1.0 - trans) * horizonFade);
}
`;

export const skyVertexShader = /* glsl */ `
varying vec3 vD;
void main() {
  vD = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFragmentShader = /* glsl */ `
varying vec3 vD;
uniform sampler2D uCloudTex;
uniform float uCloudLow;
uniform vec2 uCloudInvRes;
${SKY_GLSL}
${CLOUD_GLSL}
void main() {
  vec3 d = normalize(vD);
  vec3 c = sky(d);
  // Nuvens calculadas em resolução reduzida (CloudPass) e ampliadas aqui; sem ela, calculadas pixel a pixel
  vec4 cl = uCloudLow > 0.5 ? texture2D(uCloudTex, gl_FragCoord.xy * uCloudInvRes) : cloudLayer(d, c);
  gl_FragColor = vec4(c * cl.a + cl.rgb, 1.0);
}
`;

/**
 * Passe das nuvens em resolução reduzida: um quadro inteiro com a direção de cada pixel tirada da câmera. Grava a cor
 * das nuvens (rgb) e o quanto do céu passa por elas (a).
 */
export const cloudPassVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const cloudPassFragmentShader = /* glsl */ `
varying vec2 vUv;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
${SKY_GLSL}
${CLOUD_GLSL}
void main() {
  vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(mat3(uCamWorld) * (v.xyz / v.w));
  gl_FragColor = cloudLayer(d, sky(d));
}
`;

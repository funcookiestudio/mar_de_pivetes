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

vec3 sky(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHor, uTop, pow(h, 0.5));
  float s = max(dot(d, uSunD), 0.0);

  // Halo solar reativo ao olhar da câmera (intensifica quando o jogador olha para o sol)
  float sunLook = max(dot(uCamDir, uSunD), 0.0);
  float sunHaloBoost = 1.0 + pow(sunLook, 4.0) * 2.2;
  float sunDisc = smoothstep(0.9995, 0.9999, s) * 4.5 * smoothstep(-0.06, 0.03, d.y);
  c += uSunC * (pow(s, 6.0) * 0.28 * sunHaloBoost + pow(s, 42.0) * 0.45 * sunHaloBoost + sunDisc);

  // Fenômeno óptico náutico: Raio Verde (Green Flash) no último instante do pôr do sol sobre o mar
  if (uGreenFlash > 0.0) {
    float flashArea = smoothstep(0.9992, 0.99995, s) * smoothstep(-0.012, 0.015, d.y) * smoothstep(0.04, 0.012, d.y);
    vec3 emeraldColor = vec3(0.08, 0.98, 0.42);
    c += emeraldColor * flashArea * uGreenFlash * 4.0;
  }

  float m = dot(d, uMoonD);

  // Estrelas cintilantes com atenuação de proximidade angular em torno da lua
  float r = h3(floor(d * 190.0));
  float moonProximity = max(m, 0.0);
  float starFade = (1.0 - smoothstep(0.82, 0.992, moonProximity) * 0.92);
  c += vec3(0.9, 0.95, 1.0) * step(0.9965, r) * (0.6 + 0.4 * sin(uT * 3.0 + r * 90.0)) * uNight * smoothstep(0.02, 0.25, d.y) * starFade;

  // Lua com escala dinâmica no horizonte (ilusão de ótica da lua gigante) e cor aquecida no nascente
  vec3 t1 = normalize(cross(uMoonD, vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(uMoonD, t1);
  float moonRadius = 0.04 * max(1.0, uMoonScale);
  vec2 uv = vec2(dot(d, t1), dot(d, t2)) / moonRadius;
  float r2 = dot(uv, uv);

  if (m > 0.0 && r2 < 1.0) {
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
${SKY_GLSL}
void main() {
  gl_FragColor = vec4(sky(normalize(vD)), 1.0);
}
`;

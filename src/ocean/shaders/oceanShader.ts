import { SKY_GLSL } from './skyShader';
import { WAVES_GLSL } from './wavesShader';
import { FOAM_GLSL } from './chunks/foam';
import { SHORELINE_GLSL } from './chunks/shoreline';
import { SHIP_WAKE_GLSL } from './chunks/shipWake';
import { TERRAIN_SAMPLE_GLSL } from './chunks/terrainSample';
import { SHOALING_GLSL } from './chunks/shoaling';

export const oceanVertexShader = /* glsl */ `
${WAVES_GLSL}
${TERRAIN_SAMPLE_GLSL}
${SHOALING_GLSL}

attribute vec2 aC;
attribute vec3 aL;
varying vec3 vW;
varying float vF, vN, vR;
varying vec3 vNrm;
uniform float uF, uT;
uniform vec2 uMeshOffset;
uniform vec2 uMeshCell;
uniform float uCellS;

void main() {
  // Jitter low-poly estável: sai do índice mundial do vértice, então não muda quando a câmera anda
  vec2 wi = mod(aL.xy + uMeshCell, 256.0);
  vec2 jit = (vec2(hash(wi), hash(wi + vec2(37.1, 11.7))) - 0.5) * 0.7 * uCellS * aL.z;
  vec2 worldPos = position.xz + jit + uMeshOffset;
  // Tudo por vértice e interpolado: água lisa, sem manchas por triângulo

  vec3 d, dl;
  float J, Jl;
  waves(worldPos, uT, d, J);
  waves(worldPos, uT - 1.4, dl, Jl);

  float sV = shoalAt(worldPos);
  d *= sV;   J  = mix(1.0, J,  sV);
  dl *= sV;  Jl = mix(1.0, Jl, sV);
  vec3 dc = d;
  float Jc = J;

  vec3 p = vec3(worldPos.x + d.x, d.y, worldPos.y + d.z);

  vW = p;
  // espaçamento aproximado da malha no vértice: a grade do centro e o quanto ela abre com a distância
  float gridStep = uCellS + 0.035 * distance(cameraPosition.xz, worldPos);
  vec3 wn = waveNormal(worldPos, uT, gridStep);
  vNrm = vec3(wn.x * sV, 1.0 + (wn.y - 1.0) * sV, wn.z * sV);

  float hn = clamp(dc.y / (3.6 * uH + 0.001) * 0.5 + 0.5, 0.0, 1.0);
  // Variação suave e lenta no lugar do sorteio por polígono
  float r = 0.5 + 0.5 * sin(worldPos.x * 0.093 + sin(worldPos.y * 0.071) * 2.0) * sin(worldPos.y * 0.083 + 1.3);
  float f = smoothstep(0.72, 0.32, Jc) * smoothstep(0.3, 0.72, hn + (r - 0.5) * 0.35);
  float tr = smoothstep(0.62, 0.28, Jl) * 0.6 * smoothstep(0.35, 0.45, r);

  vF = clamp(max(f, tr) * uF * 1.35, 0.0, 1.0);
  vN = hn;
  vR = r;

  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const oceanFragmentShader = /* glsl */ `
${SKY_GLSL}
${SHIP_WAKE_GLSL}
${SHORELINE_GLSL}
${FOAM_GLSL}

varying vec3 vW;
varying float vF, vN, vR;
varying vec3 vNrm;
uniform vec3 uDeep, uShal, uMoonC;
uniform float uLit;
uniform float uFogActive;
uniform float uFogDensity;
uniform float uRefl;
uniform float uUnder;
uniform vec3 uUnderC;
uniform float uWaterK, uWaterT;

uniform vec4 uWa[6];

float foamHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float foamNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(foamHash(i), foamHash(i + vec2(1.0, 0.0)), f.x),
             mix(foamHash(i + vec2(0.0, 1.0)), foamHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

/**
 * Espuma das cristas: o vF (por vértice) diz onde a onda quebra; aqui ele ganha forma de manchas alongadas na direção
 * das ondas, com bordas macias, que andam devagar. De longe a textura some e fica só o vF, sem padrão de ruído.
 */
float crestFoam(float f, vec2 xz, float t, float dist) {
  if (f < 0.02) return 0.0;
  vec2 D = normalize(uWa[0].xy);
  vec2 P = vec2(-D.y, D.x);
  vec2 q = vec2(dot(xz, D) * 0.07 - t * 0.25, dot(xz, P) * 0.5);
  float n = 0.6 * foamNoise(q) + 0.4 * foamNoise(q * 2.3 + 7.1);
  float near = 1.0 - smoothstep(45.0, 110.0, dist);
  float edge = f + (n - 0.5) * 0.9 * near;
  return smoothstep(0.32, 0.6, edge) * smoothstep(0.02, 0.22, f);
}

/**
 * A superfície vista de baixo (mergulhando). Dentro da janela de Snell (~48,6° da vertical) a água é quase
 * transparente: o céu, o navio e as ilhas aparecem lá fora, com o brilho do sol na borda das ondas. Fora dela a água
 * reflete o próprio fundo (opaca). Tudo some na turbidez com a distância, e quanto mais fundo, menos se vê lá fora.
 */
vec4 underSurface(vec3 N) {
  vec3 I = normalize(vW - cameraPosition);
  vec3 Nd = -N;
  float ci = clamp(-dot(I, Nd), 0.0, 1.0);
  float k = 1.0 - 1.7769 * (1.0 - ci * ci);
  float win = smoothstep(0.0, 0.22, k);
  vec3 Tr = normalize(1.333 * I + (1.333 * ci - sqrt(max(k, 0.0))) * Nd);
  float su = smoothstep(-0.03, 0.05, uSunD.y);
  // Anel claro na borda da janela e o sol refratado
  vec3 c = uUnderC * (0.75 + 2.0 * win * (1.0 - win));
  c += uSunC * su * pow(max(dot(Tr, uSunD), 0.0), 48.0) * 1.6 * win;
  float d = distance(cameraPosition, vW);
  float fogF = 1.0 - exp(-d * d * uFogDensity);
  c = mix(c, uUnderC, fogF);
  return vec4(c, 1.0 - win * 0.8 * (1.0 - fogF));
}

void main() {
  // Coordenadas locais do fragmento no sistema de referência do navio
  vec3 loc = toShipLocal(vW);
  float keelB, sheerS;
  float hw = getHullHalfWidthAt(loc.z, loc.y, keelB, sheerS);

  // Blindagem estanque cirúrgica: descarta a água dentro do volume fechado do casco
  if (shouldDiscardInsideHull(loc, hw, keelB, sheerS)) {
    discard;
  }

  // Normal suave da onda (Gerstner): sem ondulação fina por cima, que de longe virava um padrão de ruído feio
  vec3 N = normalize(vNrm);
  N = normalize(N);
  if (N.y < 0.0) N = -N;

  if (uUnder > 0.5) {
    gl_FragColor = underSurface(N);
    return;
  }

  vec3 V = normalize(cameraPosition - vW);
  vec3 L = uSunD;
  vec3 Lm = uMoonD;

  float su = smoothstep(-0.03, 0.05, L.y);
  float mu = smoothstep(-0.03, 0.05, Lm.y);
  float ndl = max(dot(N, L), 0.0) * su;
  float ndm = max(dot(N, Lm), 0.0) * mu;

  // Fresnel para reflexão do céu
  float fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);

  // Cor base da água (profunda vs crista de onda)
  vec3 body = mix(uDeep, uShal, smoothstep(0.15, 0.95, vN));

  // Modulação de cor em águas rasas costeiras via heightmap (turquesa de recife e esmeralda)
  float waterDepth = computeWaterDepth(vW);
  body = applyShallowWaterColor(body, waterDepth, uLit, su);

  body = body * ((0.45 + 0.7 * ndl) * uLit + 0.05) + uMoonC * ndm * 0.22;

  // Translucidez estilo Sea of Thieves: a luz atravessa as cristas e o lado das ondas virado para o sol e acende em
  // turquesa-esverdeado; o vale fica petróleo escuro. O termo difuso (vN) vale até sem o sol bem atrás da onda.
  float back = pow(max(dot(normalize(L + N * 0.35), -V), 0.0), 3.0);
  float glow = smoothstep(0.35, 1.0, vN) * su;
  vec3 sssCol = vec3(0.10, 0.85, 0.72);
  body += sssCol * (back * 0.9 + 0.35 * glow) * uLit;
  // Parede da onda de frente para o sol deixa ver a água por dentro (verde claro), mesmo no meio da onda
  body += vec3(0.02, 0.30, 0.28) * pow(max(dot(N, L), 0.0), 1.5) * smoothstep(0.1, 0.7, vN) * su * uLit;

  // Sombras orgânicas de nuvens deslizando suavemente pela superfície do mar com o vento
  vec2 cloudCoord = (vW.xz + vec2(uT * 5.2, uT * 2.8)) * 0.0032;
  float cN1 = sin(cloudCoord.x * 2.2 + sin(cloudCoord.y * 1.8));
  float cN2 = cos(cloudCoord.y * 2.4 + cos(cloudCoord.x * 1.5));
  float cloudDensity = smoothstep(0.20, 0.80, cN1 * cN2 * 0.5 + 0.5);
  float cloudShadow = mix(1.0, 0.68, cloudDensity * uLit * su);
  body *= cloudShadow;

  // Reflexo do céu (desligado nos Ajustes: nem calcula o céu)
  vec3 c = body;
  if (uRefl > 0.5) c = mix(body, skyRefl(R), fr);

  // Brilho especular do Sol e da Lua (com atenuação sutil sob sombra de nuvem)
  float specOcclusion = mix(1.0, 0.45, cloudDensity * su);
  float nh = max(dot(N, normalize(L + V)), 0.0);
  float nm = max(dot(N, normalize(Lm + V)), 0.0);
  // O brilho fica mais largo onde a normal varia rápido na tela (longe, cristas): evita o pisca-pisca do especular fino
  float nVar = clamp(length(fwidth(N)) * 10.0, 0.0, 1.0);
  float sunShine = mix(260.0, 40.0, nVar);
  float moonShine = mix(220.0, 36.0, nVar);
  float sunGain = mix(2.2, 0.9, nVar);
  c += (uSunC * su * (pow(nh, sunShine) * sunGain + pow(nh, 30.0) * 0.12) * specOcclusion + uMoonC * mu * pow(nm, moonShine) * 3.0 * mix(1.0, 0.4, nVar)) * uRefl;

  // Variação suave de tom
  c *= 0.96 + 0.08 * vR;

  // 1. Espuma de contato do casco na linha d'água (navio parado e navegando)
  float contactFoam = computeHullContactFoam(loc, hw, keelB, sheerS, uT);
  contactFoam *= 1.0 - 0.5 * clamp(uShipSpeed / 6.0, 0.0, 1.0);

  // 2. Rastro de esteira contínuo e unificado da proa à popa (apenas em movimento)
  float wakeFoam = computeShipWakeFoam(loc, hw, uShipSpeed, uT);

  // 3. Espuma sutil e minimalista do jogador na água (parado e nadando)
  float playerFoam = computePlayerWaterFoam(vW, uT);

  // 4. Espuma de praia e arrebentação costeira em águas rasas
  float shorelineFoam = computeShorelineFoam(vW, uT);

  // Espuma total unificada (ondas naturais + contato de casco + esteira + nadador + arrebentação)
  float totalFoam = crestFoam(max(vF, smoothstep(0.66, 0.88, vN) * 0.95 * uF), vW.xz, uT, distance(cameraPosition, vW)) + contactFoam + wakeFoam + playerFoam + shorelineFoam;

  // Aplicação da coloração e iluminação do chunk unificado de espuma
  c = applyUnifiedFoam(c, totalFoam, N, L, Lm, uSunC, uMoonC, uLit, su, mu, ndl, ndm);

  // Neblina de distância em direção ao horizonte (controlada por uFogActive e uFogDensity)
  float d = distance(cameraPosition, vW);
  c = mix(c, uHor, 1.0 - exp(-d * d * uFogDensity * uFogActive));

  // Água transparente no raso: vê-se o fundo, a vida e os peixes através dela. Fecha com a profundidade (some a
  // ~9 m, onde o relevo mais fundo nem é desenhado), com o reflexo de lado (Fresnel), a espuma e a distância.
  float clarity = exp(-waterDepth * uWaterK) * (1.0 - smoothstep(7.0, 9.5, waterDepth));
  float alpha = 1.0 - clarity * uWaterT;
  alpha = max(alpha, fr * 0.9);
  alpha = max(alpha, clamp(totalFoam, 0.0, 1.0));
  alpha = max(alpha, smoothstep(60.0, 140.0, d));
  gl_FragColor = vec4(c, alpha);
}
`;

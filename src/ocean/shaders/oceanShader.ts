import { snapGlsl } from './chunks/lattice';
import { SKY_GLSL } from './skyShader';
import { WAVES_GLSL } from './wavesShader';
import { FOAM_GLSL } from './chunks/foam';
import { SHORELINE_GLSL } from './chunks/shoreline';
import { SHIP_WAKE_GLSL } from './chunks/shipWake';
import { TERRAIN_SAMPLE_GLSL } from './chunks/terrainSample';
import { SHOALING_GLSL } from './chunks/shoaling';
import { OCEAN_FX_GLSL } from './oceanFx';

export const oceanVertexShader = /* glsl */ `
${WAVES_GLSL}
${TERRAIN_SAMPLE_GLSL}
${SHOALING_GLSL}

attribute vec2 aC;
attribute vec3 aL;
varying vec3 vW;
varying float vF, vN, vR, vCl;
varying vec3 vNrm;
uniform float uF, uT;
uniform float uClouds;
uniform vec2 uMeshOffset;
uniform vec2 uMeshCell;
uniform float uCellS;
uniform float uPer;   // período do mundo em células da malha (inteiro)
uniform float uFlat;

void main() {
  // Jitter low-poly estável: sai do índice mundial do vértice, então não muda quando a câmera anda
  // Índice mundial do vértice módulo o período do mundo (W / uCellS células): o sorteio repete a cada W, sem emenda no toro
  vec2 wi = mod(aL.xy + uMeshCell, uPer) * (256.0 / uPer);
  vec2 jit = (vec2(hash(wi), hash(wi + vec2(37.1, 11.7))) - 0.5) * 0.7 * uCellS * aL.z;
  vec2 worldPos = position.xz + jit + uMeshOffset;
  // Estilo low poly (uFlat): espuma, tom e cor por triângulo, amostrados no centro dele; liso: tudo por vértice
  bool lowPoly = uFlat > 0.5;
  vec2 worldCentroid = lowPoly ? aC + uMeshOffset : worldPos;

  vec3 d, dc, dl;
  float J, Jc, Jl;
  waves(worldPos, uT, d, J);
  waves(worldCentroid, uT - 1.4, dl, Jl);

  float sV = shoalAt(worldPos);
  float sC = lowPoly ? shoalAt(worldCentroid) : sV;
  d *= sV;   J  = mix(1.0, J,  sV);
  dl *= sC;  Jl = mix(1.0, Jl, sC);
  dc = d;
  Jc = J;
  if (lowPoly) {
    waves(worldCentroid, uT, dc, Jc);
    dc *= sC;  Jc = mix(1.0, Jc, sC);
  }

  vec3 p = vec3(worldPos.x + d.x, d.y, worldPos.y + d.z);

  vW = p;
  // Sombra de nuvem falsa no mar: só com as nuvens ligadas (sem elas o mar não pode ter sombra de nuvem)
  vCl = 0.0;
  if (uClouds > 0.5) {
    vec2 cloudCoord = p.xz + vec2(uT * 5.2, uT * 2.8);
    float cN1 = sin(cloudCoord.x * ${snapGlsl(0.0032 * 2.2)} + sin(cloudCoord.y * ${snapGlsl(0.0032 * 1.8)}));
    float cN2 = cos(cloudCoord.y * ${snapGlsl(0.0032 * 2.4)} + cos(cloudCoord.x * ${snapGlsl(0.0032 * 1.5)}));
    vCl = smoothstep(0.20, 0.80, cN1 * cN2 * 0.5 + 0.5);
  }
  // espaçamento aproximado da malha no vértice: a grade do centro e o quanto ela abre com a distância
  float gridStep = uCellS + 0.035 * distance(cameraPosition.xz, worldPos);
  vec3 wn = waveNormal(worldPos, uT, gridStep);
  vNrm = vec3(wn.x * sV, 1.0 + (wn.y - 1.0) * sV, wn.z * sV);

  float hn = clamp(dc.y / (3.6 * uH + 0.001) * 0.5 + 0.5, 0.0, 1.0);
  // Liso: variação suave e lenta; low poly: sorteio por polígono
  // Low poly: sorteio por triângulo a partir do índice do reticulado (periódico em W, bit a bit igual dos dois lados da emenda);
  // liso: senoides com número de onda na rede do toro
  float r = lowPoly ? hash((aC / uCellS + mod(uMeshCell, uPer)) * (256.0 / uPer))
                    : 0.5 + 0.5 * sin(worldPos.x * ${snapGlsl(0.093)} + sin(worldPos.y * ${snapGlsl(0.071)}) * 2.0) * sin(worldPos.y * ${snapGlsl(0.083)} + 1.3);
  float f = smoothstep(0.72, 0.32, Jc) * smoothstep(0.3, 0.72, hn + (r - 0.5) * 0.35);
  float tr = smoothstep(0.62, 0.28, Jl) * 0.6 * (lowPoly ? step(0.4, r) : smoothstep(0.35, 0.45, r));

  vF = clamp(max(f, tr) * uF * 1.35, 0.0, 1.0);
  vN = hn;
  vR = r;

  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const oceanFragmentShader = /* glsl */ `
uniform float uFlat;
uniform int uOff;
${OCEAN_FX_GLSL}
bool fxOn(int bit) { return (uOff & bit) == 0; }
${SKY_GLSL}
${SHIP_WAKE_GLSL}
${SHORELINE_GLSL}
${FOAM_GLSL}

varying vec3 vW;
varying float vF, vN, vR, vCl;
varying vec3 vNrm;
uniform vec3 uDeep, uShal, uMoonC;
uniform float uLit;
uniform float uFogActive;
uniform float uFogDensity;
uniform float uRefl;
uniform float uUnder;
uniform vec3 uUnderC;
uniform float uWaterK, uWaterT;
uniform float uSpecGain, uSpecPow, uReflK, uSlopeK;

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

float fresnel5(float x) { float k = 1.0 - x; float k2 = k * k; return k2 * k2 * k; }
float cube(float x) { return x * x * x; }

void main() {
  // Casco, contato e esteira só existem perto do navio (casco ±6 m, esteira até 70 m atrás e ~28 m de largura): longe, nada disso é calculado
  vec2 dShip = vW.xz - uShipPos.xz;
  bool nearShip = dot(dShip, dShip) < 10000.0;
  vec3 loc = vec3(0.0);
  float keelB = 0.0, sheerS = 0.0, hw = 0.0;
  if (nearShip) {
    // Coordenadas locais do fragmento no sistema de referência do navio
    loc = toShipLocal(vW);
    hw = getHullHalfWidthAt(loc.z, loc.y, keelB, sheerS);

    // Blindagem estanque cirúrgica: descarta a água dentro do volume fechado do casco
    if (shouldDiscardInsideHull(loc, hw, keelB, sheerS)) {
      discard;
    }
  }

  if (uUnder < 0.5) {
    vec3 dv = vW - cameraPosition;
    if (dot(dv, dv) * uFogDensity * uFogActive > 6.9) {
      gl_FragColor = vec4(uHor, 1.0);
      return;
    }
  }

  // Normal suave da onda (Gerstner): sem ondulação fina por cima, que de longe virava um padrão de ruído feio
  // Low poly: normal facetada pelas derivadas de tela (uma por triângulo); liso: a normal suave das ondas
  vec3 N = uFlat > 0.5 ? normalize(cross(dFdx(vW), dFdy(vW))) : normalize(vec3(vNrm.x * uSlopeK, vNrm.y, vNrm.z * uSlopeK));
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
  float ndl = (fxOn(FX_DIFFUSE) ? max(dot(N, L), 0.0) : 0.5) * su;
  float ndm = max(dot(N, Lm), 0.0) * mu;

  // Fresnel para reflexão do céu
  float fr = clamp((0.02 + 0.98 * fresnel5(max(dot(N, V), 0.0))) * uReflK, 0.0, 1.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);

  // Cor base da água (profunda vs crista de onda)
  vec3 body = mix(uDeep, uShal, smoothstep(0.15, 0.95, fxOn(FX_TINT) ? vN : 0.5));

  // Modulação de cor em águas rasas costeiras via heightmap (turquesa de recife e esmeralda)
  bool shallowOn = fxOn(FX_SHALLOW);
  float terrainH = shallowOn ? sampleTerrainHeight(vW.xz) : -1000.0;
  float waterDepth = max(vW.y - terrainH, 0.0);
  if (shallowOn) body = applyShallowWaterColor(body, waterDepth, uLit, su);

  // Espalhamento: a luz que entra na crista volta verde-azulada e translúcida, mais forte olhando contra o Sol
  // (só ALU: a mistura entra antes da iluminação, então some junto com o dia)
  float backlit = pow(max(dot(-V, L), 0.0), 2.0);
  float scatter = !fxOn(FX_SCATTER) ? 0.0 : smoothstep(0.4, 1.0, vN) * (0.3 + 0.7 * backlit) * su;
  body = mix(body, uShal * vec3(0.7, 1.35, 1.2), scatter * 0.55);

  body = body * ((0.45 + 0.7 * ndl) * uLit + 0.05) + uMoonC * ndm * 0.22;

  // Subsurface scattering sutil
  float sss = !fxOn(FX_SSS) ? 0.0 : cube(max(dot(normalize(L + N * 0.35), -V), 0.0)) * smoothstep(0.45, 1.0, vN) * su;
  body += vec3(0.05, 0.55, 0.45) * sss * 0.7 * uLit;

  float cloudDensity = fxOn(FX_CLOUD) ? vCl : 0.0;
  float cloudShadow = mix(1.0, 0.68, cloudDensity * uLit * su);
  body *= cloudShadow;

  // Reflexo do céu (desligado nos Ajustes: nem calcula o céu)
  vec3 c = body;
  if (uRefl > 0.5 && fxOn(FX_REFL)) c = mix(body, skyRefl(R), fr);

  // Brilho especular do Sol e da Lua (com atenuação sutil sob sombra de nuvem)
  float specOcclusion = mix(1.0, 0.45, cloudDensity * su);
  // O brilho do Sol só de dia e o da Lua só de noite (su e mu vêm de uniformes: o desvio vale para a tela toda)
  if ((su > 0.0 || mu > 0.0) && fxOn(FX_SPEC)) {
    float nh = max(dot(N, normalize(L + V)), 0.0);
    float nm = max(dot(N, normalize(Lm + V)), 0.0);
    // O brilho fica mais largo onde a normal varia rápido na tela (longe, cristas): evita o pisca-pisca do especular fino
    float nVar = clamp(length(fwidth(N)) * 10.0, 0.0, 1.0);
    vec3 shine = vec3(0.0);
    if (su > 0.0) {
      float sunShine = mix(uSpecPow, 40.0, nVar);
      float sunGain = mix(uSpecGain, uSpecGain * 0.4, nVar);
      shine += uSunC * su * (pow(nh, sunShine) * sunGain + pow(nh, 30.0) * 0.12) * specOcclusion;
    }
    if (mu > 0.0) {
      float moonShine = mix(220.0, 36.0, nVar);
      shine += uMoonC * mu * pow(nm, moonShine) * 3.0 * mix(1.0, 0.4, nVar);
    }
    c += shine * uRefl;
  }

  // Variação de tom: por polígono no low poly, suave no liso
  c *= uFlat > 0.5 ? 0.93 + 0.14 * vR : 0.96 + 0.08 * vR;

  // 1. Espuma de contato do casco na linha d'água (navio parado e navegando)
  // 2. Rastro de esteira contínuo e unificado da proa à popa (apenas em movimento)
  float contactFoam = 0.0, wakeFoam = 0.0;
  if (nearShip && fxOn(FX_WAKE)) {
    contactFoam = computeHullContactFoam(loc, hw, keelB, sheerS, uT) * (1.0 - 0.5 * clamp(uShipSpeed / 6.0, 0.0, 1.0));
    wakeFoam = computeShipWakeFoam(loc, hw, uShipSpeed, uT);
  }

  // 3. Espuma sutil e minimalista do jogador na água (parado e nadando)
  float playerFoam = fxOn(FX_SWIMFOAM) ? computePlayerWaterFoam(vW, uT) : 0.0;

  // 4. Espuma de praia e arrebentação costeira em águas rasas
  float shorelineFoam = fxOn(FX_SHORE) && shallowOn ? computeShorelineFoam(vW, uT, terrainH) : 0.0;

  // Espuma total unificada (ondas naturais + contato de casco + esteira + nadador + arrebentação)
  float totalFoam = (fxOn(FX_FOAM) ? vF : 0.0) + contactFoam + wakeFoam + playerFoam + shorelineFoam;

  // Aplicação da coloração e iluminação do chunk unificado de espuma
  c = applyUnifiedFoam(c, totalFoam, N, L, Lm, uSunC, uMoonC, uLit, su, mu, ndl, ndm);

  // Neblina de distância em direção ao horizonte (controlada por uFogActive e uFogDensity)
  float d = distance(cameraPosition, vW);
  // Névoa mais clara na direção do Sol: o mesmo halo do céu (skyShader), para a água fechar no horizonte sem degrau
  vec3 fogC = uHor;
  if (fxOn(FX_SUNFOG)) fogC += uSunC * pow(max(dot(-V, L), 0.0), 6.0) * 0.28 * su;
  c = mix(c, fogC, 1.0 - exp(-d * d * uFogDensity * uFogActive));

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

import { classifyDevice, readDeviceHints, type DeviceClass } from './deviceClass';
import {
  DYN_MIN_SCALE_DEFAULT,
  DYN_MIN_SCALE_MAX,
  DYN_MIN_SCALE_MIN,
  DYN_TARGET_FPS_DEFAULT,
  DYN_TARGET_FPS_OPTIONS
} from './dynamicResolution';
export type IslandDetail = 'low' | 'medium' | 'high';
export type ShadowQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WaterReflection = 'off' | 'sky';
/** Teto de quadros por segundo; 0 = sem limite (o do monitor). */
export type MaxFps = 30 | 45 | 60 | 0;

export interface GraphicsSettings {
  /** 'mobile' = botão do preset leve; 'auto-mobile' = o mesmo, escolhido sozinho na primeira abertura num celular. */
  preset: 'low' | 'medium' | 'high' | 'ultra' | 'mobile' | 'auto-mobile' | 'custom';
  renderDistance: number;    // Até onde (m) aparecem as construções das ilhas; a vegetação e a neblina seguem junto
  pixelRatio: number;        // Escala de resolução do renderizador (ex: 0.75, 1.0, 1.25, 1.5, 2.0)
  waveQuality: number;       // Densidade da malha do mar (1 = Baixa, 2 = Média, 3 = Alta)
  oceanSegments: number;     // Segmentos da malha do mar escolhidos à mão (0 = automático pela qualidade das ondas)
  antialias: boolean;        // Suavização de serrilhado (recria o renderizador na hora)
  /** Nuvens volumétricas (ray march no céu): desligadas sempre ao abrir o jogo; só o painel de FPS liga, para testes. */
  cloudsAndSky: boolean;
  lensFlare: boolean;        // Efeito de brilho solar na lente
  shadowQuality: ShadowQuality; // low = sem sombras; medium/high/ultra = mapa 1024/2048/4096
  shadowDistance: number;    // Alcance (m) das sombras em volta do jogador
  shadowSoftness: number;    // Suavidade da borda das sombras (0..1, raio do PCF)
  islandDetail: IslandDetail; // Detalhe das ilhas desenhadas: densidade da vegetação e enfeites de perto
  reflection: WaterReflection; // Reflexo do céu e do sol no mar
  maxFps: MaxFps;            // Teto de quadros por segundo
  showFps: boolean;          // Contador de FPS no canto da tela
  /** Resolução dinâmica: baixa/sobe o pixelRatio conforme o tempo de quadro (desligada por padrão). */
  dynamicResolution: boolean;
  dynamicResolutionMin: number;    // Fração mínima do pixelRatio (0,5..1,0)
  dynamicResolutionTarget: number; // FPS-alvo (30, 45 ou 60)
}

/** Faixa da distância das ilhas. Abaixo de ~400 m as vizinhas da Ilha Pirata (a 340 m) somem. */
export const RENDER_DISTANCE_MIN = 300;
export const RENDER_DISTANCE_MAX = 1500;
/** Distância padrão: o visual de antes (construções até 650 m, neblina do dia/noite sem mudança). */
export const DEFAULT_RENDER_DISTANCE = 650;
export const SHADOW_DISTANCE_MIN = 20;
export const SHADOW_DISTANCE_MAX = 200;

/** Lado do mapa de sombra por qualidade (0 = sombras desligadas). */
export const SHADOW_MAP_SIZE: Record<ShadowQuality, number> = { low: 0, medium: 1024, high: 2048, ultra: 4096 };
/** Segmentos da grade do mar por qualidade das ondas (160 era o fixo de antes). */
export const OCEAN_SEGMENTS: Record<number, number> = { 1: 112, 2: 160, 3: 208 };

/** Faixa da malha escolhida à mão (passo de 8): ~4,6 mil a ~205 mil triângulos. */
export const OCEAN_SEGMENTS_MIN = 48;
export const OCEAN_SEGMENTS_MAX = 320;
export const OCEAN_SEGMENTS_STEP = 8;

/** Segmentos da grade: o valor à mão (`custom` > 0) ou o da qualidade das ondas. */
export const oceanSegmentsFor = (q: number, custom = 0): number => (custom > 0 ? custom : OCEAN_SEGMENTS[q] ?? OCEAN_SEGMENTS[2]);

/** Triângulos da malha do mar (duas por célula da grade). */
export const oceanTriangles = (segments: number): number => 2 * segments * segments;

/** 0 (automático) ou um valor na faixa, no passo de 8. */
export function sanitizeOceanSegments(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  if (n <= 0) return 0;
  const r = Math.round(n / OCEAN_SEGMENTS_STEP) * OCEAN_SEGMENTS_STEP;
  return Math.min(OCEAN_SEGMENTS_MAX, Math.max(OCEAN_SEGMENTS_MIN, r));
}
/** Raio do PCF (em texels) para a suavidade 0..1. */
export const shadowRadiusFor = (softness: number): number => 1 + 4 * Math.max(0, Math.min(1, softness));
/** Fator da neblina: 1 na distância padrão; mais longe, neblina mais rala (e vice-versa). */
export const fogScaleFor = (renderDistance: number): number => DEFAULT_RENDER_DISTANCE / renderDistance;

const PRESETS = {
  low: {
    preset: 'low',
    renderDistance: 400,
    pixelRatio: 0.75,
    waveQuality: 1,
    oceanSegments: 0,
    antialias: false,
    cloudsAndSky: false,
    lensFlare: false,
    shadowQuality: 'low',
    shadowDistance: 30,
    shadowSoftness: 0.2,
    islandDetail: 'low',
    reflection: 'off',
    maxFps: 30,
    showFps: false,
    dynamicResolution: false,
    dynamicResolutionMin: DYN_MIN_SCALE_DEFAULT,
    dynamicResolutionTarget: DYN_TARGET_FPS_DEFAULT
  },
  medium: {
    preset: 'medium',
    renderDistance: 550,
    pixelRatio: 1.0,
    waveQuality: 2,
    oceanSegments: 0,
    antialias: false,
    cloudsAndSky: false,
    lensFlare: false,
    shadowQuality: 'medium',
    shadowDistance: 40,
    shadowSoftness: 0.4,
    islandDetail: 'medium',
    reflection: 'sky',
    maxFps: 60,
    showFps: false,
    dynamicResolution: false,
    dynamicResolutionMin: DYN_MIN_SCALE_DEFAULT,
    dynamicResolutionTarget: DYN_TARGET_FPS_DEFAULT
  },
  high: {
    preset: 'high',
    renderDistance: DEFAULT_RENDER_DISTANCE,
    pixelRatio: 1.5,
    waveQuality: 2,
    oceanSegments: 0,
    antialias: true,
    cloudsAndSky: false,
    lensFlare: true,
    shadowQuality: 'high',
    shadowDistance: 60,
    shadowSoftness: 0.6,
    islandDetail: 'high',
    reflection: 'sky',
    maxFps: 60,
    showFps: false,
    dynamicResolution: false,
    dynamicResolutionMin: DYN_MIN_SCALE_DEFAULT,
    dynamicResolutionTarget: DYN_TARGET_FPS_DEFAULT
  },
  /** Celular / GPU fraca (Mali, Adreno...): sombra 1024 curta, MSAA ligado (barato em GPU de tiles), resolução 1x com resolução dinâmica, teto e alvo de 45 FPS, sem lens flare. */
  mobile: {
    preset: 'mobile',
    renderDistance: DEFAULT_RENDER_DISTANCE,
    pixelRatio: 1.0,
    waveQuality: 2,
    oceanSegments: 0,
    antialias: true,
    cloudsAndSky: false,
    lensFlare: false,
    shadowQuality: 'medium',
    shadowDistance: 60,
    shadowSoftness: 0.4,
    islandDetail: 'medium',
    reflection: 'sky',
    maxFps: 45,
    showFps: false,
    dynamicResolution: true,
    dynamicResolutionMin: DYN_MIN_SCALE_DEFAULT,
    dynamicResolutionTarget: 45
  },
  ultra: {
    preset: 'ultra',
    renderDistance: RENDER_DISTANCE_MAX,
    pixelRatio: 2,
    waveQuality: 3,
    oceanSegments: 0,
    antialias: true,
    cloudsAndSky: false,
    lensFlare: true,
    shadowQuality: 'ultra',
    shadowDistance: 120,
    shadowSoftness: 1.0,
    islandDetail: 'high',
    reflection: 'sky',
    maxFps: 0,
    showFps: false,
    dynamicResolution: false,
    dynamicResolutionMin: DYN_MIN_SCALE_DEFAULT,
    dynamicResolutionTarget: DYN_TARGET_FPS_DEFAULT
  }
} as const satisfies Record<string, GraphicsSettings>;

const dpr = () => (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  ...PRESETS.high,
  pixelRatio: Math.min(dpr(), 2)
};

/** Padrão da primeira abertura num celular: o preset leve, com resolução no máximo 1x e nunca acima da tela. */
export const mobileDefaults = (devicePixelRatio: number): GraphicsSettings => ({
  ...PRESETS.mobile,
  preset: 'auto-mobile',
  pixelRatio: Math.min(PRESETS.mobile.pixelRatio, Math.max(0.5, devicePixelRatio || 1), 1.25)
});

/** Padrão do aparelho: só vale quando não há nada salvo (primeira abertura). */
export const defaultsForDevice = (cls: DeviceClass, devicePixelRatio: number): GraphicsSettings =>
  cls === 'mobile' ? mobileDefaults(devicePixelRatio) : { ...DEFAULT_GRAPHICS_SETTINGS };

/** GPU e classe detectadas na abertura (a GPU aparece nos Ajustes). */
export const DETECTED: { gpu: string; cls: DeviceClass } = { gpu: '', cls: 'desktop' };

const STORAGE_KEY = 'pirate_graphics_settings_v1';

const clamp = (v: unknown, lo: number, hi: number, def: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
const oneOf = <T>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);

/** Lê ajustes salvos (de versões antigas também): campos que não existem mais são ignorados, os inválidos voltam ao padrão. */
export function sanitizeGraphicsSettings(raw: Partial<Record<keyof GraphicsSettings, unknown>>): GraphicsSettings {
  const d = DEFAULT_GRAPHICS_SETTINGS;
  return {
    preset: oneOf(raw.preset, ['low', 'medium', 'high', 'ultra', 'mobile', 'auto-mobile', 'custom'] as const, d.preset),
    renderDistance: clamp(raw.renderDistance, RENDER_DISTANCE_MIN, RENDER_DISTANCE_MAX, d.renderDistance),
    pixelRatio: clamp(raw.pixelRatio, 0.5, 3, d.pixelRatio),
    waveQuality: oneOf(raw.waveQuality, [1, 2, 3], d.waveQuality),
    oceanSegments: sanitizeOceanSegments(raw.oceanSegments),
    antialias: typeof raw.antialias === 'boolean' ? raw.antialias : d.antialias,
    cloudsAndSky: typeof raw.cloudsAndSky === 'boolean' ? raw.cloudsAndSky : d.cloudsAndSky,
    lensFlare: typeof raw.lensFlare === 'boolean' ? raw.lensFlare : d.lensFlare,
    shadowQuality: oneOf(raw.shadowQuality, ['low', 'medium', 'high', 'ultra'] as const, d.shadowQuality),
    shadowDistance: clamp(raw.shadowDistance, SHADOW_DISTANCE_MIN, SHADOW_DISTANCE_MAX, d.shadowDistance),
    shadowSoftness: clamp(raw.shadowSoftness, 0, 1, d.shadowSoftness),
    islandDetail: oneOf(raw.islandDetail, ['low', 'medium', 'high'] as const, d.islandDetail),
    reflection: oneOf(raw.reflection, ['off', 'sky'] as const, d.reflection),
    maxFps: oneOf(raw.maxFps, [30, 45, 60, 0] as const, d.maxFps),
    showFps: typeof raw.showFps === 'boolean' ? raw.showFps : d.showFps,
    dynamicResolution: typeof raw.dynamicResolution === 'boolean' ? raw.dynamicResolution : false,
    dynamicResolutionMin: clamp(raw.dynamicResolutionMin, DYN_MIN_SCALE_MIN, DYN_MIN_SCALE_MAX, DYN_MIN_SCALE_DEFAULT),
    dynamicResolutionTarget: oneOf(raw.dynamicResolutionTarget, DYN_TARGET_FPS_OPTIONS, DYN_TARGET_FPS_DEFAULT)
  };
}

/**
 * Ajustes ao abrir o jogo. Com algo salvo, vale o salvo (nunca é sobrescrito); sem nada salvo, vale o padrão do
 * aparelho (`fallback`). Pura: `raw` é o texto do localStorage.
 */
export function resolveInitialSettings(raw: string | null, fallback: GraphicsSettings): GraphicsSettings {
  if (!raw) return { ...fallback };
  try {
    const parsed = JSON.parse(raw);
    // As nuvens nunca voltam ligadas do que foi salvo: só o painel de FPS as liga, durante a sessão
    return { ...sanitizeGraphicsSettings(parsed && typeof parsed === 'object' ? parsed : {}), cloudsAndSky: false };
  } catch {
    return { ...fallback };
  }
}

function loadStoredGraphicsSettings(): GraphicsSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_GRAPHICS_SETTINGS };
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {}
  // A GPU só é lida na primeira abertura (cria um contexto WebGL descartável); depois bastam user agent, toque e tela
  const hints = readDeviceHints(!raw);
  DETECTED.gpu = hints.renderer;
  DETECTED.cls = classifyDevice(hints);
  if (!raw) return { ...defaultsForDevice(DETECTED.cls, dpr()) };
  return resolveInitialSettings(raw, DEFAULT_GRAPHICS_SETTINGS);
}

export const GRAPHICS = loadStoredGraphicsSettings();

type GraphicsListener = (settings: GraphicsSettings) => void;
const graphicsListeners = new Set<GraphicsListener>();

export function subscribeGraphicsSettings(listener: GraphicsListener): () => void {
  graphicsListeners.add(listener);
  return () => {
    graphicsListeners.delete(listener);
  };
}

export function saveGraphicsSettings(newSettings: GraphicsSettings): void {
  Object.assign(GRAPHICS, sanitizeGraphicsSettings(newSettings));

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(GRAPHICS));
  } catch (_) {}

  graphicsListeners.forEach((fn) => fn(GRAPHICS));
}

export function applyPreset(presetName: 'low' | 'medium' | 'high' | 'ultra' | 'mobile'): GraphicsSettings {
  const p = PRESETS[presetName];
  // A resolução do preset nunca passa da tela do aparelho
  // Resolução dinâmica e FPS na tela são escolhas do jogador, não do preset; o Celular é a exceção: liga a resolução
  // dinâmica com alvo de 45 FPS (o mínimo escolhido pelo jogador continua)
  const mobile = presetName === 'mobile';
  saveGraphicsSettings({
    ...p,
    pixelRatio: Math.min(dpr(), p.pixelRatio),
    showFps: GRAPHICS.showFps,
    dynamicResolution: mobile ? true : GRAPHICS.dynamicResolution,
    dynamicResolutionMin: GRAPHICS.dynamicResolutionMin,
    dynamicResolutionTarget: mobile ? p.dynamicResolutionTarget : GRAPHICS.dynamicResolutionTarget
  });
  return GRAPHICS;
}

export function resetGraphicsSettings(): GraphicsSettings {
  // Restaurar volta ao padrão do aparelho (no celular, o leve)
  saveGraphicsSettings(defaultsForDevice(classifyDevice(readDeviceHints()), dpr()));
  return GRAPHICS;
}

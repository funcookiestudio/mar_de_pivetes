export type IslandDetail = 'low' | 'medium' | 'high';
export type ShadowQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WaterReflection = 'off' | 'sky';
/** Teto de quadros por segundo; 0 = sem limite (o do monitor). */
export type MaxFps = 30 | 60 | 0;

export interface GraphicsSettings {
  preset: 'low' | 'medium' | 'high' | 'ultra' | 'custom';
  renderDistance: number;    // Até onde (m) aparecem as construções das ilhas; a vegetação e a neblina seguem junto
  pixelRatio: number;        // Escala de resolução do renderizador (ex: 0.75, 1.0, 1.25, 1.5, 2.0)
  waveQuality: number;       // Densidade da malha do mar (1 = Baixa, 2 = Média, 3 = Alta)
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

export const oceanSegmentsFor = (q: number): number => OCEAN_SEGMENTS[q] ?? OCEAN_SEGMENTS[2];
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
    antialias: false,
    cloudsAndSky: false,
    lensFlare: false,
    shadowQuality: 'low',
    shadowDistance: 30,
    shadowSoftness: 0.2,
    islandDetail: 'low',
    reflection: 'off',
    maxFps: 30,
    showFps: false
  },
  medium: {
    preset: 'medium',
    renderDistance: 550,
    pixelRatio: 1.0,
    waveQuality: 2,
    antialias: false,
    cloudsAndSky: false,
    lensFlare: false,
    shadowQuality: 'medium',
    shadowDistance: 40,
    shadowSoftness: 0.4,
    islandDetail: 'medium',
    reflection: 'sky',
    maxFps: 60,
    showFps: false
  },
  high: {
    preset: 'high',
    renderDistance: DEFAULT_RENDER_DISTANCE,
    pixelRatio: 1.5,
    waveQuality: 2,
    antialias: true,
    cloudsAndSky: false,
    lensFlare: true,
    shadowQuality: 'high',
    shadowDistance: 60,
    shadowSoftness: 0.6,
    islandDetail: 'high',
    reflection: 'sky',
    maxFps: 60,
    showFps: false
  },
  ultra: {
    preset: 'ultra',
    renderDistance: RENDER_DISTANCE_MAX,
    pixelRatio: 2,
    waveQuality: 3,
    antialias: true,
    cloudsAndSky: false,
    lensFlare: true,
    shadowQuality: 'ultra',
    shadowDistance: 120,
    shadowSoftness: 1.0,
    islandDetail: 'high',
    reflection: 'sky',
    maxFps: 0,
    showFps: false
  }
} as const satisfies Record<string, GraphicsSettings>;

const dpr = () => (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  ...PRESETS.high,
  pixelRatio: Math.min(dpr(), 2)
};

const STORAGE_KEY = 'pirate_graphics_settings_v1';

const clamp = (v: unknown, lo: number, hi: number, def: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
const oneOf = <T>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);

/** Lê ajustes salvos (de versões antigas também): campos que não existem mais são ignorados, os inválidos voltam ao padrão. */
export function sanitizeGraphicsSettings(raw: Partial<Record<keyof GraphicsSettings, unknown>>): GraphicsSettings {
  const d = DEFAULT_GRAPHICS_SETTINGS;
  return {
    preset: oneOf(raw.preset, ['low', 'medium', 'high', 'ultra', 'custom'] as const, d.preset),
    renderDistance: clamp(raw.renderDistance, RENDER_DISTANCE_MIN, RENDER_DISTANCE_MAX, d.renderDistance),
    pixelRatio: clamp(raw.pixelRatio, 0.5, 3, d.pixelRatio),
    waveQuality: oneOf(raw.waveQuality, [1, 2, 3], d.waveQuality),
    antialias: typeof raw.antialias === 'boolean' ? raw.antialias : d.antialias,
    cloudsAndSky: typeof raw.cloudsAndSky === 'boolean' ? raw.cloudsAndSky : d.cloudsAndSky,
    lensFlare: typeof raw.lensFlare === 'boolean' ? raw.lensFlare : d.lensFlare,
    shadowQuality: oneOf(raw.shadowQuality, ['low', 'medium', 'high', 'ultra'] as const, d.shadowQuality),
    shadowDistance: clamp(raw.shadowDistance, SHADOW_DISTANCE_MIN, SHADOW_DISTANCE_MAX, d.shadowDistance),
    shadowSoftness: clamp(raw.shadowSoftness, 0, 1, d.shadowSoftness),
    islandDetail: oneOf(raw.islandDetail, ['low', 'medium', 'high'] as const, d.islandDetail),
    reflection: oneOf(raw.reflection, ['off', 'sky'] as const, d.reflection),
    maxFps: oneOf(raw.maxFps, [30, 60, 0] as const, d.maxFps),
    showFps: typeof raw.showFps === 'boolean' ? raw.showFps : d.showFps
  };
}

function loadStoredGraphicsSettings(): GraphicsSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_GRAPHICS_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GRAPHICS_SETTINGS };
    const parsed = JSON.parse(raw);
    // As nuvens nunca voltam ligadas do que foi salvo: só o painel de FPS as liga, durante a sessão
    return { ...sanitizeGraphicsSettings(parsed && typeof parsed === 'object' ? parsed : {}), cloudsAndSky: false };
  } catch {
    return { ...DEFAULT_GRAPHICS_SETTINGS };
  }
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

export function applyPreset(presetName: 'low' | 'medium' | 'high' | 'ultra'): GraphicsSettings {
  const p = PRESETS[presetName];
  // A resolução do preset nunca passa da tela do aparelho
  saveGraphicsSettings({ ...p, pixelRatio: Math.min(dpr(), p.pixelRatio), showFps: GRAPHICS.showFps });
  return GRAPHICS;
}

export function resetGraphicsSettings(): GraphicsSettings {
  saveGraphicsSettings(DEFAULT_GRAPHICS_SETTINGS);
  return GRAPHICS;
}

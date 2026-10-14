export interface GraphicsSettings {
  preset: 'low' | 'medium' | 'high' | 'ultra' | 'custom';
  renderDistance: number;    // Raio máximo de renderização de ilhas/terreno em metros (ex: 400 a 2000)
  pixelRatio: number;        // Escala de resolução do renderizador (ex: 0.75, 1.0, 1.25, 1.5, 2.0)
  waveQuality: number;       // Qualidade das ondas e espuma (1 = Baixa, 2 = Média, 3 = Alta)
  antialias: boolean;        // Suavização de serrilhado (Antialiasing)
  cloudsAndSky: boolean;     // Nuvens volumétricas e céu dinâmico
  lensFlare: boolean;        // Efeito de brilho solar na lente
  showPerfMonitor: boolean;  // Monitor de FPS, CPU, GPU e RAM na tela
  fogEnabled: boolean;       // Ativar/desativar neblina de distância
  fogDensity: number;        // Densidade da neblina de distância
  shadowQuality: 'low' | 'medium' | 'high'; // Qualidade das sombras
  contactShadows: boolean;    // Ativar sombras de contato
  shadowSoftness: number;    // Suavidade das sombras (blur)
}

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  preset: 'high',
  renderDistance: 900,
  pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  waveQuality: 2,
  antialias: true,
  cloudsAndSky: true,
  lensFlare: true,
  showPerfMonitor: false,
  fogEnabled: false,
  fogDensity: 0.000018,
  shadowQuality: 'medium',
  contactShadows: true,
  shadowSoftness: 0.5
};

const STORAGE_KEY = 'pirate_graphics_settings_v1';

function loadStoredGraphicsSettings(): GraphicsSettings {
  if (typeof window === 'undefined') return DEFAULT_GRAPHICS_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GRAPHICS_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_GRAPHICS_SETTINGS,
      ...parsed
    };
  } catch {
    return DEFAULT_GRAPHICS_SETTINGS;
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
  // Aplicar lógica de presets
  const preset = newSettings.preset;
  if (preset !== 'custom') {
    // Verificar se corresponde a algum preset padrão
  }

  Object.assign(GRAPHICS, newSettings);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(GRAPHICS));
  } catch (_) {}

  graphicsListeners.forEach((fn) => fn(GRAPHICS));
}

export function applyPreset(presetName: 'low' | 'medium' | 'high' | 'ultra'): GraphicsSettings {
  const currentShowPerf = GRAPHICS.showPerfMonitor;
  let settings: GraphicsSettings;
  switch (presetName) {
    case 'low':
      settings = {
        preset: 'low',
        renderDistance: 500,
        pixelRatio: 0.75,
        waveQuality: 1,
        antialias: false,
        cloudsAndSky: false,
        lensFlare: false,
        showPerfMonitor: currentShowPerf,
        fogEnabled: true,
        fogDensity: 0.00003,
        shadowQuality: 'low',
        contactShadows: false,
        shadowSoftness: 0.2
      };
      break;
    case 'medium':
      settings = {
        preset: 'medium',
        renderDistance: 750,
        pixelRatio: 1.0,
        waveQuality: 2,
        antialias: true,
        cloudsAndSky: true,
        lensFlare: false,
        showPerfMonitor: currentShowPerf,
        fogEnabled: true,
        fogDensity: 0.000018,
        shadowQuality: 'medium',
        contactShadows: true,
        shadowSoftness: 0.5
      };
      break;
    case 'high':
      settings = {
        preset: 'high',
        renderDistance: 1000,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
        waveQuality: 2,
        antialias: true,
        cloudsAndSky: true,
        lensFlare: true,
        showPerfMonitor: currentShowPerf,
        fogEnabled: false,
        fogDensity: 0.00001,
        shadowQuality: 'high',
        contactShadows: true,
        shadowSoftness: 0.7
      };
      break;
    case 'ultra':
      settings = {
        preset: 'ultra',
        renderDistance: 1500,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        waveQuality: 3,
        antialias: true,
        cloudsAndSky: true,
        lensFlare: true,
        showPerfMonitor: currentShowPerf,
        fogEnabled: false,
        fogDensity: 0.000005,
        shadowQuality: 'high',
        contactShadows: true,
        shadowSoftness: 1.0
      };
      break;
  }
  saveGraphicsSettings(settings);
  return GRAPHICS;
}

export function resetGraphicsSettings(): GraphicsSettings {
  saveGraphicsSettings(DEFAULT_GRAPHICS_SETTINGS);
  return GRAPHICS;
}

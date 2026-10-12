export interface StickSettings {
  deadzone: number;  // Fração de 0.01 a 0.25 (ex: 0.04 = 4%)
  sensX: number;     // Multiplicador de 0.2 a 3.0 (ex: 1.0 = 100%)
  sensY: number;     // Multiplicador de 0.2 a 3.0 (ex: 1.0 = 100%)
  invertX?: boolean; // Inversão do eixo X (para leme/movimento horizontal)
  invertY?: boolean; // Inversão do eixo Y (para câmera/olhar)
}

export interface ControlProfile {
  left: StickSettings;   // Joystick Esquerdo (Movimento / Leme)
  right: StickSettings;  // Joystick Direito (Câmera / Olhar / Órbita)
  fov?: number;          // Campo de visão (FOV) em graus para FPV
}

export interface AllControlSettings {
  freeCam: ControlProfile; // Modo Câmera Livre (3ª Pessoa / Navio)
  fpv: ControlProfile;     // Modo Primeira Pessoa (Jogador no Convés / FPV)
}

export const DEFAULT_CONTROL_SETTINGS: AllControlSettings = {
  freeCam: {
    left: {
      deadzone: 0.04,
      sensX: 1.0,
      sensY: 1.0,
      invertX: false
    },
    right: {
      deadzone: 0.04,
      sensX: 1.0,
      sensY: 1.0,
      invertY: false
    }
  },
  fpv: {
    left: {
      deadzone: 0.04,
      sensX: 1.0,
      sensY: 1.0,
      invertX: false
    },
    right: {
      deadzone: 0.04,
      sensX: 1.0,
      sensY: 1.0,
      invertY: false
    },
    fov: 75
  }
};

const STORAGE_KEY = 'pirate_control_settings_v1';

function loadStoredSettings(): AllControlSettings {
  if (typeof window === 'undefined') return DEFAULT_CONTROL_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONTROL_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      freeCam: {
        left: { ...DEFAULT_CONTROL_SETTINGS.freeCam.left, ...parsed?.freeCam?.left },
        right: { ...DEFAULT_CONTROL_SETTINGS.freeCam.right, ...parsed?.freeCam?.right }
      },
      fpv: {
        left: { ...DEFAULT_CONTROL_SETTINGS.fpv.left, ...parsed?.fpv?.left },
        right: { ...DEFAULT_CONTROL_SETTINGS.fpv.right, ...parsed?.fpv?.right },
        fov: parsed?.fpv?.fov ?? DEFAULT_CONTROL_SETTINGS.fpv.fov
      }
    };
  } catch {
    return DEFAULT_CONTROL_SETTINGS;
  }
}

// Estado singleton mutável em tempo real para acesso instantâneo pelos loops de física (0ms de atraso)
export const CONTROLS = loadStoredSettings();

type SettingsListener = (settings: AllControlSettings) => void;
const listeners = new Set<SettingsListener>();

export function subscribeControlSettings(listener: SettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function saveControlSettings(newSettings: AllControlSettings): void {
  CONTROLS.freeCam = {
    left: { ...newSettings.freeCam.left },
    right: { ...newSettings.freeCam.right }
  };
  CONTROLS.fpv = {
    left: { ...newSettings.fpv.left },
    right: { ...newSettings.fpv.right },
    fov: newSettings.fpv.fov ?? DEFAULT_CONTROL_SETTINGS.fpv.fov
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(CONTROLS));
  } catch (_) {}

  listeners.forEach((fn) => fn(CONTROLS));
}

export function resetControlSettings(): AllControlSettings {
  saveControlSettings(DEFAULT_CONTROL_SETTINGS);
  return CONTROLS;
}

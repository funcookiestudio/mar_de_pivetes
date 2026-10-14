export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'controls' | 'graphics' | 'wind' | 'environment' | 'terrain';
  // Ajustes de ambiente/mar
  hour: number;
  autoTime: boolean;
  dayDuration: number;
  waveHeight: number;
  choppiness: number;
  foam: number;
  autoCamera: boolean;
  // Ajustes do Vento
  windSpeed: number;
  windDirDeg: number;
  windAuto: boolean;
  windGustiness?: number;
  onHourChange: (h: number) => void;
  onAutoTimeChange: (auto: boolean) => void;
  onDayDurationChange: (dur: number) => void;
  onWaveHeightChange: (h: number) => void;
  onChoppinessChange: (c: number) => void;
  onFoamChange: (f: number) => void;
  onAutoCameraChange: (auto: boolean) => void;
  onWindSpeedChange: (speed: number) => void;
  onWindDirChange: (deg: number) => void;
  onWindAutoChange: (auto: boolean) => void;
  onWindGustinessChange?: (gust: number) => void;
  onResetTerrainWorld: () => void;
  /** Salva o mundo (seed e deformações); devolve false se não foi possível. */
  onSaveTerrainWorld?: () => boolean;
  /** Carrega o mundo salvo; devolve false se não há mundo salvo ou ele é inválido. */
  onLoadTerrainWorld?: () => boolean;
  terrainStats: { chunks: number; edits: number };
  currentWindTelemetry?: {
    speed: number;
    dirDeg: number;
    beaufort?: number;
    pointOfSail?: string;
  };
}

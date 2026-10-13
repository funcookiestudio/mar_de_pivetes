import React, { useState, useEffect } from 'react';
import {
  CONTROLS,
  AllControlSettings,
  saveControlSettings,
  resetControlSettings,
  subscribeControlSettings
} from '../core/controlSettings';
import {
  GRAPHICS,
  GraphicsSettings,
  saveGraphicsSettings,
  resetGraphicsSettings,
  applyPreset,
  subscribeGraphicsSettings
} from '../core/graphicsSettings';

interface SettingsModalProps {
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
  terrainStats: { chunks: number; edits: number };
  currentWindTelemetry?: {
    speed: number;
    dirDeg: number;
    beaufort?: number;
    pointOfSail?: string;
  };
}

const getDirectionName = (deg: number): string => {
  const normalized = ((Math.round(deg) % 360) + 360) % 360;
  if (normalized >= 337.5 || normalized < 22.5) return 'Norte (N - Popa/0°)';
  if (normalized >= 22.5 && normalized < 67.5) return 'Nordeste (NE)';
  if (normalized >= 67.5 && normalized < 112.5) return 'Leste (L - Estibordo)';
  if (normalized >= 112.5 && normalized < 157.5) return 'Sudeste (SE)';
  if (normalized >= 157.5 && normalized < 202.5) return 'Sul (S - Proa)';
  if (normalized >= 202.5 && normalized < 247.5) return 'Sudoeste (SO)';
  if (normalized >= 247.5 && normalized < 292.5) return 'Oeste (O - Bombordo)';
  return 'Noroeste (NO)';
};

const getBeaufortData = (speed: number) => {
  if (speed < 0.5) return { bft: 0, label: 'Calmaria', color: '#90cdf4', desc: 'Mar espelhado, velas frouxas' };
  if (speed < 1.6) return { bft: 1, label: 'Aragem', color: '#63b3ed', desc: 'Pequenas ondulações, biruta mal se move' };
  if (speed < 3.4) return { bft: 2, label: 'Brisa Leve', color: '#4fd1c5', desc: 'Vento sentido no rosto, velame enfunando' };
  if (speed < 5.5) return { bft: 3, label: 'Brisa Fraca', color: '#48bb78', desc: 'Bandeiras tremulam, navegação agradável' };
  if (speed < 8.0) return { bft: 4, label: 'Brisa Moderada', color: '#38a169', desc: 'Vento ideal para navegar a toda vela' };
  if (speed < 10.8) return { bft: 5, label: 'Brisa Fresca', color: '#ecc94b', desc: 'Ondas com cristas brancas, navio aderna levemente' };
  if (speed < 13.9) return { bft: 6, label: 'Vento Fresco', color: '#dd6b20', desc: 'Velas rangem com força, borrifos no convés' };
  if (speed < 17.2) return { bft: 7, label: 'Vento Forte', color: '#e53e3e', desc: 'Mar encapelado, recomendado rizar as velas' };
  if (speed < 20.8) return { bft: 8, label: 'Ventania', color: '#c53030', desc: 'Ondas altas, risco de avaria no velame' };
  return { bft: 9, label: 'Temporal Violento', color: '#9b2c2c', desc: 'Condições extremas, perigo de naufrágio' };
};

const CARDINALS = [
  { label: 'N', deg: 0, full: 'Norte' },
  { label: 'NE', deg: 45, full: 'Nordeste' },
  { label: 'L', deg: 90, full: 'Leste' },
  { label: 'SE', deg: 135, full: 'Sudeste' },
  { label: 'S', deg: 180, full: 'Sul' },
  { label: 'SO', deg: 225, full: 'Sudoeste' },
  { label: 'O', deg: 270, full: 'Oeste' },
  { label: 'NO', deg: 315, full: 'Noroeste' }
];

const SPEED_PRESETS = [
  { label: '🧘 Calmaria', speed: 0.0, desc: '0 m/s' },
  { label: '⛵ Brisa Leve', speed: 4.0, desc: '4 m/s' },
  { label: '💨 Vento Ideal', speed: 8.0, desc: '8 m/s' },
  { label: '🌪️ Vento Forte', speed: 14.0, desc: '14 m/s' },
  { label: '⚡ Tempestade', speed: 20.0, desc: '20 m/s' }
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab,
  hour,
  autoTime,
  dayDuration,
  waveHeight,
  choppiness,
  foam,
  autoCamera,
  windSpeed,
  windDirDeg,
  windAuto,
  windGustiness = 0.5,
  onHourChange,
  onAutoTimeChange,
  onDayDurationChange,
  onWaveHeightChange,
  onChoppinessChange,
  onFoamChange,
  onAutoCameraChange,
  onWindSpeedChange,
  onWindDirChange,
  onWindAutoChange,
  onWindGustinessChange,
  onResetTerrainWorld,
  terrainStats,
  currentWindTelemetry
}) => {
  // Aba principal: 'controls' | 'graphics' | 'wind' | 'environment' | 'terrain'
  const [activeTab, setActiveTab] = useState<'controls' | 'graphics' | 'wind' | 'environment' | 'terrain'>(
    initialTab || 'controls'
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Sub-aba de controles: 'freeCam' (3ª pessoa / navio) | 'fpv' (1ª pessoa / convés)
  const [controlSubMode, setControlSubMode] = useState<'freeCam' | 'fpv'>('freeCam');

  // Cópia local reativa dos controles para sincronização com a UI
  const [settings, setSettings] = useState<AllControlSettings>(() => ({
    freeCam: {
      left: { ...CONTROLS.freeCam.left },
      right: { ...CONTROLS.freeCam.right }
    },
    fpv: {
      left: { ...CONTROLS.fpv.left },
      right: { ...CONTROLS.fpv.right },
      fov: CONTROLS.fpv.fov ?? 75
    }
  }));

  // Cópia local reativa dos ajustes gráficos
  const [graphics, setGraphics] = useState<GraphicsSettings>(() => ({ ...GRAPHICS }));

  // Notificação de salvar / redefinir
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    return subscribeControlSettings((newSettings) => {
      setSettings({
        freeCam: {
          left: { ...newSettings.freeCam.left },
          right: { ...newSettings.freeCam.right }
        },
        fpv: {
          left: { ...newSettings.fpv.left },
          right: { ...newSettings.fpv.right },
          fov: newSettings.fpv.fov ?? 75
        }
      });
    });
  }, []);

  useEffect(() => {
    return subscribeGraphicsSettings((newGraphics) => {
      setGraphics({ ...newGraphics });
    });
  }, []);

  const updateGraphicsSetting = (field: keyof GraphicsSettings, val: any) => {
    const updated: GraphicsSettings = {
      ...graphics,
      [field]: val,
      preset: 'custom'
    };
    setGraphics(updated);
    saveGraphicsSettings(updated);
  };

  // Fechar com tecla Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2000);
  };

  const updateSetting = (
    mode: 'freeCam' | 'fpv',
    stick: 'left' | 'right',
    field: 'deadzone' | 'sensX' | 'sensY' | 'invertX' | 'invertY',
    val: number | boolean
  ) => {
    const updated: AllControlSettings = {
      ...settings,
      [mode]: {
        ...settings[mode],
        [stick]: {
          ...settings[mode][stick],
          [field]: val
        }
      }
    };
    setSettings(updated);
    saveControlSettings(updated);
  };

  const handleResetControls = () => {
    const defaults = resetControlSettings();
    setSettings({
      freeCam: {
        left: { ...defaults.freeCam.left },
        right: { ...defaults.freeCam.right }
      },
      fpv: {
        left: { ...defaults.fpv.left },
        right: { ...defaults.fpv.right }
      }
    });
    showToast('Controles restaurados aos padrões!');
  };

  const curProfile = settings[controlSubMode];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-[580px] max-h-[88vh] rounded-2xl shadow-2xl flex flex-col text-[#f3eedd] overflow-hidden border-2 border-[#ffc247]"
        style={{
          background: 'radial-gradient(ellipse at top, #26170e 0%, #150a04 100%)',
          boxShadow: '0 20px 50px rgba(0,0,0,0.85), 0 0 25px rgba(255, 194, 71, 0.25)'
        }}
      >
        {/* Cabeçalho do Painel */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#ffc247]/25 bg-black/30">
          <div className="flex items-center gap-2">
            <span className="text-xl">⚙️</span>
            <div>
              <h2 className="text-base font-black tracking-wider text-[#ffd400] font-pirata uppercase">
                Ajustes & Configurações
              </h2>
              <p className="text-[10px] text-white/60 -mt-0.5">
                Personalize joysticks, sensibilidade e ambiente náutico
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-white/10 hover:bg-[#ffc247] hover:text-[#201109] text-white/80 font-black text-sm transition-colors cursor-pointer"
            title="Fechar (Esc)"
          >
            ✕
          </button>
        </div>

        {/* Abas Principais (Mobile-Friendly) */}
        <div className="flex border-b border-[#ffc247]/20 bg-black/20 p-1 gap-1">
          <button
            onClick={() => setActiveTab('controls')}
            className={`flex-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'controls'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🎮</span>
            <span>Controles</span>
          </button>
          <button
            onClick={() => setActiveTab('graphics')}
            className={`flex-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'graphics'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🖥️</span>
            <span>Gráficos</span>
          </button>
          <button
            onClick={() => setActiveTab('wind')}
            className={`flex-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'wind'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">💨</span>
            <span>Vento</span>
          </button>
          <button
            onClick={() => setActiveTab('environment')}
            className={`flex-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'environment'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🌊</span>
            <span>Mar & Céu</span>
          </button>
          <button
            onClick={() => setActiveTab('terrain')}
            className={`flex-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'terrain'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🗺️</span>
            <span>Ilhas</span>
          </button>
        </div>

        {/* Conteúdo com Rolagem Suave */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ========================================================================= */}
          {/* ABA: GRÁFICOS & QUALIDADE                                                 */}
          {/* ========================================================================= */}
          {activeTab === 'graphics' && (
            <div className="space-y-4">
              {/* Presets Rápidos */}
              <div className="p-4 rounded-xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-sm">
                <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                  <span className="text-lg">⚡</span>
                  <div>
                    <h3 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                      Presets de Qualidade Gráfica
                    </h3>
                    <p className="text-[10px] text-white/60">
                      Escolha um perfil predefinido ou personalize abaixo
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['low', 'medium', 'high', 'ultra'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => applyPreset(p)}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-all uppercase flex flex-col items-center gap-1 cursor-pointer ${
                        graphics.preset === p
                          ? 'bg-[#ffc247] text-[#231009] shadow-md scale-105'
                          : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
                      }`}
                    >
                      <span>
                        {p === 'low' ? '⚡ Baixo' : p === 'medium' ? '⚖️ Médio' : p === 'high' ? '💎 Alto' : '🚀 Ultra'}
                      </span>
                      <span className="text-[9px] opacity-75 font-normal">
                        {p === 'low' ? 'Desempenho' : p === 'medium' ? 'Equilibrado' : p === 'high' ? 'Qualidade' : 'Máximo'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Distância de Renderização */}
              <div className="p-4 rounded-xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-sm">
                <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                  <span className="text-lg">🔭</span>
                  <div>
                    <h3 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                      Distância de Renderização de Ilhas
                    </h3>
                    <p className="text-[10px] text-white/60">
                      Raio máximo de aparição de ilhas e terreno no horizonte
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-white/80 font-medium">Distância</span>
                    <span className="font-mono font-bold text-[#7fe3f0]">
                      {graphics.renderDistance} metros
                    </span>
                  </div>
                  <input
                    type="range"
                    min="400"
                    max="2000"
                    step="50"
                    value={graphics.renderDistance}
                    onChange={(e) => updateGraphicsSetting('renderDistance', parseInt(e.target.value, 10))}
                    className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                  />
                  <div className="flex justify-between text-[9px] text-white/40">
                    <span>400m (Leve)</span>
                    <span>1000m (Padrão)</span>
                    <span>2000m (Horizonte Extremo)</span>
                  </div>
                </div>
              </div>

              {/* Resolução de Renderização (Pixel Ratio) */}
              <div className="p-4 rounded-xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-sm">
                <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                  <span className="text-lg">📐</span>
                  <div>
                    <h3 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                      Resolução de Tela (Pixel Ratio)
                    </h3>
                    <p className="text-[10px] text-white/60">
                      Ajuste a escala de resolução interna do WebGL para ganho de FPS
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {[0.75, 1.0, 1.25, 1.5, 2.0].map((ratio) => (
                    <button
                      key={ratio}
                      onClick={() => updateGraphicsSetting('pixelRatio', ratio)}
                      className={`py-2 px-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        graphics.pixelRatio === ratio
                          ? 'bg-[#ffc247] text-[#231009] shadow-md'
                          : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
                      }`}
                    >
                      {ratio}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Qualidade de Ondas e Mar */}
              <div className="p-4 rounded-xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-sm">
                <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                  <span className="text-lg">🌊</span>
                  <div>
                    <h3 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                      Qualidade de Ondas & Espuma
                    </h3>
                    <p className="text-[10px] text-white/60">
                      Nível de detalhes hidrodinâmicos e rastros de espuma
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: 1, label: 'Baixa', desc: 'Ondas simples' },
                    { val: 2, label: 'Média', desc: 'Espuma padrão' },
                    { val: 3, label: 'Alta', desc: 'Hidrodinâmica rica' }
                  ].map((w) => (
                    <button
                      key={w.val}
                      onClick={() => updateGraphicsSetting('waveQuality', w.val)}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex flex-col items-center gap-0.5 cursor-pointer ${
                        graphics.waveQuality === w.val
                          ? 'bg-[#7fe3f0] text-[#092226] shadow-md scale-105'
                          : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
                      }`}
                    >
                      <span>{w.label}</span>
                      <span className="text-[9px] opacity-75 font-normal">{w.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles de Efeitos Visuais */}
              <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-3 shadow-sm">
                <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                  <span className="text-lg">✨</span>
                  <div>
                    <h3 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                      Efeitos Visuais & Pós-Processamento
                    </h3>
                    <p className="text-[10px] text-white/60">
                      Ative ou desative recursos visuais avançados
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <div>
                      <div className="font-medium text-white/90">Antialiasing (FXAA/WebGL)</div>
                      <div className="text-[10px] text-white/50">Suaviza bordas serrilhadas da geometria</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={graphics.antialias}
                      onChange={(e) => updateGraphicsSetting('antialias', e.target.checked)}
                      className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                    <div>
                      <div className="font-medium text-white/90">Nuvens Volumétricas & Céu Dinâmico</div>
                      <div className="text-[10px] text-white/50">Céu procedural e nuvens no horizonte</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={graphics.cloudsAndSky}
                      onChange={(e) => updateGraphicsSetting('cloudsAndSky', e.target.checked)}
                      className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                    <div>
                      <div className="font-medium text-white/90">Efeito Lens Flare (Brilho Solar)</div>
                      <div className="text-[10px] text-white/50">Reflexos ópticos ao olhar para o sol</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={graphics.lensFlare}
                      onChange={(e) => updateGraphicsSetting('lensFlare', e.target.checked)}
                      className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                    <div>
                      <div className="font-medium text-white/90 text-[#ffd400]">Monitor de Desempenho (FPS, CPU, GPU, RAM)</div>
                      <div className="text-[10px] text-white/50">Exibe overlay em tempo real com métricas do sistema</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={!!graphics.showPerfMonitor}
                      onChange={(e) => updateGraphicsSetting('showPerfMonitor', e.target.checked)}
                      className="w-4 h-4 rounded accent-[#ffd400] cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Botão de Restaurar Padrões */}
              <div className="flex justify-end pt-2">
                <button
                  onClick={() => {
                    resetGraphicsSettings();
                    showToast('Configurações gráficas restauradas!');
                  }}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-white/80 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>🔄</span> Restaurar Padrões Gráficos
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ABA: CONTROLES & JOYSTICKS (DESTAQUE DA SOLICITAÇÃO)                      */}
          {/* ========================================================================= */}
          {activeTab === 'controls' && (
            <div className="space-y-4">
              {/* Seletor de Modo: Câmera Livre vs FPV */}
              <div className="bg-black/40 p-1.5 rounded-xl border border-white/10 flex gap-1.5">
                <button
                  onClick={() => setControlSubMode('freeCam')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    controlSubMode === 'freeCam'
                      ? 'bg-gradient-to-r from-[#d9954f] to-[#ffc247] text-[#231009] shadow-md'
                      : 'text-white/75 hover:bg-white/5'
                  }`}
                >
                  <span className="text-base">⛵</span>
                  <div className="text-left">
                    <div className="leading-tight font-black">Câmera Livre</div>
                    <div className="text-[9px] opacity-75">3ª Pessoa / Navio</div>
                  </div>
                </button>
                <button
                  onClick={() => setControlSubMode('fpv')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    controlSubMode === 'fpv'
                      ? 'bg-gradient-to-r from-[#d9954f] to-[#ffc247] text-[#231009] shadow-md'
                      : 'text-white/75 hover:bg-white/5'
                  }`}
                >
                  <span className="text-base">🚶</span>
                  <div className="text-left">
                    <div className="leading-tight font-black">Primeira Pessoa</div>
                    <div className="text-[9px] opacity-75">Modo Jogador (FPV)</div>
                  </div>
                </button>
              </div>

              {/* Descrição do modo selecionado */}
              <div className="text-[11px] text-[#ffd400]/80 bg-[#ffd400]/10 px-3 py-1.5 rounded-lg border border-[#ffd400]/20 flex items-center justify-between">
                <span>
                  {controlSubMode === 'freeCam'
                    ? 'Ajustando analógicos para navegação do navio e órbita livre.'
                    : 'Ajustando analógicos para passos do jogador e rotação da visão.'}
                </span>
                <span className="text-[10px] font-bold text-white/50 uppercase">
                  Salva auto
                </span>
              </div>

              {/* Grid dos dois Joysticks: Esquerdo e Direito */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* --------------------------------------------------------------- */}
                {/* JOYSTICK ESQUERDO (Movimento / Leme & Velas)                   */}
                {/* --------------------------------------------------------------- */}
                <div className="p-3.5 rounded-xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">🕹️</span>
                    <div>
                      <h3 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                        Joystick Esquerdo
                      </h3>
                      <p className="text-[10px] text-white/60">
                        {controlSubMode === 'freeCam' ? 'Leme & Velas do Barco' : 'Andar & Deslocamento'}
                      </p>
                    </div>
                  </div>

                  {/* Zona Morta (Deadzone) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">Zona Morta</span>
                      <span className="font-mono font-bold text-[#ffd400]">
                        {Math.round(curProfile.left.deadzone * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.01"
                      max="0.25"
                      step="0.01"
                      value={curProfile.left.deadzone}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'left', 'deadzone', parseFloat(e.target.value))
                      }
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>1% Preciso</span>
                      <span>25% Firme</span>
                    </div>
                  </div>

                  {/* Sensibilidade Horizontal (Sens X) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">Sensibilidade Horizontal</span>
                      <span className="font-mono font-bold text-[#ffd400]">
                        {curProfile.left.sensX.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="3.0"
                      step="0.05"
                      value={curProfile.left.sensX}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'left', 'sensX', parseFloat(e.target.value))
                      }
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>0.2x Suave</span>
                      <span>3.0x Ágil</span>
                    </div>
                  </div>

                  {/* Sensibilidade Vertical (Sens Y) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">Sensibilidade Vertical</span>
                      <span className="font-mono font-bold text-[#ffd400]">
                        {curProfile.left.sensY.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="3.0"
                      step="0.05"
                      value={curProfile.left.sensY}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'left', 'sensY', parseFloat(e.target.value))
                      }
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>0.2x Suave</span>
                       <span>3.0x Ágil</span>
                    </div>
                  </div>

                  {/* Inverter Eixo X (Leme / Horizontal) */}
                  <label className="flex items-center justify-between text-xs cursor-pointer pt-1 border-t border-white/10">
                    <span className="text-white/80">
                      {controlSubMode === 'freeCam' ? 'Inverter Leme (Eixo X)' : 'Inverter Eixo X (Passos)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={!!curProfile.left.invertX}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'left', 'invertX', e.target.checked)
                      }
                      className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                    />
                  </label>
                </div>

                {/* --------------------------------------------------------------- */}
                {/* JOYSTICK DIREITO (Câmera / Olhar / Órbita)                     */}
                {/* --------------------------------------------------------------- */}
                <div className="p-3.5 rounded-xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">🔭</span>
                    <div>
                      <h3 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                        Joystick Direito
                      </h3>
                      <p className="text-[10px] text-white/60">
                        {controlSubMode === 'freeCam' ? 'Órbita da Câmera' : 'Olhar & Visão do Jogador'}
                      </p>
                    </div>
                  </div>

                  {/* Zona Morta (Deadzone) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">Zona Morta</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">
                        {Math.round(curProfile.right.deadzone * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.01"
                      max="0.25"
                      step="0.01"
                      value={curProfile.right.deadzone}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'right', 'deadzone', parseFloat(e.target.value))
                      }
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>1% Preciso</span>
                      <span>25% Firme</span>
                    </div>
                  </div>

                  {/* Sensibilidade Horizontal (Sens X) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">Sensibilidade Horizontal</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">
                        {curProfile.right.sensX.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="3.0"
                      step="0.05"
                      value={curProfile.right.sensX}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'right', 'sensX', parseFloat(e.target.value))
                      }
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>0.2x Lento</span>
                      <span>3.0x Rápido</span>
                    </div>
                  </div>

                  {/* Sensibilidade Vertical (Sens Y) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">Sensibilidade Vertical</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">
                        {curProfile.right.sensY.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="3.0"
                      step="0.05"
                      value={curProfile.right.sensY}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'right', 'sensY', parseFloat(e.target.value))
                      }
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>0.2x Lento</span>
                      <span>3.0x Rápido</span>
                    </div>
                  </div>

                  {/* Inverter Eixo Y */}
                  <label className="flex items-center justify-between text-xs cursor-pointer pt-1 border-t border-white/10">
                    <span className="text-white/80">Inverter Eixo Y</span>
                    <input
                      type="checkbox"
                      checked={!!curProfile.right.invertY}
                      onChange={(e) =>
                        updateSetting(controlSubMode, 'right', 'invertY', e.target.checked)
                      }
                      className="w-4 h-4 rounded accent-[#7fe3f0] cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Slider de FOV da Câmera FPV (Exclusivo para modo Primeira Pessoa) */}
              {controlSubMode === 'fpv' && (
                <div className="p-4 rounded-xl bg-black/40 border border-[#7fe3f0]/30 flex flex-col gap-3 shadow-sm">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">👁️</span>
                    <div>
                      <h3 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                        Campo de Visão (FOV) em Primeira Pessoa
                      </h3>
                      <p className="text-[10px] text-white/60">
                        Regule a abertura visual ao explorar o convés (50° a 110°)
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80 font-medium">FOV (Graus)</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">
                        {Math.round(settings.fpv.fov ?? 75)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min="50"
                      max="110"
                      step="1"
                      value={settings.fpv.fov ?? 75}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        const updated: AllControlSettings = {
                          ...settings,
                          fpv: {
                            ...settings.fpv,
                            fov: val
                          }
                        };
                        setSettings(updated);
                        saveControlSettings(updated);
                      }}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>50° (Zoom / Fechado)</span>
                      <span>75° (Padrão)</span>
                      <span>110° (Panorâmico)</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Botão de Restaurar Padrões */}
              <div className="flex justify-end pt-2">
                <button
                  onClick={handleResetControls}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-white/80 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>🔄</span> Restaurar Padrões de Controle
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ABA: CONTROLE DO VENTO (FORÇA E DIREÇÃO)                                  */}
          {/* ========================================================================= */}
          {activeTab === 'wind' && (
            <div className="space-y-3.5 text-xs">
              {/* Telemetria e Ponto de Vela em Tempo Real */}
              <div className="p-3 rounded-xl bg-black/45 border border-[#ffc247]/30 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🌬️</span>
                  <div>
                    <div className="font-black text-xs text-[#ffd400] uppercase tracking-wide">
                      Vento & Correntes Náuticas
                    </div>
                    <div className="text-[10px] text-white/60">
                      {currentWindTelemetry?.pointOfSail ? (
                        <span>Ponto de Vela: <b className="text-[#38ef7d]">{currentWindTelemetry.pointOfSail}</b></span>
                      ) : (
                        'Influencia velocidade das velas, inclinação do casco e mar'
                      )}
                    </div>
                  </div>
                </div>

                {/* Badge Beaufort */}
                {(() => {
                  const bftInfo = getBeaufortData(windSpeed);
                  return (
                    <div
                      className="px-2.5 py-1 rounded-lg text-[10px] font-black border uppercase tracking-wider flex items-center gap-1.5"
                      style={{
                        backgroundColor: `${bftInfo.color}22`,
                        borderColor: `${bftInfo.color}66`,
                        color: bftInfo.color
                      }}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: bftInfo.color }} />
                      <span>{bftInfo.label} (F{bftInfo.bft})</span>
                    </div>
                  );
                })()}
              </div>

              {/* CARD 1: FORÇA DO VENTO (VELOCIDADE) */}
              <div className="p-3.5 rounded-xl bg-black/40 border border-[#ffc247]/25 space-y-3 shadow-sm">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">💨</span>
                    <div>
                      <h3 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                        Força do Vento (Velocidade)
                      </h3>
                      <p className="text-[10px] text-white/60">
                        {getBeaufortData(windSpeed).desc}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-sm font-black text-[#ffd400]">
                      {windSpeed.toFixed(1)} <span className="text-[10px] text-white/70">m/s</span>
                    </span>
                    <span className="text-[10px] text-white/50 block font-mono">
                      ~{(windSpeed * 1.94384).toFixed(1)} nós
                    </span>
                  </div>
                </div>

                {/* Slider de Força */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-white/70">Intensidade Base</span>
                    <span className="font-bold text-[#ffc247]">{windSpeed.toFixed(1)} / 22.0 m/s</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="22"
                    step="0.5"
                    value={windSpeed}
                    onChange={(e) => onWindSpeedChange(parseFloat(e.target.value))}
                    className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                  />
                  <div className="flex justify-between text-[9px] text-white/40">
                    <span>0 m/s (Calmaria)</span>
                    <span>8 m/s (Brisa Moderada)</span>
                    <span>22 m/s (Temporal)</span>
                  </div>
                </div>

                {/* Presets Rápidos de Força */}
                <div className="pt-1">
                  <div className="text-[10px] font-bold text-white/60 mb-1.5 uppercase tracking-wide">
                    Predefinições de Intensidade:
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {SPEED_PRESETS.map((preset) => {
                      const active = Math.abs(windSpeed - preset.speed) < 0.3;
                      return (
                        <button
                          key={preset.speed}
                          onClick={() => onWindSpeedChange(preset.speed)}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer text-center border ${
                            active
                              ? 'bg-[#ffc247] text-[#231009] border-[#ffc247] font-black shadow'
                              : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                          }`}
                        >
                          <div className="leading-tight">{preset.label}</div>
                          <div className="text-[8px] opacity-70 mt-0.5">{preset.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* CARD 2: DIREÇÃO DO VENTO */}
              <div className="p-3.5 rounded-xl bg-black/40 border border-[#7fe3f0]/25 space-y-3 shadow-sm">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">🧭</span>
                    <div>
                      <h3 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                        Direção do Vento
                      </h3>
                      <p className="text-[10px] text-white/60">
                        Rumo para onde a massa de ar sopra
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-sm font-black text-[#7fe3f0]">
                      {Math.round(windDirDeg)}°
                    </span>
                    <span className="text-[10px] text-white/70 block">
                      {getDirectionName(windDirDeg)}
                    </span>
                  </div>
                </div>

                {/* Rosa dos Ventos Interativa */}
                <div className="flex items-center justify-center py-2">
                  <div
                    className="relative w-32 h-32 rounded-full border-2 border-[#7fe3f0]/40 bg-black/50 shadow-inner flex items-center justify-center cursor-pointer select-none group hover:border-[#7fe3f0] transition-colors"
                    title="Clique em qualquer ponto do mostrador para definir a direção do vento"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const cx = rect.left + rect.width / 2;
                      const cy = rect.top + rect.height / 2;
                      const dx = e.clientX - cx;
                      const dy = e.clientY - cy;
                      let deg = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
                      if (deg < 0) deg += 360;
                      onWindDirChange(deg);
                    }}
                  >
                    {/* Linhas de referência */}
                    <div className="absolute inset-x-2 top-1/2 h-[1px] bg-white/10 pointer-events-none" />
                    <div className="absolute inset-y-2 left-1/2 w-[1px] bg-white/10 pointer-events-none" />

                    {/* Marcadores Cardinais */}
                    <span className="absolute top-1 text-[10px] font-black text-[#ffc247] pointer-events-none">N</span>
                    <span className="absolute bottom-1 text-[10px] font-bold text-white/50 pointer-events-none">S</span>
                    <span className="absolute right-1.5 text-[10px] font-bold text-white/50 pointer-events-none">L</span>
                    <span className="absolute left-1.5 text-[10px] font-bold text-white/50 pointer-events-none">O</span>

                    {/* Círculo Interno */}
                    <div className="w-16 h-16 rounded-full border border-white/10 flex items-center justify-center">
                      <span className="text-base opacity-40">⛵</span>
                    </div>

                    {/* Agulha Rotacionável */}
                    <div
                      className="absolute inset-0 flex items-center justify-center pointer-events-none transition-transform duration-100 ease-out"
                      style={{ transform: `rotate(${windDirDeg}deg)` }}
                    >
                      <div className="relative w-full h-full flex flex-col items-center">
                        <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-b-[14px] border-b-[#7fe3f0] filter drop-shadow-[0_0_6px_rgba(127,227,240,0.8)] mt-2" />
                        <div className="w-[3px] h-10 bg-gradient-to-b from-[#7fe3f0] to-transparent rounded-full" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slider de Direção (0° a 359°) */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-white/70">Ajuste Angular Fino</span>
                    <span className="font-mono font-bold text-[#7fe3f0]">{Math.round(windDirDeg)}°</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="359"
                    step="1"
                    value={Math.round(windDirDeg)}
                    onChange={(e) => onWindDirChange(parseFloat(e.target.value))}
                    className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                  />
                  <div className="flex justify-between text-[9px] text-white/40 font-mono">
                    <span>0° (Norte)</span>
                    <span>90° (Leste)</span>
                    <span>180° (Sul)</span>
                    <span>270° (Oeste)</span>
                  </div>
                </div>

                {/* Botões Rápidos dos 8 Pontos Cardinais */}
                <div className="pt-1">
                  <div className="text-[10px] font-bold text-white/60 mb-1.5 uppercase tracking-wide">
                    Pontos Cardinais Rápidos:
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1">
                    {CARDINALS.map((cardinal) => {
                      const active = Math.abs((((windDirDeg - cardinal.deg) % 360) + 360) % 360) < 15;
                      return (
                        <button
                          key={cardinal.deg}
                          onClick={() => onWindDirChange(cardinal.deg)}
                          className={`py-1.5 px-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer text-center border ${
                            active
                              ? 'bg-[#7fe3f0] text-[#112328] border-[#7fe3f0] font-black shadow'
                              : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                          }`}
                          title={`${cardinal.full} (${cardinal.deg}°)`}
                        >
                          <div className="font-black">{cardinal.label}</div>
                          <div className="text-[8px] opacity-70">{cardinal.deg}°</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* CARD 3: COMPORTAMENTO AVANÇADO (RAJADAS & DINÂMICA) */}
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3 shadow-sm">
                <div className="font-bold text-white/90 text-xs flex items-center justify-between border-b border-white/10 pb-2">
                  <span>🌊 Comportamento das Rajadas & Dinâmica</span>
                  <span className="text-[10px] text-white/50">Física Náutica</span>
                </div>

                {/* Variação Automática */}
                <label className="flex items-center justify-between cursor-pointer pt-0.5">
                  <div>
                    <div className="font-bold text-white/90">Variação Automática Contínua</div>
                    <div className="text-[10px] text-white/50">
                      Vento oscila e vira naturalmente com o tempo (correntes oceânicas)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={windAuto}
                    onChange={(e) => onWindAutoChange(e.target.checked)}
                    className="accent-[#ffc247] w-4 h-4 cursor-pointer"
                  />
                </label>

                {/* Slider de Rajadas (Gustiness) */}
                {onWindGustinessChange && (
                  <div className="space-y-1 pt-2 border-t border-white/10">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-white/80">Intensidade das Rajadas (Turbulência)</span>
                      <span className="font-mono font-bold text-[#ffd400]">
                        {Math.round(windGustiness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={windGustiness}
                      onChange={(e) => onWindGustinessChange(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                    />
                    <div className="flex justify-between text-[9px] text-white/40">
                      <span>0% Vento Constante</span>
                      <span>100% Rajadas Fortes (Cat's Paws)</span>
                    </div>
                  </div>
                )}

                {/* Botão de Restaurar Vento Padrão */}
                <div className="flex justify-end pt-2 border-t border-white/10">
                  <button
                    onClick={() => {
                      onWindSpeedChange(8.0);
                      onWindDirChange(0);
                      onWindAutoChange(false);
                      if (onWindGustinessChange) onWindGustinessChange(0.5);
                    }}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-white/80 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <span>🔄</span> Restaurar Vento Padrão (8 m/s, 0°)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ABA: AMBIENTE & MAR (AJUSTES DE ONDAS E TEMPO)                            */}
          {/* ========================================================================= */}
          {activeTab === 'environment' && (
            <div className="space-y-3.5 text-xs">
              {/* Resumo Rápido de Vento no Ambiente */}
              <div className="p-3.5 rounded-xl bg-black/40 border border-[#ffc247]/25 space-y-3">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">💨</span>
                    <span className="font-bold text-[#ffd400]">Vento & Correntes</span>
                  </div>
                  <button
                    onClick={() => setActiveTab('wind')}
                    className="text-[10px] font-bold text-[#ffd400] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    Rosa dos Ventos Completa ➔
                  </button>
                </div>

                <div className="flex justify-between items-center text-xs">
                  <span className="text-white/80">Força do Vento:</span>
                  <span className="font-mono font-bold text-[#ffd400]">{windSpeed.toFixed(1)} m/s (~{(windSpeed * 1.94).toFixed(1)} kn)</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="22"
                  step="0.5"
                  value={windSpeed}
                  onChange={(e) => onWindSpeedChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                />

                <div className="flex justify-between items-center text-xs pt-1 border-t border-white/10">
                  <span className="text-white/80">Direção do Vento:</span>
                  <span className="font-mono font-bold text-[#7fe3f0]">{Math.round(windDirDeg)}° • {getDirectionName(windDirDeg)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="359"
                  step="1"
                  value={Math.round(windDirDeg)}
                  onChange={(e) => onWindDirChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                />
              </div>
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-[#ffd400]">Hora do Dia:</span>
                  <span className="font-mono text-sm font-bold">
                    {Math.floor(hour).toString().padStart(2, '0')}:
                    {Math.floor((hour % 1) * 60).toString().padStart(2, '0')}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="24"
                  step="0.05"
                  value={hour}
                  onChange={(e) => onHourChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                />
                <label className="flex items-center gap-2 font-bold cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={autoTime}
                    onChange={(e) => onAutoTimeChange(e.target.checked)}
                    className="accent-[#ffc247] w-4 h-4"
                  />
                  <span>Ciclo dia/noite automático</span>
                </label>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-[#ffd400]">Duração do Dia:</span>
                  <span className="font-mono font-bold">{dayDuration} segundos</span>
                </div>
                <input
                  type="range"
                  min="30"
                  max="400"
                  step="5"
                  value={dayDuration}
                  onChange={(e) => onDayDurationChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-[#ffd400]">Altura das Ondas:</span>
                  <span className="font-mono font-bold">{waveHeight.toFixed(2)} m</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="2.5"
                  step="0.05"
                  value={waveHeight}
                  onChange={(e) => onWaveHeightChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                />

                <div className="flex justify-between items-center pt-2 border-t border-white/10">
                  <span className="font-bold text-[#ffd400]">Agitação (Choppiness):</span>
                  <span className="font-mono font-bold">{choppiness.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.2"
                  step="0.05"
                  value={choppiness}
                  onChange={(e) => onChoppinessChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                />

                <div className="flex justify-between items-center pt-2 border-t border-white/10">
                  <span className="font-bold text-[#ffd400]">Densidade da Espuma:</span>
                  <span className="font-mono font-bold">{foam.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.8"
                  step="0.05"
                  value={foam}
                  onChange={(e) => onFoamChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                />
              </div>

              <div className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                <span className="font-bold">Câmera Orbital Automática:</span>
                <input
                  type="checkbox"
                  checked={autoCamera}
                  onChange={(e) => onAutoCameraChange(e.target.checked)}
                  className="accent-[#ffc247] w-4 h-4 cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* ABA: ARQUIPÉLAGO & TERRENO                                                */}
          {/* ========================================================================= */}
          {activeTab === 'terrain' && (
            <div className="space-y-3.5 text-xs">
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2.5">
                <div className="font-black text-sm text-[#ffd400] uppercase">
                  Estatísticas do Mundo Procedural
                </div>
                <div className="flex justify-between py-1 border-b border-white/10">
                  <span className="text-white/70">Chunks Ativos ao Redor:</span>
                  <span className="font-mono font-bold text-white">{terrainStats.chunks}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/10">
                  <span className="text-white/70">Deformações de Terreno:</span>
                  <span className="font-mono font-bold text-white">{terrainStats.edits}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-white/70">Resolução do Heightmap:</span>
                  <span className="text-[#38ef7d] font-bold">256x256 GPU Shader</span>
                </div>
              </div>

              <button
                onClick={() => {
                  onResetTerrainWorld();
                  showToast('Novo mundo procedural gerado!');
                }}
                className="w-full py-2.5 bg-[#d9954f] hover:bg-[#ffc247] text-[#231009] font-black rounded-xl transition-all shadow-lg active:scale-98 cursor-pointer text-xs uppercase tracking-wider flex items-center justify-center gap-2"
              >
                <span>🏝️</span> Gerar Novo Arquipélago
              </button>
            </div>
          )}
        </div>

        {/* Toast Notificação de Salvo */}
        {toastMessage && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-[#ffd400] text-[#231009] font-black text-xs shadow-xl animate-in fade-in slide-in-from-bottom-2 duration-150 flex items-center gap-1.5">
            <span>✓</span> {toastMessage}
          </div>
        )}

        {/* Rodapé do Modal */}
        <div className="px-4 py-2.5 bg-black/40 border-t border-white/10 flex items-center justify-between text-[11px] text-white/60">
          <span>Pressione <b>Esc</b> para fechar</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#ffc247] hover:bg-[#ffe066] text-[#231009] font-black text-xs transition-colors cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};

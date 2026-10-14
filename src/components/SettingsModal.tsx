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
  const [activeTab, setActiveTab] = useState<'controls' | 'graphics' | 'wind' | 'environment' | 'terrain'>(
    initialTab || 'controls'
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const [controlSubMode, setControlSubMode] = useState<'freeCam' | 'fpv'>('freeCam');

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

  const [graphics, setGraphics] = useState<GraphicsSettings>(() => ({ ...GRAPHICS }));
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
      className="fixed inset-0 z-50 bg-black/50 select-none animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Right-Side Sliding Drawer */}
      <div
        className="absolute inset-y-0 right-0 w-full max-w-[680px] shadow-2xl flex flex-col md:flex-row text-[#f3eedd] overflow-hidden border-l-2 border-[#ffc247]/50 animate-in slide-in-from-right duration-300"
        style={{
          background: 'radial-gradient(ellipse at top right, #26170e 0%, #150a04 100%)',
          boxShadow: '-20px 0 50px rgba(0,0,0,0.85), 0 0 30px rgba(255, 194, 71, 0.2)'
        }}
      >
        {/* Left Vertical Sidebar (Desktop) / Horizontal Top Bar (Mobile) */}
        <div className="w-full md:w-52 bg-black/50 border-b md:border-b-0 md:border-r border-[#ffc247]/20 flex flex-col justify-between shrink-0">
          <div>
            {/* Header / Brand */}
            <div className="p-4 border-b border-[#ffc247]/20 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">⚙️</span>
                <div>
                  <h2 className="text-sm font-black tracking-wider text-[#ffd400] font-pirata uppercase">
                    Ajustes
                  </h2>
                  <p className="text-[9px] text-white/50 -mt-0.5">Tempo Real</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="md:hidden w-7 h-7 rounded-full flex items-center justify-center bg-white/10 hover:bg-[#ffc247] hover:text-[#201109] text-white/80 font-black text-xs transition-colors cursor-pointer"
                title="Fechar"
              >
                ✕
              </button>
            </div>

            {/* Vertical Tabs */}
            <div className="flex md:flex-col p-2 gap-1.5 overflow-x-auto md:overflow-visible">
              {[
                { id: 'controls', label: 'Controles', icon: '🎮' },
                { id: 'graphics', label: 'Gráficos', icon: '🖥️' },
                { id: 'wind', label: 'Vento', icon: '💨' },
                { id: 'environment', label: 'Mar & Céu', icon: '🌊' },
                { id: 'terrain', label: 'Ilhas', icon: '🗺️' }
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex-1 md:flex-none py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer text-left ${
                      isActive
                        ? 'bg-gradient-to-r from-[#ffc247] to-[#e0a838] text-[#231009] shadow-lg font-black scale-[1.02]'
                        : 'text-white/75 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="text-base">{tab.icon}</span>
                    <span className="hidden md:inline truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Footer Action */}
          <div className="hidden md:block p-3 border-t border-white/10 text-center">
            <button
              onClick={onClose}
              className="w-full py-2 rounded-xl bg-white/10 hover:bg-[#ffc247] hover:text-[#231009] text-white/90 font-bold text-xs transition-all cursor-pointer shadow"
            >
              Concluir & Voltar (Esc)
            </button>
          </div>
        </div>

        {/* Right Main Content Area */}
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {/* Top Header Bar for Content */}
          <div className="hidden md:flex items-center justify-between px-6 py-4 border-b border-[#ffc247]/20 bg-black/20 shrink-0">
            <div>
              <h3 className="text-base font-black text-[#ffd400] uppercase tracking-wide flex items-center gap-2">
                {activeTab === 'controls' && '🎮 Controles & Joysticks'}
                {activeTab === 'graphics' && '🖥️ Qualidade Gráfica & Desempenho'}
                {activeTab === 'wind' && '💨 Controle de Vento & Correntes'}
                {activeTab === 'environment' && '🌊 Ambiente Náutico & Céu'}
                {activeTab === 'terrain' && '🗺️ Arquipélago & Geração de Ilhas'}
              </h3>
              <p className="text-[11px] text-white/60">
                {activeTab === 'controls' && 'Ajuste zonas mortas, sensibilidade e comportamento dos analógicos em tempo real.'}
                {activeTab === 'graphics' && 'Selecione presets de desempenho, distância de renderização e efeitos visuais.'}
                {activeTab === 'wind' && 'Configure força, direção exata e turbulência do vento na simulação.'}
                {activeTab === 'environment' && 'Controle hora do dia, ciclo automático, ondulações e câmera orbital.'}
                {activeTab === 'terrain' && 'Monitore o mundo procedural e regenere ilhas sob demanda.'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-[#ffc247] hover:text-[#201109] text-white font-black text-sm transition-colors cursor-pointer shadow"
              title="Fechar (Esc)"
            >
              ✕
            </button>
          </div>

          {/* Scrollable Settings Content (Instant Real-time Updates) */}
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
            {/* ========================================================================= */}
            {/* ABA: GRÁFICOS                                                             */}
            {/* ========================================================================= */}
            {activeTab === 'graphics' && (
              <div className="space-y-4">
                {/* Presets */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">⚡</span>
                    <div>
                      <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                        Presets de Qualidade
                      </h4>
                      <p className="text-[10px] text-white/60">Aplica instantaneamente o perfil gráfico ideal</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['low', 'medium', 'high', 'ultra'] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => applyPreset(p)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold transition-all uppercase flex flex-col items-center gap-1 cursor-pointer ${
                          graphics.preset === p
                            ? 'bg-[#ffc247] text-[#231009] shadow-lg scale-105 font-black'
                            : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
                        }`}
                      >
                        <span>
                          {p === 'low' ? '⚡ Baixo' : p === 'medium' ? '⚖️ Médio' : p === 'high' ? '💎 Alto' : '🚀 Ultra'}
                        </span>
                        <span className="text-[9px] opacity-75 font-normal">
                          {p === 'low' ? 'FPS Máximo' : p === 'medium' ? 'Equilibrado' : p === 'high' ? 'Visual Rico' : 'Máximo'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Render Distance */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-md">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🔭</span>
                      <h4 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                        Distância de Renderização de Ilhas
                      </h4>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#7fe3f0]">
                      {graphics.renderDistance}m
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
                    <span>2000m (Horizonte)</span>
                  </div>
                </div>

                {/* Pixel Ratio */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">📐</span>
                    <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                      Resolução Interna (Pixel Ratio)
                    </h4>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0.75, 1.0, 1.25, 1.5, 2.0].map((ratio) => (
                      <button
                        key={ratio}
                        onClick={() => updateGraphicsSetting('pixelRatio', ratio)}
                        className={`py-2 px-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          graphics.pixelRatio === ratio
                            ? 'bg-[#ffc247] text-[#231009] shadow-md font-black'
                            : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
                        }`}
                      >
                        {ratio}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Wave Quality */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-md">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">🌊</span>
                    <h4 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                      Qualidade de Ondas & Hidrodinâmica
                    </h4>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { val: 1, label: 'Baixa', desc: 'Simples' },
                      { val: 2, label: 'Média', desc: 'Padrão' },
                      { val: 3, label: 'Alta', desc: 'Detalhada' }
                    ].map((w) => (
                      <button
                        key={w.val}
                        onClick={() => updateGraphicsSetting('waveQuality', w.val)}
                        className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex flex-col items-center gap-0.5 cursor-pointer ${
                          graphics.waveQuality === w.val
                            ? 'bg-[#7fe3f0] text-[#092226] shadow-md scale-105 font-black'
                            : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
                        }`}
                      >
                        <span>{w.label}</span>
                        <span className="text-[9px] opacity-75 font-normal">{w.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Visual Effects Toggles */}
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-col gap-3 shadow-md">
                  <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                    <span className="text-lg">✨</span>
                    <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                      Efeitos Visuais & Monitor
                    </h4>
                  </div>
                  <div className="space-y-3">
                    <label className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="font-medium text-white/90">Antialiasing (FXAA)</span>
                      <input
                        type="checkbox"
                        checked={graphics.antialias}
                        onChange={(e) => updateGraphicsSetting('antialias', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                      <span className="font-medium text-white/90">Nuvens Volumétricas & Céu</span>
                      <input
                        type="checkbox"
                        checked={graphics.cloudsAndSky}
                        onChange={(e) => updateGraphicsSetting('cloudsAndSky', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                      <span className="font-medium text-white/90">Lens Flare (Brilho Solar)</span>
                      <input
                        type="checkbox"
                        checked={graphics.lensFlare}
                        onChange={(e) => updateGraphicsSetting('lensFlare', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                      <span className="font-medium text-white/90">Sombras de Contato</span>
                      <input
                        type="checkbox"
                        checked={graphics.contactShadows}
                        onChange={(e) => updateGraphicsSetting('contactShadows', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                      <span className="font-medium text-[#ffd400]">Monitor de Desempenho (FPS / FPS Overlay)</span>
                      <input
                        type="checkbox"
                        checked={!!graphics.showPerfMonitor}
                        onChange={(e) => updateGraphicsSetting('showPerfMonitor', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#ffd400] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">Qualidade das Sombras</h4>
                        <span className="text-[10px] text-white/70">{graphics.shadowQuality.toUpperCase()}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        {(['low', 'medium', 'high'] as const).map(q => (
                            <button
                                key={q}
                                onClick={() => updateGraphicsSetting('shadowQuality', q)}
                                className={`py-1.5 px-2 rounded-xl text-[10px] font-bold ${graphics.shadowQuality === q ? 'bg-[#ffc247] text-black' : 'bg-white/10'}`}
                            >
                                {q.toUpperCase()}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    onClick={() => {
                      resetGraphicsSettings();
                      showToast('Gráficos restaurados!');
                    }}
                    className="px-3 py-1.5 text-xs font-bold rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-white/80 transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <span>🔄</span> Restaurar Padrões Gráficos
                  </button>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* ABA: CONTROLES                                                            */}
            {/* ========================================================================= */}
            {activeTab === 'controls' && (
              <div className="space-y-4">
                {/* Submode Switcher */}
                <div className="bg-black/40 p-1.5 rounded-2xl border border-white/10 flex gap-1.5">
                  <button
                    onClick={() => setControlSubMode('freeCam')}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      controlSubMode === 'freeCam'
                        ? 'bg-gradient-to-r from-[#d9954f] to-[#ffc247] text-[#231009] shadow-md font-black'
                        : 'text-white/75 hover:bg-white/5'
                    }`}
                  >
                    <span>⛵</span>
                    <span>Câmera Livre (Navio)</span>
                  </button>
                  <button
                    onClick={() => setControlSubMode('fpv')}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      controlSubMode === 'fpv'
                        ? 'bg-gradient-to-r from-[#d9954f] to-[#ffc247] text-[#231009] shadow-md font-black'
                        : 'text-white/75 hover:bg-white/5'
                    }`}
                  >
                    <span>🚶</span>
                    <span>Primeira Pessoa (Convés)</span>
                  </button>
                </div>

                {/* Joysticks Grid */}
                <div className="grid grid-cols-1 gap-4">
                  {/* Left Joystick */}
                  <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 space-y-3 shadow-md">
                    <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                      <span className="text-lg">🕹️</span>
                      <div>
                        <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                          Joystick Esquerdo ({controlSubMode === 'freeCam' ? 'Leme & Velas' : 'Movimento'})
                        </h4>
                        <p className="text-[10px] text-white/60">Ajuste sensibilidade e zona morta</p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-white/80">Zona Morta</span>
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
                        onChange={(e) => updateSetting(controlSubMode, 'left', 'deadzone', parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-white/80">Sensibilidade X</span>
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
                        onChange={(e) => updateSetting(controlSubMode, 'left', 'sensX', parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-white/80">Sensibilidade Y</span>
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
                        onChange={(e) => updateSetting(controlSubMode, 'left', 'sensY', parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                      />
                    </div>

                    <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                      <span className="text-white/80">Inverter Eixo X</span>
                      <input
                        type="checkbox"
                        checked={!!curProfile.left.invertX}
                        onChange={(e) => updateSetting(controlSubMode, 'left', 'invertX', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Right Joystick */}
                  <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/25 space-y-3 shadow-md">
                    <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                      <span className="text-lg">🔭</span>
                      <div>
                        <h4 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                          Joystick Direito ({controlSubMode === 'freeCam' ? 'Órbita da Câmera' : 'Visão & Olhar'})
                        </h4>
                        <p className="text-[10px] text-white/60">Ajuste rotação e visão</p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-white/80">Zona Morta</span>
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
                        onChange={(e) => updateSetting(controlSubMode, 'right', 'deadzone', parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-white/80">Sensibilidade X</span>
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
                        onChange={(e) => updateSetting(controlSubMode, 'right', 'sensX', parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-white/80">Sensibilidade Y</span>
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
                        onChange={(e) => updateSetting(controlSubMode, 'right', 'sensY', parseFloat(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                      />
                    </div>

                    <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
                      <span className="text-white/80">Inverter Eixo Y</span>
                      <input
                        type="checkbox"
                        checked={!!curProfile.right.invertY}
                        onChange={(e) => updateSetting(controlSubMode, 'right', 'invertY', e.target.checked)}
                        className="w-4 h-4 rounded accent-[#7fe3f0] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {/* FPV FOV Slider */}
                {controlSubMode === 'fpv' && (
                  <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/30 space-y-2 shadow-md">
                    <div className="flex justify-between text-xs">
                      <span className="font-bold text-[#7fe3f0]">Campo de Visão FPV (FOV)</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">{Math.round(settings.fpv.fov ?? 75)}°</span>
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
                          fpv: { ...settings.fpv, fov: val }
                        };
                        setSettings(updated);
                        saveControlSettings(updated);
                      }}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    onClick={handleResetControls}
                    className="px-3 py-1.5 text-xs font-bold rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-white/80 transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <span>🔄</span> Restaurar Controles Padrão
                  </button>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* ABA: VENTO                                                                */}
            {/* ========================================================================= */}
            {activeTab === 'wind' && (
              <div className="space-y-4 text-xs">
                {/* Telemetry Badge */}
                <div className="p-3.5 rounded-2xl bg-black/45 border border-[#ffc247]/30 flex flex-wrap items-center justify-between gap-2 shadow-md">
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
                          'Influencia velocidade das velas e inclinação do casco'
                        )}
                      </div>
                    </div>
                  </div>
                  {(() => {
                    const bftInfo = getBeaufortData(windSpeed);
                    return (
                      <div
                        className="px-2.5 py-1 rounded-xl text-[10px] font-black border uppercase tracking-wider flex items-center gap-1.5 shadow"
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

                {/* Wind Speed Card */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 space-y-3 shadow-md">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">💨</span>
                      <div>
                        <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">
                          Força do Vento (Velocidade)
                        </h4>
                        <p className="text-[10px] text-white/60">{getBeaufortData(windSpeed).desc}</p>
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

                  <input
                    type="range"
                    min="0"
                    max="22"
                    step="0.5"
                    value={windSpeed}
                    onChange={(e) => onWindSpeedChange(parseFloat(e.target.value))}
                    className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
                  />

                  <div className="grid grid-cols-5 gap-1.5 pt-1">
                    {SPEED_PRESETS.map((preset) => {
                      const active = Math.abs(windSpeed - preset.speed) < 0.3;
                      return (
                        <button
                          key={preset.speed}
                          onClick={() => onWindSpeedChange(preset.speed)}
                          className={`py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all cursor-pointer text-center border ${
                            active
                              ? 'bg-[#ffc247] text-[#231009] border-[#ffc247] font-black shadow'
                              : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                          }`}
                        >
                          <div>{preset.label}</div>
                          <div className="text-[8px] opacity-70">{preset.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Wind Direction Card */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/25 space-y-3 shadow-md">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">🧭</span>
                      <div>
                        <h4 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
                          Direção do Vento
                        </h4>
                        <p className="text-[10px] text-white/60">Rumo para onde o vento sopra</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-sm font-black text-[#7fe3f0]">
                        {Math.round(windDirDeg)}°
                      </span>
                      <span className="text-[10px] text-white/70 block">{getDirectionName(windDirDeg)}</span>
                    </div>
                  </div>

                  {/* Compass Rose */}
                  <div className="flex items-center justify-center py-2">
                    <div
                      className="relative w-32 h-32 rounded-full border-2 border-[#7fe3f0]/40 bg-black/50 shadow-inner flex items-center justify-center cursor-pointer select-none hover:border-[#7fe3f0] transition-colors"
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
                      <div className="absolute inset-x-2 top-1/2 h-[1px] bg-white/10 pointer-events-none" />
                      <div className="absolute inset-y-2 left-1/2 w-[1px] bg-white/10 pointer-events-none" />
                      <span className="absolute top-1 text-[10px] font-black text-[#ffc247] pointer-events-none">N</span>
                      <span className="absolute bottom-1 text-[10px] font-bold text-white/50 pointer-events-none">S</span>
                      <span className="absolute right-1.5 text-[10px] font-bold text-white/50 pointer-events-none">L</span>
                      <span className="absolute left-1.5 text-[10px] font-bold text-white/50 pointer-events-none">O</span>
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

                  <input
                    type="range"
                    min="0"
                    max="359"
                    step="1"
                    value={Math.round(windDirDeg)}
                    onChange={(e) => onWindDirChange(parseFloat(e.target.value))}
                    className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                  />

                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 pt-1">
                    {CARDINALS.map((cardinal) => {
                      const active = Math.abs((((windDirDeg - cardinal.deg) % 360) + 360) % 360) < 15;
                      return (
                        <button
                          key={cardinal.deg}
                          onClick={() => onWindDirChange(cardinal.deg)}
                          className={`py-1.5 px-0.5 rounded-xl text-[10px] font-bold transition-all cursor-pointer text-center border ${
                            active
                              ? 'bg-[#7fe3f0] text-[#112328] border-[#7fe3f0] font-black shadow'
                              : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                          }`}
                        >
                          <div className="font-black">{cardinal.label}</div>
                          <div className="text-[8px] opacity-70">{cardinal.deg}°</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Advanced Wind Behavior */}
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-3 shadow-md">
                  <div className="font-bold text-white/90 text-xs border-b border-white/10 pb-2">
                    🌊 Rajadas & Dinâmica Natural
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-bold text-white/90">Variação Automática Contínua</div>
                      <div className="text-[10px] text-white/50">Vento oscila naturalmente ao longo do tempo</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={windAuto}
                      onChange={(e) => onWindAutoChange(e.target.checked)}
                      className="accent-[#ffc247] w-4 h-4 cursor-pointer"
                    />
                  </label>

                  {onWindGustinessChange && (
                    <div className="space-y-1 pt-2 border-t border-white/10">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-white/80">Intensidade das Rajadas</span>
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
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      onClick={() => {
                        onWindSpeedChange(8.0);
                        onWindDirChange(0);
                        onWindAutoChange(false);
                        if (onWindGustinessChange) onWindGustinessChange(0.5);
                        showToast('Vento restaurado ao padrão!');
                      }}
                      className="px-3 py-1.5 text-xs font-bold rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-white/80 transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <span>🔄</span> Restaurar Vento Padrão (8 m/s, Norte)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* ABA: MAR & CÉU (ENVIRONMENT)                                              */}
            {/* ========================================================================= */}
            {activeTab === 'environment' && (
              <div className="space-y-4 text-xs">
                {/* Time of Day */}
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-3 shadow-md">
                  <div className="flex justify-between items-center border-b border-white/10 pb-2">
                    <span className="font-black text-sm text-[#ffd400] uppercase">Hora do Dia</span>
                    <span className="font-mono text-sm font-bold text-[#ffd400]">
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
                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoTime}
                        onChange={(e) => onAutoTimeChange(e.target.checked)}
                        className="accent-[#ffc247] w-4 h-4"
                      />
                      <span>Ciclo Dia / Noite Automático</span>
                    </label>
                  </div>
                </div>

                {/* Day Duration */}
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-3 shadow-md">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-white/90">Duração Completa do Dia</span>
                    <span className="font-mono font-bold text-[#ffd400]">{dayDuration}s</span>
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

                {/* Ocean Waves & Foam */}
                <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/30 space-y-3 shadow-md">
                  <div className="font-black text-xs text-[#7fe3f0] uppercase border-b border-white/10 pb-2">
                    Hidrodinâmica & Espuma do Oceano
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80">Altura das Ondas</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">{waveHeight.toFixed(2)}m</span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="2.5"
                      step="0.05"
                      value={waveHeight}
                      onChange={(e) => onWaveHeightChange(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                  </div>

                  <div className="space-y-1 pt-2 border-t border-white/10">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80">Agitação (Choppiness)</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">{choppiness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1.2"
                      step="0.05"
                      value={choppiness}
                      onChange={(e) => onChoppinessChange(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                  </div>

                  <div className="space-y-1 pt-2 border-t border-white/10">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/80">Densidade de Espuma</span>
                      <span className="font-mono font-bold text-[#7fe3f0]">{foam.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1.8"
                      step="0.05"
                      value={foam}
                      onChange={(e) => onFoamChange(parseFloat(e.target.value))}
                      className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
                    />
                  </div>
                </div>

                {/* Auto Camera */}
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between shadow-md">
                  <span className="font-bold text-white/90">Câmera Orbital Automática</span>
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
            {/* ABA: TERRAIN / ILHAS                                                      */}
            {/* ========================================================================= */}
            {activeTab === 'terrain' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-3 shadow-md">
                  <div className="font-black text-sm text-[#ffd400] uppercase border-b border-white/10 pb-2">
                    Estatísticas do Arquipélago
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-white/70">Chunks Ativos:</span>
                    <span className="font-mono font-bold text-white">{terrainStats.chunks}</span>
                  </div>
                  <div className="flex justify-between py-1 border-t border-white/10">
                    <span className="text-white/70">Deformações de Casco:</span>
                    <span className="font-mono font-bold text-white">{terrainStats.edits}</span>
                  </div>
                  <div className="flex justify-between py-1 border-t border-white/10">
                    <span className="text-white/70">Motor de Terreno:</span>
                    <span className="text-[#38ef7d] font-bold">GPU Procedural Heightfield</span>
                  </div>
                </div>

                <button
                  onClick={() => {
                    onResetTerrainWorld();
                    showToast('Novo mundo gerado!');
                  }}
                  className="w-full py-3 bg-[#d9954f] hover:bg-[#ffc247] text-[#231009] font-black rounded-2xl transition-all shadow-lg active:scale-98 cursor-pointer text-xs uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  <span>🏝️</span> Gerar Novo Arquipélago
                </button>
              </div>
            )}
          </div>

          {/* Toast Notification */}
          {toastMessage && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#ffd400] text-[#231009] font-black text-xs shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-150 flex items-center gap-2 z-50">
              <span>✓</span> {toastMessage}
            </div>
          )}

          {/* Drawer Footer (Mobile) */}
          <div className="md:hidden p-3 bg-black/40 border-t border-white/10 flex items-center justify-between shrink-0">
            <span className="text-[10px] text-white/50">Modo Painel Lateral</span>
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-[#ffc247] text-[#231009] font-black text-xs cursor-pointer shadow"
            >
              Concluir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

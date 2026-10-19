import React, { useState, useEffect, useRef } from 'react';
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
  subscribeGraphicsSettings
} from '../core/graphicsSettings';
import { SettingsModalProps } from './settings/types';
import { GraphicsTab } from './settings/GraphicsTab';
import { ControlsTab } from './settings/ControlsTab';
import { WindTab } from './settings/WindTab';
import { EnvironmentTab } from './settings/EnvironmentTab';
import { TerrainTab } from './settings/TerrainTab';
import { isOnline } from '../net/net';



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
  onSaveTerrainWorld,
  onLoadTerrainWorld,
  terrainStats,
  currentWindTelemetry
}) => {
  // Online hora, vento e ondas são do servidor: "Ambiente" fica só com a aparência da água e a câmera (e o aviso)
  const online = isOnline();
  // O vento agora é uma seção da aba Ambiente: quem pedia a aba Vento cai nela
  const tabFor = (t?: SettingsModalProps['initialTab']): 'controls' | 'graphics' | 'environment' | 'terrain' => (t === 'wind' ? 'environment' : t || 'controls');
  const [activeTab, setActiveTab] = useState<'controls' | 'graphics' | 'environment' | 'terrain'>(tabFor(initialTab));

  useEffect(() => {
    if (isOpen && initialTab) setActiveTab(tabFor(initialTab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Arrastando uma barra: o painel some e só a linha dela fica, para ver a cena inteira enquanto ajusta
  const rootRef = useRef<HTMLDivElement>(null);
  const peekEndedAt = useRef(0);
  useEffect(() => {
    if (!isOpen) return;
    const end = () => {
      const root = rootRef.current;
      if (!root || !root.classList.contains('settings-peek')) return;
      root.classList.remove('settings-peek');
      root.querySelectorAll('.peek-on').forEach((el) => el.classList.remove('peek-on'));
      peekEndedAt.current = performance.now();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [isOpen]);
  const startPeek = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (!(t instanceof HTMLInputElement) || t.type !== 'range') return;
    t.parentElement?.classList.add('peek-on');
    rootRef.current?.classList.add('settings-peek');
  };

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
      ref={rootRef}
      className="fixed inset-0 z-[var(--z-modal)] bg-black/50 select-none animate-in fade-in duration-200"
      onPointerDownCapture={startPeek}
      onClick={(e) => {
        // Soltar a barra fora do painel não fecha os Ajustes
        if (e.target === e.currentTarget && performance.now() - peekEndedAt.current > 400) onClose();
      }}
    >
      {/* Right-Side Sliding Drawer */}
      <div
        className="absolute inset-y-0 right-0 w-full max-w-[680px] shadow-2xl flex flex-col wide:flex-row text-[#f3eedd] overflow-hidden border-l-2 border-[#ffc247]/50 animate-in slide-in-from-right duration-300"
        style={{
          background: 'radial-gradient(ellipse at top right, #26170e 0%, #150a04 100%)',
          boxShadow: '-20px 0 50px rgba(0,0,0,0.85), 0 0 30px rgba(255, 194, 71, 0.2)'
        }}
      >
        {/* Left Vertical Sidebar (Desktop) / Horizontal Top Bar (Mobile) */}
        <div className="w-full wide:w-52 short:w-40 bg-black/50 border-b wide:border-b-0 wide:border-r border-[#ffc247]/20 flex flex-col justify-between shrink-0">
          <div>
            {/* Header / Brand */}
            <div className="p-4 short:p-2 border-b border-[#ffc247]/20 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">⚙️</span>
                <div>
                  <h2 className="text-sm font-black tracking-wider text-[#ffd400] font-pirata uppercase">
                    Ajustes
                  </h2>
                  <p className="text-[9px] text-white/50 -mt-0.5 short:hidden">Tempo Real</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="wide:hidden w-7 h-7 rounded-full flex items-center justify-center bg-white/10 hover:bg-[#ffc247] hover:text-[#201109] text-white/80 font-black text-xs transition-colors cursor-pointer"
                title="Fechar"
              >
                ✕
              </button>
            </div>

            {/* Vertical Tabs */}
            <div className="flex wide:flex-col p-2 short:p-1.5 gap-1.5 short:gap-1 overflow-x-auto wide:overflow-y-auto">
              {[
                { id: 'controls', label: 'Controles', icon: '🎮' },
                { id: 'graphics', label: 'Gráficos', icon: '🖥️' },
                { id: 'environment', label: 'Ambiente', icon: '🌤️' },
                { id: 'terrain', label: 'Ilhas', icon: '🗺️' }
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex-1 wide:flex-none py-2.5 short:py-1.5 px-1.5 wide:px-3 rounded-xl text-xs font-bold transition-all flex flex-col wide:flex-row items-center justify-center wide:justify-start gap-0.5 wide:gap-2.5 cursor-pointer wide:text-left ${
                      isActive
                        ? 'bg-gradient-to-r from-[#ffc247] to-[#e0a838] text-[#231009] shadow-lg font-black scale-[1.02]'
                        : 'text-white/75 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="text-base short:text-sm leading-none">{tab.icon}</span>
                    <span className="text-[10px] wide:text-xs truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop Footer Action */}
          <div className="hidden wide:block short:hidden p-3 border-t border-white/10 text-center">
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
          <div className="hidden wide:flex items-center justify-between px-6 py-4 short:px-4 short:py-2 border-b border-[#ffc247]/20 bg-black/20 shrink-0">
            <div>
              <h3 className="text-base font-black text-[#ffd400] uppercase tracking-wide flex items-center gap-2">
                {activeTab === 'controls' && '🎮 Controles & Joysticks'}
                {activeTab === 'graphics' && '🖥️ Qualidade Gráfica & Desempenho'}
                {activeTab === 'environment' && '🌤️ Ambiente: hora, mar e vento'}
                {activeTab === 'terrain' && '🗺️ Arquipélago & Geração de Ilhas'}
              </h3>
              <p className="text-[11px] text-white/60 short:hidden">
                {activeTab === 'controls' && 'Ajuste zonas mortas, sensibilidade e comportamento dos analógicos em tempo real.'}
                {activeTab === 'graphics' && 'Selecione presets de desempenho, distância de renderização e efeitos visuais.'}
                {activeTab === 'environment' && 'Hora do dia, ondas, espuma, câmera orbital e vento da simulação, num lugar só.'}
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
          <div className="flex-1 overflow-y-auto p-4 wide:p-6 short:p-3 space-y-4">
            {/* ========================================================================= */}
            {/* ABA: GRÁFICOS                                                             */}
            {/* ========================================================================= */}
            {activeTab === 'graphics' && <GraphicsTab graphics={graphics} updateGraphicsSetting={updateGraphicsSetting} showToast={showToast} />}

            {/* ========================================================================= */}
            {/* ABA: CONTROLES                                                            */}
            {/* ========================================================================= */}
            {activeTab === 'controls' && <ControlsTab settings={settings} controlSubMode={controlSubMode} setControlSubMode={setControlSubMode} curProfile={curProfile} updateSetting={updateSetting} handleResetControls={handleResetControls} setSettings={setSettings} />}

            {/* ========================================================================= */}
            {/* ABA: AMBIENTE (hora, mar e vento)                                         */}
            {/* ========================================================================= */}
            {activeTab === 'environment' && (
              <>
                <EnvironmentTab online={online} hour={hour} autoTime={autoTime} dayDuration={dayDuration} waveHeight={waveHeight} choppiness={choppiness} foam={foam} autoCamera={autoCamera} onHourChange={onHourChange} onAutoTimeChange={onAutoTimeChange} onDayDurationChange={onDayDurationChange} onWaveHeightChange={onWaveHeightChange} onChoppinessChange={onChoppinessChange} onFoamChange={onFoamChange} onAutoCameraChange={onAutoCameraChange} />
                {/* Vento da simulação (online é do servidor: a seção some) */}
                {!online && (
                  <section data-section="vento" className="mt-6 space-y-4">
                    <div className="font-black text-xs text-[#7fe3f0] uppercase border-b border-white/10 pb-2">💨 Vento e correntes</div>
                    <WindTab windSpeed={windSpeed} windDirDeg={windDirDeg} windAuto={windAuto} windGustiness={windGustiness} onWindSpeedChange={onWindSpeedChange} onWindDirChange={onWindDirChange} onWindAutoChange={onWindAutoChange} onWindGustinessChange={onWindGustinessChange} currentWindTelemetry={currentWindTelemetry} showToast={showToast} />
                  </section>
                )}
              </>
            )}

            {/* ========================================================================= */}
            {/* ABA: TERRAIN / ILHAS                                                      */}
            {/* ========================================================================= */}
            {activeTab === 'terrain' && <TerrainTab online={online} onResetTerrainWorld={onResetTerrainWorld} onSaveTerrainWorld={onSaveTerrainWorld} onLoadTerrainWorld={onLoadTerrainWorld} terrainStats={terrainStats} showToast={showToast} />}
          </div>

          {/* Toast Notification */}
          {toastMessage && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#ffd400] text-[#231009] font-black text-xs shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-150 flex items-center gap-2 z-[var(--z-modal)]">
              <span>✓</span> {toastMessage}
            </div>
          )}

          {/* Drawer Footer (Mobile) */}
          <div className="wide:hidden p-3 bg-black/40 border-t border-white/10 flex items-center justify-between shrink-0">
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

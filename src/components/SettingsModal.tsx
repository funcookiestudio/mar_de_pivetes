import React, { useState, useEffect } from 'react';
import {
  CONTROLS,
  AllControlSettings,
  saveControlSettings,
  resetControlSettings,
  subscribeControlSettings
} from '../core/controlSettings';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  // Ajustes de ambiente/mar
  hour: number;
  autoTime: boolean;
  dayDuration: number;
  waveHeight: number;
  choppiness: number;
  foam: number;
  autoCamera: boolean;
  onHourChange: (h: number) => void;
  onAutoTimeChange: (auto: boolean) => void;
  onDayDurationChange: (dur: number) => void;
  onWaveHeightChange: (h: number) => void;
  onChoppinessChange: (c: number) => void;
  onFoamChange: (f: number) => void;
  onAutoCameraChange: (auto: boolean) => void;
  onResetTerrainWorld: () => void;
  terrainStats: { chunks: number; edits: number };
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  hour,
  autoTime,
  dayDuration,
  waveHeight,
  choppiness,
  foam,
  autoCamera,
  onHourChange,
  onAutoTimeChange,
  onDayDurationChange,
  onWaveHeightChange,
  onChoppinessChange,
  onFoamChange,
  onAutoCameraChange,
  onResetTerrainWorld,
  terrainStats
}) => {
  // Aba principal: 'controls' (padrão) | 'environment' | 'terrain'
  const [activeTab, setActiveTab] = useState<'controls' | 'environment' | 'terrain'>('controls');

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
      right: { ...CONTROLS.fpv.right }
    }
  }));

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
          right: { ...newSettings.fpv.right }
        }
      });
    });
  }, []);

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
            className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'controls'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🎮</span>
            <span>Controles</span>
          </button>
          <button
            onClick={() => setActiveTab('environment')}
            className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'environment'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🌊</span>
            <span>Ambiente & Mar</span>
          </button>
          <button
            onClick={() => setActiveTab('terrain')}
            className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'terrain'
                ? 'bg-[#ffc247] text-[#231009] shadow-md'
                : 'text-white/70 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="text-sm">🗺️</span>
            <span>Arquipélago</span>
          </button>
        </div>

        {/* Conteúdo com Rolagem Suave */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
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
          {/* ABA: AMBIENTE & MAR (AJUSTES DE ONDAS E TEMPO)                            */}
          {/* ========================================================================= */}
          {activeTab === 'environment' && (
            <div className="space-y-3.5 text-xs">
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

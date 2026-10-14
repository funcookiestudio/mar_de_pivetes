import React from 'react';
import { AllControlSettings, saveControlSettings } from '../../core/controlSettings';

export interface ControlsTabProps {
  settings: AllControlSettings;
  controlSubMode: 'freeCam' | 'fpv';
  setControlSubMode: (mode: 'freeCam' | 'fpv') => void;
  curProfile: AllControlSettings['freeCam' | 'fpv'];
  updateSetting: (mode: 'freeCam' | 'fpv', stick: 'left' | 'right', field: 'deadzone' | 'sensX' | 'sensY' | 'invertX' | 'invertY', val: number | boolean) => void;
  handleResetControls: () => void;
  setSettings: React.Dispatch<React.SetStateAction<AllControlSettings>>;
}

export const ControlsTab: React.FC<ControlsTabProps> = ({ settings, controlSubMode, setControlSubMode, curProfile, updateSetting, handleResetControls, setSettings }: ControlsTabProps) => (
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
);

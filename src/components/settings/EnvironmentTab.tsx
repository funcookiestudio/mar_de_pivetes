import React, { useState } from 'react';
import type { SettingsModalProps } from './types';
import { getWaterOpacity, setWaterOpacity, WATER_OPACITY_DEFAULT } from '../../ocean/sea/waterClarity';

/** Opacidade da água: mexe direto no shader do mar (não passa pelo App) e fica salva no aparelho. */
const WaterOpacitySlider: React.FC = () => {
  const [v, setV] = useState(getWaterOpacity);
  return (
    <div className="space-y-1 pt-2 border-t border-white/10">
      <div className="flex justify-between text-xs">
        <span className="text-white/80">Opacidade da Água</span>
        <span className="font-mono font-bold text-[#7fe3f0]">{v}%</span>
      </div>
      <input
        id="water-opacity"
        type="range"
        min="0"
        max="100"
        step="1"
        value={v}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          setV(n);
          setWaterOpacity(n);
        }}
        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
      />
      <div className="flex justify-between text-[10px] text-white/50">
        <span>Cristalina</span>
        <button
          type="button"
          className="underline"
          onClick={() => {
            setV(WATER_OPACITY_DEFAULT);
            setWaterOpacity(WATER_OPACITY_DEFAULT);
          }}
        >
          padrão ({WATER_OPACITY_DEFAULT}%)
        </button>
        <span>Opaca</span>
      </div>
    </div>
  );
};

export interface EnvironmentTabProps {
  hour: SettingsModalProps['hour'];
  autoTime: SettingsModalProps['autoTime'];
  dayDuration: SettingsModalProps['dayDuration'];
  waveHeight: SettingsModalProps['waveHeight'];
  choppiness: SettingsModalProps['choppiness'];
  foam: SettingsModalProps['foam'];
  autoCamera: SettingsModalProps['autoCamera'];
  onHourChange: SettingsModalProps['onHourChange'];
  onAutoTimeChange: SettingsModalProps['onAutoTimeChange'];
  onDayDurationChange: SettingsModalProps['onDayDurationChange'];
  onWaveHeightChange: SettingsModalProps['onWaveHeightChange'];
  onChoppinessChange: SettingsModalProps['onChoppinessChange'];
  onFoamChange: SettingsModalProps['onFoamChange'];
  onAutoCameraChange: SettingsModalProps['onAutoCameraChange'];
  /** Online, hora, ondas e vento são do servidor e iguais para todos: esses controles somem. */
  online?: boolean;
}

export const EnvironmentTab: React.FC<EnvironmentTabProps> = ({ hour, autoTime, dayDuration, waveHeight, choppiness, foam, autoCamera, onHourChange, onAutoTimeChange, onDayDurationChange, onWaveHeightChange, onChoppinessChange, onFoamChange, onAutoCameraChange, online }: EnvironmentTabProps) => (
    <div className="space-y-4 text-xs">
      {online && (
        <p className="p-3 rounded-2xl bg-black/40 border border-white/10 text-white/70">
          Online, a hora do dia, as ondas e o vento são do servidor e iguais para todos.
        </p>
      )}
      {!online && (<>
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
      </>)}

      {/* Ocean Waves & Foam */}
      <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/30 space-y-3 shadow-md">
        <div className="font-black text-xs text-[#7fe3f0] uppercase border-b border-white/10 pb-2">
          Hidrodinâmica & Espuma do Oceano
        </div>

        {!online && (<>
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
        </>)}

        <WaterOpacitySlider />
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
);

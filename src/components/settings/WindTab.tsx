import React from 'react';
import type { SettingsModalProps } from './types';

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

export interface WindTabProps {
  windSpeed: SettingsModalProps['windSpeed'];
  windDirDeg: SettingsModalProps['windDirDeg'];
  windAuto: SettingsModalProps['windAuto'];
  windGustiness: number;
  onWindSpeedChange: SettingsModalProps['onWindSpeedChange'];
  onWindDirChange: SettingsModalProps['onWindDirChange'];
  onWindAutoChange: SettingsModalProps['onWindAutoChange'];
  onWindGustinessChange: SettingsModalProps['onWindGustinessChange'];
  currentWindTelemetry: SettingsModalProps['currentWindTelemetry'];
  showToast: (msg: string) => void;
}

export const WindTab: React.FC<WindTabProps> = ({ windSpeed, windDirDeg, windAuto, windGustiness, onWindSpeedChange, onWindDirChange, onWindAutoChange, onWindGustinessChange, currentWindTelemetry, showToast }: WindTabProps) => (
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
);

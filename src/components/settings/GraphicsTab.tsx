import React from 'react';
import { GraphicsSettings, resetGraphicsSettings, applyPreset } from '../../core/graphicsSettings';

export interface GraphicsTabProps {
  graphics: GraphicsSettings;
  updateGraphicsSetting: (field: keyof GraphicsSettings, val: any) => void;
  showToast: (msg: string) => void;
}

const ISLAND_DETAIL_LABEL = { low: 'BAIXO', medium: 'MÉDIO', high: 'ALTO' } as const;

export const GraphicsTab: React.FC<GraphicsTabProps> = ({ graphics, updateGraphicsSetting, showToast }: GraphicsTabProps) => (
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

      <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">Detalhe das Ilhas</h4>
              <span className="text-[10px] text-white/70">{ISLAND_DETAIL_LABEL[graphics.islandDetail ?? 'high']}</span>
          </div>
          <p className="text-[10px] text-white/60 -mt-1">Vegetação, capim, conchas e enfeites das ilhas. Baixe se o FPS cair perto delas.</p>
          <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as const).map(q => (
                  <button
                      key={q}
                      onClick={() => updateGraphicsSetting('islandDetail', q)}
                      className={`py-1.5 px-2 rounded-xl text-[10px] font-bold ${(graphics.islandDetail ?? 'high') === q ? 'bg-[#ffc247] text-black' : 'bg-white/10'}`}
                  >
                      {ISLAND_DETAIL_LABEL[q]}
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
);

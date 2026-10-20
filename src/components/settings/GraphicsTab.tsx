import React from 'react';
import {
  GraphicsSettings,
  resetGraphicsSettings,
  applyPreset,
  DETECTED,
  RENDER_DISTANCE_MIN,
  RENDER_DISTANCE_MAX,
  DEFAULT_RENDER_DISTANCE,
  SHADOW_DISTANCE_MIN,
  SHADOW_DISTANCE_MAX,
  OCEAN_SEGMENTS_MIN,
  OCEAN_SEGMENTS_MAX,
  OCEAN_SEGMENTS_STEP,
  oceanSegmentsFor,
  oceanTriangles
} from '../../core/graphicsSettings';
import { mobilePresetVisible } from '../../core/deviceClass';
import { DYN_MIN_SCALE_MAX, DYN_MIN_SCALE_MIN, DYN_TARGET_FPS_OPTIONS } from '../../core/dynamicResolution';

export interface GraphicsTabProps {
  graphics: GraphicsSettings;
  updateGraphicsSetting: (field: keyof GraphicsSettings, val: any) => void;
  showToast: (msg: string) => void;
}

const ISLAND_DETAIL_LABEL = { low: 'BAIXO', medium: 'MÉDIO', high: 'ALTO' } as const;
const SHADOW_LABEL = { low: 'DESLIGADAS', medium: 'MÉDIA', high: 'ALTA', ultra: 'ULTRA' } as const;
const SHADOW_DESC = { low: 'Sem sombras', medium: 'Mapa 1024', high: 'Mapa 2048', ultra: 'Mapa 4096' } as const;
const btn = (on: boolean) =>
  `py-1.5 px-2 rounded-xl text-[10px] font-bold cursor-pointer ${on ? 'bg-[#ffc247] text-black' : 'bg-white/10'}`;

const presetsFor = (g: GraphicsSettings) =>
  (['mobile', 'low', 'medium', 'high', 'ultra'] as const).slice(mobilePresetVisible(DETECTED.cls, g.preset) ? 0 : 1);

export const GraphicsTab: React.FC<GraphicsTabProps> = ({ graphics, updateGraphicsSetting, showToast }: GraphicsTabProps) => (
    <div className="space-y-4">

      <div className="text-[11px] font-black text-white/50 uppercase tracking-widest pt-1">Desempenho</div>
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
        <div className={`grid grid-cols-2 gap-2 ${presetsFor(graphics).length > 4 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
          {presetsFor(graphics).map((p) => (
            <button
              key={p}
              onClick={() => applyPreset(p)}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all uppercase flex flex-col items-center gap-1 cursor-pointer ${
                (graphics.preset === p || (p === 'mobile' && graphics.preset === 'auto-mobile'))
                  ? 'bg-[#ffc247] text-[#231009] shadow-lg scale-105 font-black'
                  : 'bg-white/5 hover:bg-white/10 text-white/80 border border-white/10'
              }`}
            >
              <span>
                {p === 'mobile' ? '📱 Celular' : p === 'low' ? '⚡ Baixo' : p === 'medium' ? '⚖️ Médio' : p === 'high' ? '💎 Alto' : '🚀 Ultra'}
              </span>
              <span className="text-[9px] opacity-75 font-normal">
                {p === 'mobile' ? 'Leve' : p === 'low' ? 'FPS Máximo' : p === 'medium' ? 'Equilibrado' : p === 'high' ? 'Visual Rico' : 'Máximo'}
              </span>
            </button>
          ))}
        </div>
        {graphics.preset === 'auto-mobile' && (
          <p className="text-[10px] text-[#7fe3f0]">
            Detectado: celular — ajustes leves. Escolha outro preset acima para mudar.
          </p>
        )}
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

      <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">Resolução Dinâmica</h4>
              <input
                type="checkbox"
                checked={graphics.dynamicResolution}
                onChange={(e) => {
                  updateGraphicsSetting('dynamicResolution', e.target.checked);
                  // Com a resolução variando, o serrilhado aparece mais: liga o antialiasing junto (dá para desligar depois)
                  if (e.target.checked && !graphics.antialias) updateGraphicsSetting('antialias', true);
                }}
                className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
                aria-label="Resolução dinâmica"
              />
          </div>
          <p className="text-[10px] text-white/60 -mt-1">
            Baixa a resolução sozinha quando o FPS cai da meta e sobe de volta quando sobra folga. Desligada por padrão; ao ligar, o antialiasing liga junto.
          </p>
          {graphics.dynamicResolution && (
            <>
              <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white/90">Escala mínima</span>
                  <span className="font-mono text-sm font-bold text-[#ffd400]">{Math.round(graphics.dynamicResolutionMin * 100)}%</span>
              </div>
              <input
                type="range"
                min={DYN_MIN_SCALE_MIN}
                max={DYN_MIN_SCALE_MAX}
                step="0.05"
                value={graphics.dynamicResolutionMin}
                onChange={(e) => updateGraphicsSetting('dynamicResolutionMin', parseFloat(e.target.value))}
                className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
              />
              <span className="text-xs font-medium text-white/90">FPS alvo</span>
              <div className="grid grid-cols-3 gap-2">
                  {DYN_TARGET_FPS_OPTIONS.map((v) => (
                      <button key={v} onClick={() => updateGraphicsSetting('dynamicResolutionTarget', v)} className={btn(graphics.dynamicResolutionTarget === v)}>
                          {v}
                      </button>
                  ))}
              </div>
            </>
          )}
      </div>

      <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">FPS Máximo</h4>
          </div>
          <p className="text-[10px] text-white/60 -mt-1">30 e 45 economizam bateria e esquentam menos o celular.</p>
          <div className="grid grid-cols-4 gap-2">
              {([[30, '30'], [45, '45'], [60, '60'], [0, 'Sem limite']] as const).map(([v, label]) => (
                  <button key={v} onClick={() => updateGraphicsSetting('maxFps', v)} className={btn(graphics.maxFps === v)}>
                      {label}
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
            <span className="font-medium text-white/90">
              Antialiasing (MSAA)
            </span>
            <input
              type="checkbox"
              checked={graphics.antialias}
              onChange={(e) => updateGraphicsSetting('antialias', e.target.checked)}
              className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-white/10">
            <span className="font-medium text-white/90">Mostrar FPS</span>
            <input
              type="checkbox"
              checked={graphics.showFps}
              onChange={(e) => updateGraphicsSetting('showFps', e.target.checked)}
              className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
            />
          </label>
        </div>
      </div>

      <div className="text-[11px] font-black text-white/50 uppercase tracking-widest pt-1">Mundo</div>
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
        <p className="text-[10px] text-white/60 -mt-1">
          Até onde aparecem as construções das ilhas; a vegetação e a neblina acompanham. Abaixo de 400m as ilhas
          vizinhas da Ilha Pirata somem.
        </p>
        <input
          type="range"
          min={RENDER_DISTANCE_MIN}
          max={RENDER_DISTANCE_MAX}
          step="50"
          value={graphics.renderDistance}
          onChange={(e) => updateGraphicsSetting('renderDistance', parseInt(e.target.value, 10))}
          className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
        />
        <div className="flex justify-between text-[9px] text-white/40">
          <span>{RENDER_DISTANCE_MIN}m (Leve)</span>
          <span>{DEFAULT_RENDER_DISTANCE}m (Padrão)</span>
          <span>{RENDER_DISTANCE_MAX}m (Horizonte)</span>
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

      <div className="text-[11px] font-black text-white/50 uppercase tracking-widest pt-1">Luz, reflexo e água</div>
      <div className="p-4 rounded-2xl bg-black/40 border border-[#ffc247]/25 flex flex-col gap-3 shadow-md">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">Qualidade das Sombras</h4>
              <span className="text-[10px] text-white/70">{SHADOW_LABEL[graphics.shadowQuality]}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['low', 'medium', 'high', 'ultra'] as const).map(q => (
                  <button key={q} onClick={() => updateGraphicsSetting('shadowQuality', q)} className={btn(graphics.shadowQuality === q)}>
                      {SHADOW_LABEL[q]}
                      <span className="block text-[9px] opacity-75 font-normal">{SHADOW_DESC[q]}</span>
                  </button>
              ))}
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-xs font-medium text-white/90">Distância das Sombras</span>
              <span className="font-mono text-sm font-bold text-[#ffd400]">{graphics.shadowDistance}m</span>
          </div>
          <p className="text-[10px] text-white/60 -mt-1">Até onde, em volta de você, as sombras aparecem. Mais longe, sombra menos nítida.</p>
          <input
            type="range"
            min={SHADOW_DISTANCE_MIN}
            max={SHADOW_DISTANCE_MAX}
            step="10"
            value={graphics.shadowDistance}
            onChange={(e) => updateGraphicsSetting('shadowDistance', parseInt(e.target.value, 10))}
            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
          />
          <div className="flex justify-between text-[9px] text-white/40">
            <span>{SHADOW_DISTANCE_MIN}m (Nítida)</span>
            <span>{SHADOW_DISTANCE_MAX}m (Longe)</span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-xs font-medium text-white/90">Suavidade das Sombras</span>
              <span className="font-mono text-sm font-bold text-[#ffd400]">{Math.round(graphics.shadowSoftness * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={graphics.shadowSoftness}
            onChange={(e) => updateGraphicsSetting('shadowSoftness', parseFloat(e.target.value))}
            className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ffc247]"
          />
      </div>

      <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-md">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h4 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">Reflexo da Água</h4>
          </div>
          <div className="grid grid-cols-2 gap-2">
              {([['off', 'Desligado'], ['sky', 'Céu e sol']] as const).map(([v, label]) => (
                  <button key={v} onClick={() => updateGraphicsSetting('reflection', v)} className={btn(graphics.reflection === v)}>
                      {label}
                  </button>
              ))}
          </div>
      </div>

      <div className="p-4 rounded-2xl bg-black/40 border border-white/10 flex flex-col gap-3 shadow-md">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2">
          <span className="text-lg">☀️</span>
          <h4 className="text-xs font-black text-[#ffd400] uppercase tracking-wide">Brilho Solar</h4>
        </div>
          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span className="font-medium text-white/90">Lens Flare (Brilho Solar)</span>
            <input
              type="checkbox"
              checked={graphics.lensFlare}
              onChange={(e) => updateGraphicsSetting('lensFlare', e.target.checked)}
              className="w-4 h-4 rounded accent-[#ffc247] cursor-pointer"
            />
          </label>
      </div>

      {/* Wave Quality */}
      <div className="p-4 rounded-2xl bg-black/40 border border-[#7fe3f0]/25 flex flex-col gap-3 shadow-md">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2">
          <span className="text-lg">🌊</span>
          <h4 className="text-xs font-black text-[#7fe3f0] uppercase tracking-wide">
            Qualidade das Ondas
          </h4>
        </div>
        <p className="text-[10px] text-white/60 -mt-1">Densidade da malha do mar: mais alta, ondas mais lisas e mais custo.</p>
        <div className="grid grid-cols-3 gap-2">
          {[
            { val: 1, label: 'Baixa', desc: 'Malha leve' },
            { val: 2, label: 'Média', desc: 'Padrão' },
            { val: 3, label: 'Alta', desc: 'Malha densa' }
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
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-medium text-white/90">Triângulos do mar</span>
          <span id="ocean-tris" className="font-mono text-sm font-bold text-[#ffd400]">
            ~{Math.round(oceanTriangles(oceanSegmentsFor(graphics.waveQuality, graphics.oceanSegments)) / 1000)} mil{graphics.oceanSegments > 0 ? '' : ' (auto)'}
          </span>
        </div>
        <input
          id="ocean-segments"
          type="range"
          min={OCEAN_SEGMENTS_MIN}
          max={OCEAN_SEGMENTS_MAX}
          step={OCEAN_SEGMENTS_STEP}
          value={oceanSegmentsFor(graphics.waveQuality, graphics.oceanSegments)}
          onChange={(e) => updateGraphicsSetting('oceanSegments', parseInt(e.target.value, 10))}
          className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#7fe3f0]"
        />
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-white/60">Mais triângulos: ondas mais lisas e mais custo. Recria a malha ao mudar.</span>
          {graphics.oceanSegments > 0 && (
            <button id="ocean-segments-auto" onClick={() => updateGraphicsSetting('oceanSegments', 0)} className="text-[10px] font-bold text-[#7fe3f0] underline cursor-pointer">
              Automático
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[9px] text-white/40 truncate" title={DETECTED.gpu}>
          {DETECTED.gpu ? `GPU: ${DETECTED.gpu}` : ''}
        </span>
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

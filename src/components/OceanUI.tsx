import React, { Suspense, lazy, useState, useEffect } from 'react';
import { initHudEventListeners } from '../player/playerController';
import { NavTelemetry } from '../ocean/OceanScene';
import { fishingSystem } from '../world/fishing';
import { playerEquipment } from '../ship/playerEquipment';
import { setupRadialMenu, updateRadialOrdersVisibility } from '../ui/radialOrders';
import { setupCannonMenu } from '../ui/radial/cannonMenu';
import { bestiaryModal } from '../ui/BestiaryModal';
import { ShipStatusPanel } from './ShipStatusPanel';
import { icSvg } from '../ui/svgIcons';
import { VirtualAnalogs } from './VirtualAnalogs';

// O painel de ajustes (modal + 5 abas) só é necessário depois do primeiro F2: fica em um arquivo à parte, que o
// navegador baixa em segundo plano quando está ocioso, sem atrasar o início do jogo.
const loadSettingsModal = () => import('./SettingsModal').then((m) => ({ default: m.SettingsModal }));
const SettingsModal = lazy(loadSettingsModal);
import { WindCompassHUD } from './WindCompassHUD';
import { keys, interactionState, GAME } from '../core/state';

interface OceanUIProps {
  timeStr: string;
  hour: number;
  autoTime: boolean;
  dayDuration: number;
  waveHeight: number;
  choppiness: number;
  foam: number;
  autoCamera: boolean;
  windSpeed: number;
  windDirDeg: number;
  windAuto: boolean;
  windGustiness?: number;
  isFpv: boolean;
  navTelemetry?: NavTelemetry;
  hullIntegrity: number;
  wood: number;
  showShipPanel: boolean;
  onToggleShipPanel: () => void;
  terrainTool: 'none' | 'dig' | 'fill' | 'boom';
  terrainRadius: number;
  terrainStats: { chunks: number; edits: number };
  onHourChange: (hour: number) => void;
  onAutoTimeChange: (auto: boolean) => void;
  onDayDurationChange: (duration: number) => void;
  onWaveHeightChange: (height: number) => void;
  onChoppinessChange: (choppiness: number) => void;
  onFoamChange: (foam: number) => void;
  onAutoCameraChange: (auto: boolean) => void;
  onWindSpeedChange: (speed: number) => void;
  onWindDirChange: (deg: number) => void;
  onWindAutoChange: (auto: boolean) => void;
  onWindGustinessChange?: (gust: number) => void;
  onToggleFpv: () => void;
  onTerrainToolChange: (tool: 'none' | 'dig' | 'fill' | 'boom') => void;
  onTerrainRadiusChange: (radius: number) => void;
  onResetTerrainWorld: () => void;
  onSaveTerrainWorld?: () => boolean;
  onLoadTerrainWorld?: () => boolean;
  onToggleAnchor?: () => void;
  onCenterHelm?: () => void;
  onSetAllSails?: (target: number) => void;
  onResetCamera?: () => void;
  onZoomCamera?: (factor: number) => void;
}

export const OceanUI: React.FC<OceanUIProps> = ({
  timeStr,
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
  windGustiness,
  isFpv,
  navTelemetry,
  hullIntegrity,
  wood,
  showShipPanel,
  onToggleShipPanel,
  terrainTool,
  terrainRadius,
  terrainStats,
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
  onToggleFpv,
  onTerrainToolChange,
  onTerrainRadiusChange,
  onResetTerrainWorld,
  onSaveTerrainWorld,
  onLoadTerrainWorld,
  onToggleAnchor,
  onCenterHelm,
  onSetAllSails,
  onResetCamera,
  onZoomCamera
}) => {
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  // O modal é montado assim que termina de baixar em segundo plano (ou na primeira abertura, o que vier antes) e continua montado.
  const [settingsMounted, setSettingsMounted] = useState(false);
  if (showSettingsModal && !settingsMounted) setSettingsMounted(true);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'controls' | 'wind' | 'environment' | 'terrain'>('controls');

  const [currentTool, setCurrentTool] = useState(playerEquipment.currentTool);
  const [shovelMode, setShovelMode] = useState(playerEquipment.shovelMode);

  useEffect(() => {
    const disposeRadial = setupRadialMenu();
    return () => {
      disposeRadial();
    };
  }, []);

  // Montagem única: liga a interface e os controles e os solta ao desmontar.
  useEffect(() => {
    initHudEventListeners();
    fishingSystem.init();
    setupCannonMenu();
    bestiaryModal.init();
    updateRadialOrdersVisibility();

    let disposed = false;
    // Baixa o painel de ajustes em segundo plano. O jogo desenha quadros sem parar e quase não deixa o navegador
    // ocioso, então há um prazo máximo (3 s) para o `requestIdleCallback` não ficar sem vez.
    // Quando termina de baixar, o painel é montado fechado: o F2 só vira `isOpen`, sem esperar renderização extra.
    const preload = () => {
      void loadSettingsModal().then(() => {
        if (!disposed) setSettingsMounted(true);
      });
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(preload, { timeout: 3000 });
    else window.setTimeout(preload, 1500);

    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
    if (isTouch) {
      document.body.classList.add('touch');
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2' || e.code === 'Backquote') {
        setShowSettingsModal((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      disposed = true;
      window.removeEventListener('keydown', handleKeyDown);
      fishingSystem.disposeInputs();
    };
  }, []);

  // Lê do jogo, a cada 200 ms, o que a interface mostra. Sem dependências: usa atualizações funcionais.
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTool((prev) => (prev !== playerEquipment.currentTool ? playerEquipment.currentTool : prev));
      setShovelMode((prev) => (prev !== playerEquipment.shovelMode ? playerEquipment.shovelMode : prev));
    }, 200);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      {/* Elemento oculto para retrocompatibilidade com playerController */}
      <span id="hint" style={{ display: 'none' }} />

      {/* Bússola Náutica do Vento (Canto Superior Direito) */}
      <WindCompassHUD
        navTelemetry={navTelemetry}
        hullIntegrity={hullIntegrity}
        wood={wood}
        windSpeed={windSpeed}
        windDirDeg={windDirDeg}
        onClick={onToggleShipPanel}
      />
      <ShipStatusPanel
        isOpen={showShipPanel}
        onClose={onToggleShipPanel}
        hullIntegrity={hullIntegrity}
        wood={wood}
        isRepairing={GAME.isRepairing}
      />

      {/* Botões de Ação Empilhados no Canto Superior Esquerdo (Ajustes no topo, depois Ordens, Inventário, Canhões) */}
      <div id="acts" onPointerDown={(e) => e.stopPropagation()}>
        <button
          id="btn-open-settings"
          onClick={() => {
            setSettingsInitialTab('controls');
            setShowSettingsModal(true);
          }}
          className="pn ab flex flex-col items-center justify-center !text-[#231009] !border-2 !border-[#231009] shadow-lg"
          title="Ajustes de Controles, Joysticks & Jogo (⚙️ / F2)"
        >
          <span className="text-xl leading-none select-none">⚙️</span>
          <kbd className="!bg-[#231009] !text-[#ffd400]">F2</kbd>
        </button>
        <button
          id="btn-radial-orders"
          className="pn ab flex flex-col items-center justify-center"
          title="Ordens do Capitão (Q)"
        >
          <span dangerouslySetInnerHTML={{ __html: icSvg('center', 32) }} />
          <kbd>Q</kbd>
        </button>
        <button
          id="btn-radial-inventory"
          className="pn ab flex flex-col items-center justify-center"
          title="Inventário & Mochila (Tab)"
        >
          <span dangerouslySetInnerHTML={{ __html: icSvg('bag', 32) }} />
          <kbd>Tab</kbd>
        </button>
        <button
          id="btn-radial-cannons"
          className="pn ab flex flex-col items-center justify-center"
          title="Canhões (C)"
        >
          <span dangerouslySetInnerHTML={{ __html: icSvg('cannon', 32) }} />
          <kbd>C</kbd>
        </button>
      </div>

      {/* HUD de Disparo dos Canhões */}
      <div id="cannon-hud">
        <div id="cannon-angles">ELEV 12° · AZIM 0°</div>
        <div id="cannon-row">
          <button id="cannon-fire-port" className="pn cn-btn"><b>BB</b><span className="cn-stage"></span><i className="cn-bar"><u></u></i></button>
          <button id="cannon-aim-toggle" className="pn cn-aim"><b>MIRA</b><span className="cn-aim-sub">LEME</span></button>
          <button id="cannon-fire-star" className="pn cn-btn"><b>EB</b><span className="cn-stage"></span><i className="cn-bar"><u></u></i></button>
        </div>
      </div>

      {/* Mira Central em Losango (Modo Primeira Pessoa) */}
      <div id="xh" style={{ display: isFpv ? 'block' : 'none' }} />

      {/* Prompt [E] e Medidor #gg */}
      <div id="pr" className="pn y">
        [E] Interagir
      </div>

      <div id="gg" className="pn iron">
        <div className="gr">
          <span id="gl">Ajustando</span>
          <b id="gv">0%</b>
        </div>
        <div className="bar">
          <i id="gf" style={{ width: '0%', left: '0%' }}></i>
        </div>
      </div>

      {/* Analógico Virtual Dinâmico (Totalmente limpo, surge apenas no toque) */}
      <VirtualAnalogs isFpv={isFpv} />

      {/* Botões de Cavar e Aterrar (Empilhados acima do botão de pulo quando a pá está equipada em FPV) */}
      {isFpv && currentTool === 'shovel' && (
        <div
          id="shovel-mode-buttons"
          className="fixed z-40 pointer-events-auto flex flex-col gap-2 select-none"
          style={{
            right: 'max(14px, env(safe-area-inset-right, 14px))',
            bottom: 'calc(max(24px, env(safe-area-inset-bottom, 24px)) + clamp(56px, 13vmin, 72px) + 10px)',
            touchAction: 'none'
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Botão Cavar */}
          <button
            id="btn-shovel-dig"
            onClick={(e) => {
              e.stopPropagation();
              playerEquipment.equipTool('shovel', 'dig');
              setShovelMode('dig');
            }}
            className={`pn rounded-full flex flex-col items-center justify-center cursor-pointer transition-transform active:scale-90 select-none shadow-xl ${
              shovelMode === 'dig' ? 'brightness-110 ring-2 ring-[#ffd400]' : 'opacity-90'
            }`}
            title="Modo Cavar (Escavar)"
            style={{
              width: 'clamp(46px, 11vmin, 62px)',
              height: 'clamp(46px, 11vmin, 62px)',
              border: '3px solid #231009',
              boxShadow: '0 4px 0 #231009',
              background: shovelMode === 'dig' ? 'linear-gradient(#ffe066 0 34%, #ffc247 34% 67%, #e09a1c 67%)' : 'linear-gradient(#d9954f 0 34%, #b2703c 34% 67%, #8f5830 67%)',
              touchAction: 'none'
            }}
          >
            <span className="text-xl sm:text-2xl leading-none">⛏️</span>
            <span className="text-[9px] font-black tracking-wide text-[#231009] mt-0.5">CAVAR</span>
          </button>

          {/* Botão Aterrar */}
          <button
            id="btn-shovel-fill"
            onClick={(e) => {
              e.stopPropagation();
              playerEquipment.equipTool('shovel', 'fill');
              setShovelMode('fill');
            }}
            className={`pn rounded-full flex flex-col items-center justify-center cursor-pointer transition-transform active:scale-90 select-none shadow-xl ${
              shovelMode === 'fill' ? 'brightness-110 ring-2 ring-[#ffd400]' : 'opacity-90'
            }`}
            title="Modo Aterrar (Preencher)"
            style={{
              width: 'clamp(46px, 11vmin, 62px)',
              height: 'clamp(46px, 11vmin, 62px)',
              border: '3px solid #231009',
              boxShadow: '0 4px 0 #231009',
              background: shovelMode === 'fill' ? 'linear-gradient(#ffe066 0 34%, #ffc247 34% 67%, #e09a1c 67%)' : 'linear-gradient(#d9954f 0 34%, #b2703c 34% 67%, #8f5830 67%)',
              touchAction: 'none'
            }}
          >
            <span className="text-xl sm:text-2xl leading-none">🏔️</span>
            <span className="text-[9px] font-black tracking-wide text-[#231009] mt-0.5">ATERRAR</span>
          </button>
        </div>
      )}

      {/* Botão de Pular / Saltar (Visível apenas em FPV) */}
      {isFpv && (
        <button
          id="btn-jump"
          onPointerDown={(e) => {
            e.stopPropagation();
            interactionState.tJump = true;
            keys.Space = 1;
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            interactionState.tJump = false;
            keys.Space = 0;
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            interactionState.tJump = false;
            keys.Space = 0;
          }}
          className="pn fixed z-40 pointer-events-auto rounded-full flex flex-col items-center justify-center cursor-pointer transition-transform active:scale-90 bg-[#ffc247] select-none shadow-2xl"
          title="Pular / Subir (Espaço)"
          style={{
            width: 'clamp(56px, 13vmin, 72px)',
            height: 'clamp(56px, 13vmin, 72px)',
            border: '3.5px solid #231009',
            boxShadow: '0 5px 0 #231009',
            touchAction: 'none'
          }}
        >
          <span className="text-2xl sm:text-3xl leading-none">🦘</span>
          <span className="btn-label-desktop text-[10px] font-black tracking-wide text-[#231009] mt-0.5">PULO</span>
        </button>
      )}

      {/* Controles de Toque (#gb, #gj, #gdec, #ginc) - Mantidos para retrocompatibilidade do script HUD */}
      <div id="tc">
        <div id="tc-aux" className="flex gap-2">
          <button id="gdec" className="pn">–</button>
          <button id="ginc" className="pn">+</button>
        </div>
        <button id="gb" className="pn">Pegar</button>
        <button id="gj" className="pn">Pular</button>
      </div>

      {/* Painel Completo de Ajustes & Controles (Mobile-Friendly com Abas) */}
      {settingsMounted && (
        <Suspense fallback={null}>
          <SettingsModal
            isOpen={showSettingsModal}
            onClose={() => setShowSettingsModal(false)}
            initialTab={settingsInitialTab}
            hour={hour}
            autoTime={autoTime}
            dayDuration={dayDuration}
            waveHeight={waveHeight}
            choppiness={choppiness}
            foam={foam}
            autoCamera={autoCamera}
            windSpeed={windSpeed}
            windDirDeg={windDirDeg}
            windAuto={windAuto}
            windGustiness={windGustiness}
            onHourChange={onHourChange}
            onAutoTimeChange={onAutoTimeChange}
            onDayDurationChange={onDayDurationChange}
            onWaveHeightChange={onWaveHeightChange}
            onChoppinessChange={onChoppinessChange}
            onFoamChange={onFoamChange}
            onAutoCameraChange={onAutoCameraChange}
            onWindSpeedChange={onWindSpeedChange}
            onWindDirChange={onWindDirChange}
            onWindAutoChange={onWindAutoChange}
            onWindGustinessChange={onWindGustinessChange}
            onResetTerrainWorld={onResetTerrainWorld}
            onSaveTerrainWorld={onSaveTerrainWorld}
            onLoadTerrainWorld={onLoadTerrainWorld}
            terrainStats={terrainStats}
            currentWindTelemetry={
              navTelemetry
                ? {
                    speed: navTelemetry.windSpeed,
                    dirDeg: navTelemetry.windDirDeg,
                    beaufort: navTelemetry.beaufort,
                    pointOfSail: navTelemetry.pointOfSail
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      {/* HUD de Pesca Low-Poly */}
      <div id="fishing-hud" style={{ display: 'none' }}>
        {/* Barra de Arrancada do Peixe */}
        <div id="fishing-box-lateral" className="pn iron bx" style={{ display: 'none' }}>
          <small>ARRANCADA DO PEIXE</small>
          <div id="fishing-pwb" className="bar" style={{ opacity: 0 }}>
            <u></u>
            <i id="fishing-pwf" style={{ left: '50%', width: '0%' }}></i>
          </div>
        </div>

        {/* Barra de Tensão da Linha */}
        <div id="fishing-box-tension" className="pn iron bx" style={{ display: 'none' }}>
          <small>
            <span>TENSÃO DA LINHA</span>
            <b id="fishing-tn-val">0%</b>
          </small>
          <div id="fishing-tnb" className="bar" style={{ opacity: 0 }}>
            <i id="fishing-tnf" style={{ width: '0%' }}></i>
          </div>
        </div>

        {/* Controles de Ação e Combate */}
        <div id="fishing-fight-controls">
          {/* Botão Lateral Esquerdo (Mobile / Touch) */}
          <button
            id="fishing-btn-left"
            className="pn ab cy rb fishing-lateral-btn"
            aria-label="Resistir para a Esquerda"
          >
            <span className="gl">◀</span>
          </button>

          {/* Botão Lateral Direito (Mobile / Touch) */}
          <button
            id="fishing-btn-right"
            className="pn ab cy rb fishing-lateral-btn"
            aria-label="Resistir para a Direita"
          >
            <span className="gl">▶</span>
          </button>
        </div>

        {/* Botão de ação da pesca (lançar / fisgar / recolher / coletar) */}
        <button
          id="fishing-btn-action"
          className="pn ab fishing-action-btn"
          aria-label="Ação de pesca"
          title="Lançar / Recolher (Espaço)"
        >
          <span id="fishing-btn-icon" className="fishing-btn-icon">🎣</span>
          <span id="fishing-btn-label">LANÇAR</span>
          <kbd>Espaço</kbd>
        </button>
      </div>

      {/* Toast de Notificação de Ordens */}
      <div
        id="order-toast"
        className="pn"
      >
        <span>📜</span>
      </div>

      {/* Overlay do Menu Radial Pirata Low-Poly */}
      <div
        id="radial-orders-overlay"
        className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center select-none gap-3 touch-none"
        style={{ display: 'none' }}
      >
        {/* Título do Menu */}
        <div className="radial-plank">
          <div id="radial-title">ORDENS DO CAPITÃO</div>
        </div>

        {/* Roda Radial SVG */}
        <div className="relative flex items-center justify-center">
          <svg
            id="radial-wheel"
            viewBox="-205 -205 410 410"
            className="w-[min(78vmin,580px)] h-[min(78vmin,580px)] overflow-visible touch-none"
          >
            <g id="gta-slices-group"></g>
          </svg>

          {/* Centro Dividido (Menu Principal) - IDs mantidos para retrocompatibilidade */}
          <div
            id="radial-hub-split"
            className="gta-center-hub-split hidden absolute pointer-events-none"
            style={{ display: 'none' }}
          >
            <button
              id="radial-hub-top"
              className="gta-center-hub-button hidden"
            >
              <span>MENU</span>
            </button>
            <button
              id="radial-hub-bottom"
              className="gta-center-hub-button hidden"
            >
              <span>FECHAR</span>
            </button>
          </div>

          {/* Centro Único (Submenus / Inventário) - IDs mantidos para retrocompatibilidade */}
          <button
            id="radial-hub-center"
            className="gta-center-hub-button hidden absolute pointer-events-none"
            style={{ display: 'none' }}
          >
            <span id="radial-hub-icon" className="hidden">↩</span>
            <span id="radial-hub-label" className="hidden">VOLTAR</span>
          </button>
        </div>

        {/* Banner Descritivo da Seleção Atual */}
        <div className="radial-plank">
          <div id="radial-hub-desc">
            Selecione uma ordem com o cursor ou joystick.
          </div>
        </div>

        {/* Joystick Virtual para Dispositivos de Toque */}
        <div
          id="joy-right-base"
          className="fixed w-24 h-24 rounded-full border-2 border-white/30 bg-black/40 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-50"
          style={{ display: 'none' }}
        >
          <div
            id="joy-right-knob"
            className="absolute top-1/2 left-1/2 w-10 h-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFD400] border-2 border-black shadow-md"
          />
        </div>
      </div>

      {/* Modal do Bestiário Náutico */}
      <div
        id="bestiary-modal"
        style={{ display: 'none' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) bestiaryModal.close();
        }}
      >
        <div className="pn" id="bp">
          <div className="hd">
            <div dangerouslySetInnerHTML={{ __html: icSvg('book', 34) }} />
            <div>
              <h1>BESTIÁRIO NÁUTICO</h1>
              <small>15 espécies catalogadas nas águas</small>
            </div>
            <div
              className="pn ab"
              onClick={() => bestiaryModal.close()}
              style={{ width: '42px', height: '42px', cursor: 'pointer' }}
              title="Fechar (Esc)"
              dangerouslySetInnerHTML={{ __html: icSvg('x', 22) }}
            />
          </div>

          <div
            id="bestiary-list"
          >
            {/* Cards preenchidos dinamicamente por BestiaryModal.render() */}
          </div>
        </div>
      </div>
    </>
  );
};

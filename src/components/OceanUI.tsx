import React, { Suspense, lazy, useState, useEffect } from 'react';
import { initHudEventListeners } from '../player/playerController';
import { NavTelemetry } from '../ocean/OceanScene';
import { fishingSystem } from '../world/fishing';
import { playerEquipment } from '../ship/playerEquipment';
import { toggleRadialMenu } from '../ui/radialOrders';
import { setupCannonMenu } from '../ui/radial/cannonMenu';
import { BestiaryModal } from './BestiaryModal';
import { RadialMenuOverlay } from './RadialMenuOverlay';
import { OrderToast } from './OrderToast';
import { useRadialKeyboard } from './useRadialKeyboard';
import { CannonHud } from './CannonHud';
import { FishingHud } from './FishingHud';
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

  useRadialKeyboard();

  // Os botões de ordens, inventário e canhões só aparecem se o jogo está em andamento quando a interface monta
  // (a visibilidade nunca foi reavaliada depois disso).
  const [radialButtonsDisplay] = useState(() => (GAME.state === 'PLAY' && GAME.canControl ? 'flex' : 'none'));

  // Montagem única: liga a interface e os controles e os solta ao desmontar.
  useEffect(() => {
    initHudEventListeners();
    fishingSystem.init();
    setupCannonMenu();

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

      {/* Bússola Náutica do Vento (Canto Superior Direito); o casco aparece no anel, sem painel à parte */}
      <WindCompassHUD
        navTelemetry={navTelemetry}
        hullIntegrity={hullIntegrity}
        wood={wood}
        windSpeed={windSpeed}
        windDirDeg={windDirDeg}
      />

      {/* Botões de Ação Empilhados no Canto Superior Esquerdo (Ajustes no topo, depois Ordens, Inventário, Canhões) */}
      <div id="acts" onPointerDown={(e) => e.stopPropagation()}>
        <button
          id="btn-open-settings"
          onClick={() => {
            setSettingsInitialTab('controls');
            setShowSettingsModal(true);
          }}
          className="pn ab flex flex-col items-center justify-center"
          title="Ajustes de Controles, Joysticks & Jogo (⚙️ / F2)"
        >
          <span className="text-xl leading-none select-none">⚙️</span>
          <kbd>F2</kbd>
        </button>
        <button
          id="btn-radial-orders"
          style={{ display: radialButtonsDisplay }}
          onClick={(e) => {
            e.stopPropagation();
            toggleRadialMenu('main');
          }}
          className="pn ab flex flex-col items-center justify-center"
          title="Ordens do Capitão (Q)"
        >
          <span dangerouslySetInnerHTML={{ __html: icSvg('center', 32) }} />
          <kbd>Q</kbd>
        </button>
        <button
          id="btn-radial-inventory"
          style={{ display: radialButtonsDisplay }}
          onClick={(e) => {
            e.stopPropagation();
            toggleRadialMenu('inventory');
          }}
          className="pn ab flex flex-col items-center justify-center"
          title="Inventário & Mochila (Tab)"
        >
          <span dangerouslySetInnerHTML={{ __html: icSvg('bag', 32) }} />
          <kbd>Tab</kbd>
        </button>
        <button
          id="btn-radial-cannons"
          style={{ display: radialButtonsDisplay }}
          onClick={(e) => {
            e.stopPropagation();
            toggleRadialMenu('cannons');
          }}
          className="pn ab flex flex-col items-center justify-center"
          title="Canhões (C)"
        >
          <span dangerouslySetInnerHTML={{ __html: icSvg('cannon', 32) }} />
          <kbd>C</kbd>
        </button>
      </div>

      <CannonHud />

      {/* Vinheta embaixo d'água (liga com body.underwater) */}
      <div id="uw-ov" />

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
          className="fixed z-[var(--z-controls)] pointer-events-auto flex flex-col gap-2 select-none"
          style={{
            right: 'max(14px, var(--sa-right))',
            bottom: 'calc(max(24px, var(--sa-bottom)) + clamp(56px, 13vmin, 72px) + 10px)',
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
          className="pn fixed z-[var(--z-controls)] pointer-events-auto rounded-full flex flex-col items-center justify-center cursor-pointer transition-transform active:scale-90 bg-[#ffc247] select-none shadow-2xl"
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

      {/* Mergulho: botão de afundar/descer (só nadando no mar) e o fôlego. Mostrados por `updDiveHud`. */}
      {isFpv && (
        <button
          id="btn-dive"
          onPointerDown={(e) => {
            e.stopPropagation();
            interactionState.tDive = true;
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            interactionState.tDive = false;
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            interactionState.tDive = false;
          }}
          onPointerLeave={() => {
            interactionState.tDive = false;
          }}
          className="pn pointer-events-auto rounded-full flex-col items-center justify-center cursor-pointer transition-transform active:scale-90 select-none shadow-2xl"
          title="Mergulhar / Descer (C)"
        >
          <span className="text-2xl leading-none">🤿</span>
          <span className="dive-label btn-label-desktop text-[10px] font-black tracking-wide text-[#231009] mt-0.5">MERGULHO</span>
        </button>
      )}
      {isFpv && (
        <div id="o2" className="pn" aria-label="Fôlego">
          <span>🫧</span>
          <i>
            <u />
          </i>
        </div>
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
      <FishingHud />

      <OrderToast />

      <RadialMenuOverlay />

      <BestiaryModal />
    </>
  );
};

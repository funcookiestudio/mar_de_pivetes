import { Profiler, useEffect, useRef, useState } from 'react';
import { countRender, onReactRender } from './debug/offLoop';
import { OceanScene, NavTelemetry, TerrainStats } from './ocean/OceanScene';
import { OceanUI } from './components/OceanUI';
import { PerfOverlay } from './components/PerfOverlay';
import { FpsCounter } from './components/FpsCounter';
import { BuildBadge } from './components/BuildBadge';
import { OnlineHud } from './components/OnlineHud';
import { MultiplayerStart } from './components/MultiplayerStart';
import type { NetClient } from './net/client';
import { TuningPanel } from './components/TuningPanel';
import { cameraState, GAME, anchorState } from './core/state';
import { showOrderToast } from './ui/radialOrders';
import { initForceFullscreenOnTouch } from './core/fullscreen';
import { RotateNotice } from './components/RotateNotice';
import { START } from './core/startConditions';
import { LoadingScreen } from './components/LoadingScreen';
import { netClient, netServerUrl } from './net/net';
import { navChanged, nextHour, terrainStatsChanged } from './ocean/telemetryDiff';
import { loadingState, type LoadingState } from './ocean/warmupProgress';

const WORLD_STORAGE_KEY = 'mar-de-pivetes:world';

export default function App() {
  // Renders do App por 10 s no histórico do painel de desempenho (vale em produção, ao contrário do Profiler)
  countRender('App');
  const containerRef = useRef<HTMLDivElement>(null);
  const oceanSceneRef = useRef<OceanScene | null>(null);

  const [hour, setHour] = useState<number>(6.0);
  const [autoTime, setAutoTime] = useState<boolean>(true);
  const [dayDuration, setDayDuration] = useState<number>(300);
  const [waveHeight, setWaveHeight] = useState<number>(START.waveHeight);
  const [choppiness, setChoppiness] = useState<number>(START.choppiness);
  const [foam, setFoam] = useState<number>(1.0);
  const [autoCamera, setAutoCamera] = useState<boolean>(true);
  const [windSpeed, setWindSpeed] = useState<number>(START.windSpeed);
  const [windDirDeg, setWindDirDeg] = useState<number>(0);
  const [windAuto, setWindAuto] = useState<boolean>(false);
  const [windGustiness, setWindGustiness] = useState<number>(0.5);
  const [isFpv, setIsFpv] = useState<boolean>(false);
  const [navTelemetry, setNavTelemetry] = useState<NavTelemetry | undefined>(undefined);
  const [hullIntegrity, setHullIntegrity] = useState<number>(100);
  const [bodyIntegrity, setBodyIntegrity] = useState<number>(100);
  const [wood, setWood] = useState<number>(GAME.wood);
  /** Tela de carregamento (progresso medido da pré-compilação dos shaders); null quando o jogo começou. */
  const [startVisible, setStartVisible] = useState(() => !!netServerUrl());
  const [loading, setLoading] = useState<LoadingState | null>(() => loadingState('world', 0, 1));

  // Estado das ferramentas de relevo e deformação
  const [terrainTool, setTerrainTool] = useState<'none' | 'dig' | 'fill' | 'boom'>('none');
  const [terrainRadius, setTerrainRadius] = useState<number>(0.5);
  const [terrainStats, setTerrainStats] = useState<TerrainStats>({ chunks: 0, edits: 0 });

  useEffect(() => {
    const interval = setInterval(() => {
      setHullIntegrity((prev) => (prev !== GAME.hp ? GAME.hp : prev));
      setBodyIntegrity((prev) => (prev !== GAME.body ? GAME.body : prev));
      setWood((prev) => (prev !== GAME.wood ? GAME.wood : prev));
    }, 100);

    const repairInterval = setInterval(() => {
      if (GAME.isRepairing) {
        if (anchorState.t <= 0.5) {
          GAME.isRepairing = false;
          showOrderToast('Reparos interrompidos: O navio começou a se mover!');
        } else if (GAME.hp >= 100 && GAME.rig >= 100) {
          GAME.isRepairing = false;
          showOrderToast('Capitão: Reparos concluídos!');
        } else if (GAME.wood < 0.5) {
          GAME.isRepairing = false;
          showOrderToast('Reparos interrompidos: Acabou a madeira!');
        } else {
          // Online a sala repara (casco, depois velame) e devolve o estado; sozinho o casco sobe aqui
          if (GAME.online) netClient()?.sendRepair();
          else GAME.hp = Math.min(100, GAME.hp + 1);
          GAME.wood -= 0.5;
          setHullIntegrity(GAME.hp);
          setWood(GAME.wood);
        }
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      clearInterval(repairInterval);
    };
  }, []);

  // Multiplayer: com servidor, a tela de início (`MultiplayerStart`) conecta depois de "Zarpar"; sem, o jogo segue sozinho
  const [net, setNet] = useState<NetClient | null>(null);

  useEffect(() => {
    const cleanupFullscreen = initForceFullscreenOnTouch();
    return () => {
      cleanupFullscreen();
    };
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const scene = new OceanScene(containerRef.current, {
      initialHour: 6.0,
      waveHeight: START.waveHeight,
      choppiness: START.choppiness,
      initialWindSpeed: START.windSpeed,
      foam: 1.0,
      dayDurationSec: 300,
      autoCamera: true,
      autoTime: true,
      onTimeUpdate: (currentHour) => {
        setHour((prev) => nextHour(prev, currentHour));
      },
      onNavUpdate: (telemetry) => {
        // Só re-renderiza quando algo exibido muda (valores contínuos quantizados)
        setNavTelemetry((prev) => (navChanged(prev, telemetry) ? telemetry : prev));
        if (telemetry.isFpv !== undefined) {
          setIsFpv((prev) => (prev !== telemetry.isFpv ? telemetry.isFpv! : prev));
        }
      },
      onFpvChange: (fpv) => {
        setIsFpv((prev) => (prev !== fpv ? fpv : prev));
      },
      onTerrainUpdate: (stats) => {
        setTerrainStats((prev) => (terrainStatsChanged(prev, stats) ? stats : prev));
      },
      onLoading: setLoading
    });

    oceanSceneRef.current = scene;

    return () => {
      scene.dispose();
      oceanSceneRef.current = null;
    };
  }, []);

  const handleHourChange = (newHour: number) => {
    setHour(newHour);
    oceanSceneRef.current?.setTimeOfDay(newHour);
  };

  const handleAutoTimeChange = (auto: boolean) => {
    setAutoTime(auto);
    oceanSceneRef.current?.setAutoTime(auto);
  };

  const handleDayDurationChange = (dur: number) => {
    setDayDuration(dur);
    oceanSceneRef.current?.setDayDuration(dur);
  };

  const handleWaveHeightChange = (height: number) => {
    setWaveHeight(height);
    oceanSceneRef.current?.setWaveHeight(height);
  };

  const handleChoppinessChange = (chop: number) => {
    setChoppiness(chop);
    oceanSceneRef.current?.setChoppiness(chop);
  };

  const handleFoamChange = (newFoam: number) => {
    setFoam(newFoam);
    oceanSceneRef.current?.setFoam(newFoam);
  };

  const handleAutoCameraChange = (auto: boolean) => {
    setAutoCamera(auto);
    oceanSceneRef.current?.setAutoCamera(auto);
  };

  const handleWindSpeedChange = (speed: number) => {
    setWindSpeed(speed);
    oceanSceneRef.current?.setWindSpeed(speed);
  };

  const handleWindDirChange = (deg: number) => {
    setWindDirDeg(deg);
    oceanSceneRef.current?.setWindDirection(deg);
  };

  const handleWindAutoChange = (auto: boolean) => {
    setWindAuto(auto);
    oceanSceneRef.current?.setWindAuto(auto);
  };

  const handleWindGustinessChange = (gust: number) => {
    setWindGustiness(gust);
    oceanSceneRef.current?.setWindGustiness(gust);
  };

  const handleToggleFpv = () => {
    oceanSceneRef.current?.toggleFpv();
    setIsFpv(cameraState.fpv);
  };

  const handleTerrainToolChange = (tool: 'none' | 'dig' | 'fill' | 'boom') => {
    setTerrainTool(tool);
    oceanSceneRef.current?.setTerrainTool(tool);
    const newRadius = tool === 'boom' ? 1.5 : 0.5;
    setTerrainRadius(newRadius);
    oceanSceneRef.current?.setTerrainRadius(newRadius);
  };

  const handleTerrainRadiusChange = (radius: number) => {
    setTerrainRadius(radius);
    oceanSceneRef.current?.setTerrainRadius(radius);
  };

  const handleResetTerrainWorld = () => {
    oceanSceneRef.current?.resetTerrainWorld();
  };

  const handleSaveTerrainWorld = (): boolean => {
    const json = oceanSceneRef.current?.exportTerrainWorld();
    if (!json) return false;
    try {
      localStorage.setItem(WORLD_STORAGE_KEY, json);
      return true;
    } catch {
      return false;
    }
  };

  const handleLoadTerrainWorld = (): boolean => {
    try {
      const json = localStorage.getItem(WORLD_STORAGE_KEY);
      return json ? oceanSceneRef.current?.importTerrainWorld(json) ?? false : false;
    } catch {
      return false;
    }
  };

  const handleToggleAnchor = () => {
    oceanSceneRef.current?.toggleAnchor();
  };

  const handleCenterHelm = () => {
    oceanSceneRef.current?.centerHelm();
  };

  const handleSetAllSails = (target: number) => {
    oceanSceneRef.current?.setAllSails(target);
  };

  const handleResetCamera = () => {
    oceanSceneRef.current?.resetCameraBehindShip();
  };

  const handleZoomCamera = (factor: number) => {
    oceanSceneRef.current?.zoomCamera(factor);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#050b1c] select-none">
      <div ref={containerRef} className="absolute inset-0 w-full h-full" />
      <RotateNotice />
      <Profiler id="OceanUI" onRender={onReactRender}>
      <OceanUI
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
        isFpv={isFpv}
        navTelemetry={navTelemetry}
        hullIntegrity={hullIntegrity}
        playerIntegrity={bodyIntegrity}
        wood={wood}
        terrainTool={terrainTool}
        terrainRadius={terrainRadius}
        terrainStats={terrainStats}
        onHourChange={handleHourChange}
        onAutoTimeChange={handleAutoTimeChange}
        onDayDurationChange={handleDayDurationChange}
        onWaveHeightChange={handleWaveHeightChange}
        onChoppinessChange={handleChoppinessChange}
        onFoamChange={handleFoamChange}
        onAutoCameraChange={handleAutoCameraChange}
        onWindSpeedChange={handleWindSpeedChange}
        onWindDirChange={handleWindDirChange}
        onWindAutoChange={handleWindAutoChange}
        onWindGustinessChange={handleWindGustinessChange}
        onToggleFpv={handleToggleFpv}
        onTerrainToolChange={handleTerrainToolChange}
        onTerrainRadiusChange={handleTerrainRadiusChange}
        onResetTerrainWorld={handleResetTerrainWorld}
        onSaveTerrainWorld={handleSaveTerrainWorld}
        onLoadTerrainWorld={handleLoadTerrainWorld}
        onToggleAnchor={handleToggleAnchor}
        onCenterHelm={handleCenterHelm}
        onSetAllSails={handleSetAllSails}
        onResetCamera={handleResetCamera}
        onZoomCamera={handleZoomCamera}
      />
      </Profiler>
      <Profiler id="PerfOverlay" onRender={onReactRender}>
        <PerfOverlay />
      </Profiler>
      <FpsCounter />
      <BuildBadge />
      <Profiler id="OnlineHud" onRender={onReactRender}>
        <OnlineHud client={net} />
      </Profiler>
      <TuningPanel />
      <MultiplayerStart loading={loading !== null} onClient={setNet} onVisible={setStartVisible} />
      {loading !== null && !startVisible && <LoadingScreen state={loading} />}
    </div>
  );
}

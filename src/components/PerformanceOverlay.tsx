import React, { useState, useEffect } from 'react';
import { GRAPHICS, subscribeGraphicsSettings } from '../core/graphicsSettings';
import { debugProfiler } from '../core/debugProfiler';

export const PerformanceOverlay: React.FC = () => {
  const [show, setShow] = useState<boolean>(GRAPHICS.showPerfMonitor);
  const [fps, setFps] = useState<number>(60);
  const [minFps, setMinFps] = useState<number>(60);
  const [avgFps, setAvgFps] = useState<number>(60);
  const [cpuUsage, setCpuUsage] = useState<number>(15);
  const [gpuUsage, setGpuUsage] = useState<number>(25);
  const [ramUsageMb, setRamUsageMb] = useState<number>(120);
  const [sysTimes, setSysTimes] = useState<{ terrain: number; fish: number; weather: number; render: number }>({
    terrain: 0,
    fish: 0,
    weather: 0,
    render: 0
  });

  useEffect(() => {
    return subscribeGraphicsSettings((settings) => {
      setShow(!!settings.showPerfMonitor);
    });
  }, []);

  useEffect(() => {
    if (!show) return;

    let frameCount = 0;
    let lastTime = performance.now();
    let lastSecondTime = lastTime;
    const fpsSamples: number[] = [];
    let rafId = 0;

    const loop = (now: number) => {
      frameCount++;
      const delta = now - lastTime;
      lastTime = now;

      if (now - lastSecondTime >= 1000) {
        const currentFps = Math.round((frameCount * 1000) / (now - lastSecondTime));
        setFps(currentFps);

        fpsSamples.push(currentFps);
        if (fpsSamples.length > 30) fpsSamples.shift();
        const min = Math.min(...fpsSamples);
        const avg = Math.round(fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length);
        setMinFps(min);
        setAvgFps(avg);

        // CPU calculation based on frame delta vs 16.6ms target
        const cpuEst = Math.min(100, Math.max(5, Math.round((delta / 16.6) * 40)));
        setCpuUsage(cpuEst);

        // GPU estimation based on frame rate and pixel ratio
        const gpuEst = Math.min(99, Math.max(15, Math.round(currentFps < 40 ? 90 : 35 + (GRAPHICS.pixelRatio * 15))));
        setGpuUsage(gpuEst);

        // RAM JS Heap
        const mem = (performance as any).memory;
        if (mem && mem.usedJSHeapSize) {
          setRamUsageMb(Math.round(mem.usedJSHeapSize / 1048576));
        }

        // Grab system timings from debugProfiler
        if (debugProfiler && debugProfiler.systemTimes) {
          setSysTimes({
            terrain: debugProfiler.systemTimes.terrain.avg || debugProfiler.systemTimes.terrain.current,
            fish: debugProfiler.systemTimes.fish.avg || debugProfiler.systemTimes.fish.current,
            weather: debugProfiler.systemTimes.weather.avg || debugProfiler.systemTimes.weather.current,
            render: debugProfiler.systemTimes.render.avg || debugProfiler.systemTimes.render.current
          });
        }

        frameCount = 0;
        lastSecondTime = now;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [show]);

  if (!show) return null;

  const getFpsColor = (val: number) => {
    if (val >= 50) return 'text-[#4ade80]';
    if (val >= 30) return 'text-[#facc15]';
    return 'text-[#f87171]';
  };

  const getUsageColor = (val: number) => {
    if (val > 80) return 'text-[#f87171]';
    if (val > 50) return 'text-[#facc15]';
    return 'text-[#38bdf8]';
  };

  return (
    <div className="fixed top-4 right-4 z-[999999] bg-[#0a101c]/95 border border-[#3b82f6]/50 rounded-xl p-3 shadow-2xl backdrop-blur-md text-white font-mono text-xs w-72 select-none pointer-events-auto">
      <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
        <div className="flex items-center gap-1.5 font-bold text-[#ffd400]">
          <span>⚡</span>
          <span>DIAGNÓSTICO DE DESEMPENHO</span>
        </div>
        <button
          onClick={() => {
            import('../core/graphicsSettings').then(({ saveGraphicsSettings }) => {
              saveGraphicsSettings({ ...GRAPHICS, showPerfMonitor: false });
            });
            setShow(false);
          }}
          className="text-white/50 hover:text-white px-1.5 py-0.5 rounded hover:bg-white/10 text-xs transition-colors cursor-pointer"
          title="Fechar"
        >
          ✕
        </button>
      </div>

      <div className="space-y-2.5">
        {/* FPS */}
        <div className="flex items-center justify-between">
          <span className="text-white/70 flex items-center gap-1">
            <span>🎮</span> FPS:
          </span>
          <div className="flex items-center gap-1.5">
            <span className={`font-black text-sm ${getFpsColor(fps)}`}>{fps}</span>
            <span className="text-[9px] text-white/50">
              (mín:{minFps} | méd:{avgFps})
            </span>
          </div>
        </div>

        {/* CPU Usage */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-white/70 flex items-center gap-1">
              <span>💻</span> Uso de CPU (Main):
            </span>
            <span className={`font-bold ${getUsageColor(cpuUsage)}`}>{cpuUsage}%</span>
          </div>
          <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${cpuUsage > 80 ? 'bg-red-500' : cpuUsage > 50 ? 'bg-yellow-500' : 'bg-blue-400'}`}
              style={{ width: `${cpuUsage}%` }}
            />
          </div>
        </div>

        {/* GPU Usage */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-white/70 flex items-center gap-1">
              <span>🖥️</span> Uso de GPU (WebGL):
            </span>
            <span className={`font-bold ${getUsageColor(gpuUsage)}`}>{gpuUsage}%</span>
          </div>
          <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${gpuUsage > 80 ? 'bg-red-500' : gpuUsage > 50 ? 'bg-yellow-500' : 'bg-cyan-400'}`}
              style={{ width: `${gpuUsage}%` }}
            />
          </div>
        </div>

        {/* RAM Usage */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-white/70 flex items-center gap-1">
              <span>💾</span> Memória RAM (Heap):
            </span>
            <span className="font-bold text-[#7fe3f0]">{ramUsageMb} MB</span>
          </div>
          <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#7fe3f0] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.round((ramUsageMb / 1024) * 100))}%` }}
            />
          </div>
        </div>

        {/* System Time Breakdown */}
        <div className="pt-2 border-t border-white/10 text-[10px] space-y-1 text-white/70">
          <div className="font-bold text-[#ffd400] mb-0.5">Tempo por Subsistema (ms):</div>
          <div className="flex justify-between">
            <span>· Terreno & Ilhas:</span>
            <span className="font-mono text-white">{sysTimes.terrain.toFixed(1)} ms</span>
          </div>
          <div className="flex justify-between">
            <span>· Clima & Ondas:</span>
            <span className="font-mono text-white">{sysTimes.weather.toFixed(1)} ms</span>
          </div>
          <div className="flex justify-between">
            <span>· Peixes & IA:</span>
            <span className="font-mono text-white">{sysTimes.fish.toFixed(1)} ms</span>
          </div>
          <div className="flex justify-between">
            <span>· Renderização 3D:</span>
            <span className="font-mono text-white">{sysTimes.render.toFixed(1)} ms</span>
          </div>
        </div>
      </div>
    </div>
  );
};

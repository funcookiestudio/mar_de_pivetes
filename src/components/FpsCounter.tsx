import React, { useEffect, useState } from 'react';
import { GRAPHICS, subscribeGraphicsSettings } from '../core/graphicsSettings';
import { getPerfSnapshot, subscribePerf } from '../debug/perfMetrics';

/** Contador de FPS no canto (Ajustes → Gráficos → Mostrar FPS). Atualiza 2x por segundo. */
export const FpsCounter: React.FC = () => {
  const [on, setOn] = useState(GRAPHICS.showFps);
  const [fps, setFps] = useState<number | null>(null);

  useEffect(() => subscribeGraphicsSettings((g) => setOn(g.showFps)), []);

  useEffect(() => {
    if (!on) return;
    let last = 0;
    return subscribePerf(() => {
      const now = performance.now();
      if (now - last < 500) return;
      last = now;
      const s = getPerfSnapshot();
      if (s) setFps(s.fps);
    });
  }, [on]);

  if (!on) return null;
  return (
    <div
      style={{
        position: 'fixed',
        top: 4,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 50,
        pointerEvents: 'none',
        font: '600 11px ui-monospace, Menlo, monospace',
        color: '#fff',
        background: 'rgba(0,0,0,0.45)',
        padding: '1px 6px',
        borderRadius: 4
      }}
    >
      {fps ?? '--'} FPS
    </div>
  );
};

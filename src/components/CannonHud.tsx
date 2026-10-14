import React, { useEffect, useState } from 'react';
import { fireCannon, toggleCannonAim } from '../ui/cannonInput';
import { readCannonHud, sameCannonHud, type CannonHudView, type CannonSideView } from '../ui/cannonHudView';

const FireButton: React.FC<{ id: string; label: string; side: 1 | -1; view: CannonSideView }> = ({ id, label, side, view }) => (
  <button
    id={id}
    className={`pn cn-btn${view.cooldown ? ' cd' : ''}`}
    onPointerDown={(e) => {
      e.stopPropagation();
      fireCannon(side);
    }}
  >
    <b>{label}</b>
    <span className="cn-stage">{view.stage}</span>
    <i className="cn-bar">
      <u style={{ width: `${view.progress}%` }}></u>
    </i>
  </button>
);

/** HUD de disparo dos canhões. Lê o estado do jogo a cada quadro e só redesenha quando algo muda. */
export const CannonHud: React.FC = () => {
  const [view, setView] = useState<CannonHudView | null>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const next = readCannonHud();
      setView((prev) => (sameCannonHud(prev, next) ? prev : next));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!view) return null;

  return (
    <div id="cannon-hud" className="on">
      <div id="cannon-angles">{view.angles}</div>
      <div id="cannon-row">
        {view.port && <FireButton id="cannon-fire-port" label="BB" side={1} view={view.port} />}
        {view.showAim && (
          <button
            id="cannon-aim-toggle"
            className={`pn cn-aim${view.aimOn ? ' on' : ''}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              toggleCannonAim();
            }}
          >
            <b>MIRA</b>
            <span className="cn-aim-sub">LEME</span>
          </button>
        )}
        {view.star && <FireButton id="cannon-fire-star" label="EB" side={-1} view={view.star} />}
      </div>
    </div>
  );
};

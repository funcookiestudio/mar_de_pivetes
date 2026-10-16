import React, { useRef } from 'react';
import { fishingSystem } from '../world/fishing';
import { actionButtonDown, actionButtonUp, fightStickEnd, fightStickMove } from '../world/fishing/buttons';
import { readFishingHud, sameFishingHud, type FightStickView } from '../world/fishing/hudView';
import { useFrameSnapshot } from './useFrameSnapshot';

const read = () => readFishingHud(fishingSystem);

/** Raio (px) do analógico da briga: arrastar isso a partir de onde o dedo tocou dá resistência total. */
const STICK_RADIUS = 46;

/** Props de um botão que segura enquanto o ponteiro está em cima e solta ao sair ou cancelar. */
const holdProps = (down: () => void, up: () => void) => {
  const onUp = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    up();
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      down();
    },
    onPointerUp: onUp,
    onPointerCancel: onUp,
    onPointerLeave: onUp,
  };
};

/**
 * Analógico da briga, no canto inferior esquerdo. Na arrancada o peixe arrasta o botão central para o lado da fuga
 * (esquerda, direita ou para cima, quando foge para longe) e o jogador puxa para o lado contrário. No toque, o
 * polegar pode encostar em qualquer ponto da metade esquerda; essa área também impede andar durante a briga.
 */
const FightStick: React.FC<{ s: FightStickView }> = ({ s }) => {
  const origin = useRef<{ id: number; x: number; y: number } | null>(null);
  const end = (e: React.PointerEvent) => {
    if (origin.current?.id !== e.pointerId) return;
    origin.current = null;
    fightStickEnd(fishingSystem);
  };
  const cls = `fight-stick${s.running ? ' running' : ''}${s.ok ? ' ok' : ''}`;
  const stick = (
    <div className={cls} aria-hidden="true">
      {s.running && !s.ok && (
        <i className="fight-stick-need" style={{ transform: `translate(${s.needX * 58}px, ${s.needY * 58}px) rotate(${Math.atan2(s.needY, s.needX)}rad)` }} />
      )}
      <b className="fight-stick-knob" style={{ transform: `translate(${s.knobX * STICK_RADIUS}px, ${s.knobY * STICK_RADIUS}px)` }} />
    </div>
  );
  if (!s.interactive) return <div id="fight-stick-zone" className="passive">{stick}</div>;
  return (
    <div
      id="fight-stick-zone"
      role="group"
      aria-label="Analógico da briga: puxe para o lado contrário do peixe"
      onPointerDown={(e) => {
        if (origin.current) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        origin.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        fightStickMove(fishingSystem, 0, 0);
      }}
      onPointerMove={(e) => {
        const o = origin.current;
        if (!o || o.id !== e.pointerId) return;
        fightStickMove(fishingSystem, (e.clientX - o.x) / STICK_RADIUS, (e.clientY - o.y) / STICK_RADIUS);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {stick}
    </div>
  );
};

/** HUD da pesca: barra de tensão, analógico da briga e o botão de ação. */
export const FishingHud: React.FC = () => {
  const v = useFrameSnapshot(read, sameFishingHud);
  if (!v) return null;

  return (
    <>
      {v.stick.visible && <FightStick s={v.stick} />}
      <div id="fishing-hud" style={{ display: 'flex' }}>
        {/* Briga: só a tensão da linha; para onde o peixe puxa aparece no analógico. */}
        <div id="fishing-fight" style={{ display: v.fight ? 'flex' : 'none' }}>
          <div id="fishing-meters" className="pn iron" role="group" aria-label="Tensão da linha">
            <div id="fishing-tnb" className={`bar${v.tension.hot ? ' hot' : ''}`} title="Tensão da linha">
              <i id="fishing-tnf" style={{ width: `${v.tension.width}%`, background: v.tension.color }}></i>
            </div>
          </div>
        </div>

        <button
          id="fishing-btn-action"
          className={`pn ab fishing-action-btn${v.action.held ? ' active' : ''}`}
          style={v.action.alert ? ({ '--bg': 'linear-gradient(#ff6e6e 0 34%, #e03a3a 34% 67%, #a82020 67%)' } as React.CSSProperties) : undefined}
          aria-label="Ação de pesca"
          title="Lançar / Recolher (Espaço)"
          {...holdProps(() => actionButtonDown(fishingSystem), () => actionButtonUp(fishingSystem))}
        >
          <span id="fishing-btn-icon" className="fishing-btn-icon">{v.action.icon}</span>
          <span id="fishing-btn-label">{v.action.label}</span>
          <kbd>Espaço</kbd>
        </button>
      </div>
    </>
  );
};

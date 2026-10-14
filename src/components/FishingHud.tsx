import React from 'react';
import { fishingSystem } from '../world/fishing';
import { actionButtonDown, actionButtonUp, sideButtonDown, sideButtonUp } from '../world/fishing/buttons';
import { readFishingHud, sameFishingHud } from '../world/fishing/hudView';
import { useFrameSnapshot } from './useFrameSnapshot';

const read = () => readFishingHud(fishingSystem);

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

/** HUD da pesca: barras de arrancada e tensão, botões de resistir (toque) e o botão de ação. */
export const FishingHud: React.FC = () => {
  const v = useFrameSnapshot(read, sameFishingHud);
  if (!v) return null;

  const lateral = (side: -1 | 1, s: { visible: boolean; pulse: boolean; held: boolean }) => (
    <button
      id={side === -1 ? 'fishing-btn-left' : 'fishing-btn-right'}
      className={`pn ab cy rb fishing-lateral-btn${s.visible ? ' visible' : ''}${s.pulse ? ' pulse' : ''}${s.held ? ' active' : ''}`}
      aria-label={side === -1 ? 'Resistir para a Esquerda' : 'Resistir para a Direita'}
      {...holdProps(() => sideButtonDown(fishingSystem, side), () => sideButtonUp(fishingSystem, side))}
    >
      <span className="gl">{side === -1 ? '◀' : '▶'}</span>
    </button>
  );

  return (
    <div id="fishing-hud" style={{ display: 'flex' }}>
      <div id="fishing-box-lateral" className="pn iron bx" style={{ display: v.fight ? 'block' : 'none' }}>
        <small>ARRANCADA DO PEIXE</small>
        <div id="fishing-pwb" className="bar" style={{ opacity: v.fight ? 1 : 0 }}>
          <u></u>
          <i id="fishing-pwf" style={{ left: `${v.pull.left}%`, width: `${v.pull.width}%` }}></i>
        </div>
      </div>

      <div id="fishing-box-tension" className="pn iron bx" style={{ display: v.fight ? 'block' : 'none' }}>
        <small>
          <span>TENSÃO DA LINHA</span>
          <b id="fishing-tn-val" style={{ color: v.tension.textColor }}>{v.tension.text}</b>
        </small>
        <div id="fishing-tnb" className="bar" style={{ opacity: v.fight ? 1 : 0 }}>
          <i id="fishing-tnf" style={{ width: `${v.tension.width}%`, background: v.tension.color }}></i>
        </div>
      </div>

      <div id="fishing-fight-controls">
        {lateral(-1, v.left)}
        {lateral(1, v.right)}
      </div>

      <button
        id="fishing-btn-action"
        className={`pn ab fishing-action-btn${v.action.held ? ' active' : ''}`}
        style={v.action.bite ? ({ '--bg': 'linear-gradient(#ff6e6e 0 34%, #e03a3a 34% 67%, #a82020 67%)' } as React.CSSProperties) : undefined}
        aria-label="Ação de pesca"
        title="Lançar / Recolher (Espaço)"
        {...holdProps(() => actionButtonDown(fishingSystem), () => actionButtonUp(fishingSystem))}
      >
        <span id="fishing-btn-icon" className="fishing-btn-icon">{v.action.icon}</span>
        <span id="fishing-btn-label">{v.action.label}</span>
        <kbd>Espaço</kbd>
      </button>
    </div>
  );
};

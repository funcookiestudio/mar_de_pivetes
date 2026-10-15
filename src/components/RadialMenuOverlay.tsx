import React, { useSyncExternalStore } from 'react';
import { radialOverlayClick, radialPointerCancel, radialPointerDown, radialPointerMove, radialPointerUp } from '../ui/radial/pointerInput';
import { getRadialJoystick, getRadialView, subscribeRadial, subscribeRadialJoystick } from '../ui/radial/radialStore';
import { RadialScene } from './RadialScene';

/** Joystick virtual do menu radial (toque): base onde o dedo tocou e botão que acompanha o deslocamento. */
const RadialJoystickView: React.FC = () => {
  const j = useSyncExternalStore(subscribeRadialJoystick, getRadialJoystick, getRadialJoystick);
  return (
    <div
      id="joy-right-base"
      className="fixed w-24 h-24 rounded-full border-2 border-white/30 bg-black/40 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-[var(--z-modal)]"
      style={{ display: j.visible ? 'block' : 'none', left: j.x === null ? undefined : `${j.x}px`, top: j.y === null ? undefined : `${j.y}px` }}
    >
      <div
        id="joy-right-knob"
        className="absolute top-1/2 left-1/2 w-10 h-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFD400] border-2 border-black shadow-md"
        style={j.x === null ? undefined : { transform: `translate(calc(-50% + ${j.kx.toFixed(1)}px), calc(-50% + ${j.ky.toFixed(1)}px))` }}
      />
    </div>
  );
};

/**
 * Menu radial: título, roda (fatias desenhadas por `RadialScene`), centros, descrição e joystick. A seleção por
 * ponteiro e os centros ainda são imperativos (`ui/radial/setup.ts`, `selection.ts`) e procuram estes elementos
 * pelo id, por isso o overlay fica sempre montado e só muda o `display`.
 */
export const RadialMenuOverlay: React.FC = () => {
  const { open, title, nodes, desc } = useSyncExternalStore(subscribeRadial, getRadialView, getRadialView);

  return (
    <div
      id="radial-orders-overlay"
      className="fixed inset-0 z-[var(--z-controls)] bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center select-none gap-3 touch-none"
      style={{ display: open ? 'flex' : 'none' }}
      onPointerDown={radialPointerDown}
      onPointerMove={radialPointerMove}
      onPointerUp={radialPointerUp}
      onPointerCancel={radialPointerCancel}
      onClick={radialOverlayClick}
    >
      {/* Título do Menu */}
      <div className="radial-plank">
        <div id="radial-title">{title}</div>
      </div>

      {/* Roda Radial SVG */}
      <div className="relative flex items-center justify-center">
        <svg
          id="radial-wheel"
          viewBox="-205 -205 410 410"
          className="w-[min(78vmin,580px)] h-[min(78vmin,580px)] overflow-visible touch-none"
        >
          <g id="gta-slices-group">
            <RadialScene nodes={nodes} />
          </g>
        </svg>
      </div>

      {/* Banner Descritivo da Seleção Atual */}
      <div className="radial-plank">
        <div id="radial-hub-desc">{desc}</div>
      </div>

      <RadialJoystickView />
    </div>
  );
};

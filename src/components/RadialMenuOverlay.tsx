import React, { useSyncExternalStore } from 'react';
import { getRadialView, subscribeRadial } from '../ui/radial/radialStore';
import { RadialScene } from './RadialScene';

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
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center select-none gap-3 touch-none"
      style={{ display: open ? 'flex' : 'none' }}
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
        <div id="radial-hub-desc">{desc}</div>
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
  );
};

import React, { useEffect, useState } from 'react';
import { playerEquipment, type ToolKind } from '../ship/playerEquipment';
import { playerState } from '../core/state';
import { SHOVEL } from '../world/terrain/tools/toolRules';

interface ToolView {
  tool: ToolKind;
  mode: 'dig' | 'fill';
  dirt: number;
  ok: boolean;
  /** Nadando no mar (o botão de mergulho ocupa o mesmo lugar). */
  inWater: boolean;
}

const read = (): ToolView => ({
  tool: playerEquipment.currentTool,
  mode: playerEquipment.shovelMode,
  dirt: Math.round(playerEquipment.dirt),
  ok: playerEquipment.aim.ok,
  inWater: playerState.m === 'swim' && (playerState.dive || (playerState.wet && !playerState.onLand)),
});

const same = (a: ToolView, b: ToolView) =>
  a.tool === b.tool && a.mode === b.mode && a.dirt === b.dirt && a.ok === b.ok && a.inWater === b.inWater;

/** Troca entre cavar e aterrar (botão ou tecla R). */
const toggleMode = () => playerEquipment.equipTool('shovel', playerEquipment.shovelMode === 'dig' ? 'fill' : 'dig');

/**
 * Botões das ferramentas de terreno em primeira pessoa: ação (tocar usa, segurar repete) e, com a pá, a troca entre
 * cavar e aterrar com a carga de terra. No computador, o clique na tela faz o mesmo que o botão de ação.
 */
export const ToolHud: React.FC<{ isFpv: boolean }> = ({ isFpv }) => {
  const [v, setV] = useState<ToolView>(read);

  useEffect(() => {
    const id = window.setInterval(() => setV((prev) => {
      const next = read();
      return same(prev, next) ? prev : next;
    }), 150);
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyR' && !e.repeat && playerEquipment.currentTool === 'shovel') toggleMode();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
      playerEquipment.toolHeld = false;
    };
  }, []);

  if (!isFpv || v.tool === 'none' || v.inWater) return null;

  const release = (e: React.PointerEvent) => {
    e.stopPropagation();
    playerEquipment.toolHeld = false;
  };
  const isShovel = v.tool === 'shovel';
  const isPick = v.tool === 'pickaxe';
  const icon = isPick ? '⛏️' : !isShovel ? '💣' : v.mode === 'dig' ? '🪏' : '🏔️';
  const label = isPick ? 'PICAR' : !isShovel ? 'JOGAR' : v.mode === 'dig' ? 'CAVAR' : 'ATERRAR';
  const titles: Record<string, string> = {
    shovel: 'Usar a pá (clique / segure)',
    pickaxe: 'Quebrar pedra com a picareta (clique / segure)',
    bomb: 'Arremessar a bomba (clique)',
  };

  return (
    <>
      <button
        id="btn-tool"
        className={`pn rounded-full flex flex-col items-center justify-center select-none${v.ok ? '' : ' off'}`}
        title={titles[v.tool]}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          playerEquipment.toolHeld = true;
          playerEquipment.useTool();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
      >
        <span className="text-2xl leading-none">{icon}</span>
        <span className="text-[10px] font-black tracking-wide text-[#231009] mt-0.5">{label}</span>
      </button>
      {isShovel && (
        <button
          id="btn-tool-mode"
          className="pn rounded-full flex flex-col items-center justify-center select-none"
          title="Trocar entre cavar e aterrar (R)"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleMode();
          }}
        >
          <span className="text-[10px] font-black leading-none text-[#231009]">⇄ {v.mode === 'dig' ? 'ATERRAR' : 'CAVAR'}</span>
          <span className="text-[10px] font-black leading-none text-[#231009] mt-1">
            🪣 {v.dirt}/{SHOVEL.DIRT_CAP}
          </span>
        </button>
      )}
      {isPick && (
        <div id="btn-tool-mode" className="pn rounded-full flex flex-col items-center justify-center select-none" title="Carga de cascalho e terra">
          <span className="text-[10px] font-black leading-none text-[#231009]">CARGA</span>
          <span className="text-[10px] font-black leading-none text-[#231009] mt-1">
            🪣 {v.dirt}/{SHOVEL.DIRT_CAP}
          </span>
        </div>
      )}
    </>
  );
};

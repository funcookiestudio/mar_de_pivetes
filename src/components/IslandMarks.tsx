import React from 'react';
import { playerState, shipState } from '../core/state';
import { netClient, savedFaction } from '../net/net';
import {
  discoverNear, islandBearings, loadDiscovered, marksChanged, saveDiscovered, shipMark, SHIP_MARK, type IslandId, type IslandMark,
} from '../world/islands/compassMarks';

/** Glifos pequenos (viewBox 10x10, sem emoji). */
export function IslandGlyph({ id, discovered }: { id: IslandId | typeof SHIP_MARK; discovered: boolean }): React.ReactElement {
  const c = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  let g: React.ReactElement;
  if (!discovered) g = <text x="5" y="8" textAnchor="middle" fontSize="9" fontWeight="900" fill="currentColor" fontFamily="sans-serif">?</text>;
  else if (id === SHIP_MARK) g = <g {...c}><path d="M1.5 5.5h7L7.3 8H2.7z" fill="currentColor" /><path d="M5 1.5v4M5 1.8l2.6 2.4H5" /></g>;
  else if (id === 'caveira') g = <g {...c}><path d="M2 5a3 3 0 016 0c0 1.2-.6 1.8-1.2 2.2V9H3.2V7.2C2.6 6.8 2 6.2 2 5z" /><circle cx="3.9" cy="5" r=".6" /><circle cx="6.1" cy="5" r=".6" /></g>;
  else if (id === 'lua') g = <path {...c} d="M7 1.5A4 4 0 107.5 8.5 3.2 3.2 0 017 1.5z" />;
  else if (id === 'volcano') g = <g {...c}><path d="M1 9L4 3h2l3 6z" /><path d="M5 1.2c.8.8.8 1.4 0 2" /></g>;
  else if (id === 'kraken') g = <g {...c}><path d="M2 4a3 3 0 016 0" /><path d="M2.5 4c0 3-1 3-1 4.5M5 4v5M7.5 4c0 3 1 3 1 4.5" /></g>;
  else if (id === 'marinha') g = <g {...c}><circle cx="5" cy="2.2" r="1" /><path d="M5 3.2V9M2.5 5.5h5M2 7.5C2.5 9 4 9 5 9s2.5 0 3-1.5" /></g>;
  else g = <g {...c}><path d="M2.5 9V1.5" /><path d="M2.5 1.8h6L6.8 3.8l1.7 2H2.5" fill="currentColor" /></g>;
  return <svg viewBox="0 0 10 10" width="100%" height="100%" aria-hidden="true">{g}</svg>;
}

const POLL_MS = 250;
const DISCOVER_EVERY = 4; // ciclos: ~1 s

/** Calcula os marcadores a ~4 Hz e só mexe no estado do React quando algo visível muda. */
export function useIslandMarks(): { marks: IslandMark[]; headingDeg: number; offShip: boolean } {
  const [view, setView] = React.useState<{ marks: IslandMark[]; headingDeg: number; offShip: boolean }>({ marks: [], headingDeg: 0, offShip: false });
  React.useEffect(() => {
    const faction = netClient() ? savedFaction() : 'pirata';
    const known = loadDiscovered(faction);
    let prev: IslandMark[] | undefined;
    let prevOff = false;
    let tick = 0;
    const run = () => {
      const onFoot = playerState.m !== 'ship';
      if (tick++ % DISCOVER_EVERY === 0 && discoverNear(known, [{ x: shipState.px, z: shipState.pz }, ...(onFoot ? [{ x: playerState.wx, z: playerState.wz }] : [])])) saveDiscovered(known);
      const px = onFoot ? playerState.wx : shipState.px, pz = onFoot ? playerState.wz : shipState.pz;
      const marks = islandBearings(px, pz, shipState.hd, known);
      // Fora do navio (nadando ou na escada), a bússola também mostra onde ele está, a qualquer distância
      const offShip = playerState.m !== 'ship';
      if (offShip) marks.unshift(shipMark(px, pz, shipState.px, shipState.pz, shipState.hd));
      if (marksChanged(prev, marks) || offShip !== prevOff) {
        prev = marks;
        prevOff = offShip;
        setView({ marks, headingDeg: (shipState.hd * 180) / Math.PI, offShip });
      }
    };
    run();
    const t = setInterval(run, POLL_MS);
    return () => clearInterval(t);
  }, []);
  return view;
}

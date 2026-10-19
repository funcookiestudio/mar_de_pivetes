import React from 'react';
import { arcPath, RING, ringPoint, vitalColor, type Side } from './vitalsRing';

const clampPct = (v: number): number => Math.max(0, Math.min(100, v));

/** Distintivo escuro sobre o anel, na base de cada metade, com o ícone dentro. */
const Badge: React.FC<{ side: Side; color: string; children: React.ReactNode }> = ({ side, color, children }) => {
  const [x, y] = ringPoint(side, RING.from - 6);
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
      <circle r="7.4" fill="#0b1018" stroke={color} strokeWidth="1.4" />
      {children}
    </g>
  );
};

/** Anel duplo em volta da bússola (por fora do mostrador): jogador à esquerda, casco à direita. */
export const VitalsRing: React.FC<{ player: number; ship: number }> = ({ player, ship }) => {
  const p = clampPct(player);
  const s = clampPct(ship);
  const pc = vitalColor('player', p);
  const sc = vitalColor('ship', s);
  const half = (side: Side, pct: number, color: string, blink: boolean) => (
    <g>
      <path d={arcPath(side)} fill="none" stroke="rgba(8,13,21,0.82)" strokeWidth={RING.width + 1.6} strokeLinecap="round" />
      <path d={arcPath(side)} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={RING.width} strokeLinecap="round" />
      {pct > 0 && (
        <path
          d={arcPath(side, pct / 100)}
          fill="none"
          stroke={color}
          strokeWidth={RING.width}
          strokeLinecap="round"
          className={blink ? 'health-blink' : ''}
          style={{ transition: 'stroke 0.3s ease' }}
        />
      )}
    </g>
  );
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none" style={{ overflow: 'visible' }} data-testid="vitals-ring">
      {half('left', p, pc, p <= 15)}
      {half('right', s, sc, s <= 15)}
      <Badge side="left" color={pc}>
        <title>{`Vida do jogador: ${Math.round(p)}%`}</title>
        {/* Coração */}
        <path d="M0 4.2 C-5.6 0.2 -5 -3.9 -2.6 -3.9 C-1.2 -3.9 -0.3 -3 0 -2 C0.3 -3 1.2 -3.9 2.6 -3.9 C5 -3.9 5.6 0.2 0 4.2 Z" fill={pc} />
      </Badge>
      <Badge side="right" color={sc}>
        <title>{`Casco do navio: ${Math.round(s)}%`}</title>
        {/* Chaves cruzadas */}
        <g stroke={sc} strokeWidth="1.5" strokeLinecap="round" fill="none">
          <path d="M-3.8 3.8 L2.6 -2.6" />
          <path d="M3.8 3.8 L-2.6 -2.6" />
        </g>
        <g fill={sc}>
          <circle cx="3.1" cy="-3.1" r="1.9" />
          <circle cx="-3.1" cy="-3.1" r="1.9" />
        </g>
        <g fill="#0b1018">
          <path d="M3.1 -5.4 L3.1 -3.2 L4.6 -3.2 Z" />
          <path d="M-3.1 -5.4 L-3.1 -3.2 L-4.6 -3.2 Z" />
        </g>
      </Badge>
    </svg>
  );
};

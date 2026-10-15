import React from 'react';
import { BUILD, formatBuildDetails, formatBuildLabel } from '../core/buildInfo';

/** Selo discreto no centro da base da tela com o número da build, para acompanhar as atualizações no jogo. */
export const BuildBadge: React.FC = () => (
  <div
    className="fixed z-[var(--z-controls)] pointer-events-none select-none font-mono text-[11px] leading-none tracking-wide text-white/75"
    style={{
      left: '50%',
      transform: 'translateX(-50%)',
      bottom: 'max(4px, var(--sa-bottom))',
      textShadow: '0 1px 2px rgba(0,0,0,0.9)',
    }}
    title={formatBuildDetails(BUILD)}
    data-testid="build-badge"
  >
    {formatBuildLabel(BUILD)}
  </div>
);

import React from 'react';
import { BUILD, formatBuildDetails, formatBuildLabel } from '../core/buildInfo';

/** Selo discreto no canto inferior direito com o número da build, para acompanhar as atualizações no jogo. */
export const BuildBadge: React.FC = () => (
  <div
    className="fixed z-40 pointer-events-none select-none font-mono text-[11px] leading-none tracking-wide text-white/75"
    style={{
      right: 'max(8px, env(safe-area-inset-right, 0px))',
      bottom: 'max(4px, env(safe-area-inset-bottom, 0px))',
      textShadow: '0 1px 2px rgba(0,0,0,0.9)',
    }}
    title={formatBuildDetails(BUILD)}
    data-testid="build-badge"
  >
    {formatBuildLabel(BUILD)}
  </div>
);

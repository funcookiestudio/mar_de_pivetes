import React, { useEffect, useState } from 'react';
import { getNet, startNet } from '../net/client';

/** Selo discreto "online" (quantos jogadores e o ping) no multiplayer; some quando o jogo roda sem servidor. */
export const OnlineBadge: React.FC = () => {
  const [, force] = useState(0);

  useEffect(() => {
    const net = startNet();
    if (!net) return;
    return net.subscribe(() => force((n) => n + 1));
  }, []);

  const net = getNet();
  if (!net || (net.status !== 'online' && !net.error)) return null;
  const text = net.status === 'online' ? `● ${net.onlineCount} online · ${Math.round(net.clock.rtt)} ms` : `✕ ${net.error}`;
  return (
    <div
      className="fixed z-[var(--z-controls)] pointer-events-none select-none font-mono text-[11px] leading-none text-white/80"
      style={{ right: 'max(8px, var(--sa-right, 0px))', bottom: 'max(4px, var(--sa-bottom))', textShadow: '0 1px 2px rgba(0,0,0,0.9)' }}
      data-testid="online-badge"
      title={net.status === 'online' ? `Jogadores: ${[...net.remotes.values()].map((r) => r.info.name).join(', ') || 'só você'}` : net.error}
    >
      {text}
    </div>
  );
};

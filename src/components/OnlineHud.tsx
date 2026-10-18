import React, { useEffect, useState } from 'react';
import type { NetClient } from '../net/client';
import { MAX_PLAYERS, NAME_MAX } from '../net/protocol';
import { savedName, setPlayerName } from '../net/net';
import { FACTION_LABEL } from '../net/faction';
import { FACTION_STYLE } from '../ship/factionStyle';

const DOT = { online: '#4ade80', connecting: '#facc15', off: '#9ca3af' } as const;
const LABEL = { online: 'online', connecting: 'conectando…', off: 'offline' } as const;

/** Selo discreto ao lado do número da build: online/offline e quantos na sala; tocando, abre a lista de nomes e o campo do próprio nome. */
export const OnlineHud: React.FC<{ client: NetClient | null }> = ({ client }) => {
  const [, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(savedName);

  useEffect(() => client?.subscribe(() => setTick((n) => n + 1)), [client]);
  if (!client) return null;

  const status = client.status;
  const players = client.players;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setPlayerName(name);
    setName(savedName());
  };

  return (
    <div
      className="fixed z-[var(--z-controls)] select-none font-mono text-[11px] leading-tight text-white/85"
      style={{ left: 'calc(50% + 56px)', bottom: 'max(4px, var(--sa-bottom))', textShadow: '0 1px 2px rgba(0,0,0,0.9)' }}
      data-testid="online-hud"
    >
      {open && (
        <div className="mb-1 rounded bg-black/60 p-2" style={{ minWidth: 150 }}>
          <ul className="mb-2">
            {players.map((p) => (
              <li key={p.slot} style={{ color: FACTION_STYLE[p.faction].label }} title={FACTION_LABEL[p.faction]}>
                {p.faction === 'marinha' ? '⚓ ' : '☠ '}
                {p.name}
                {p.slot === client.slot ? ' (você)' : ''}
              </li>
            ))}
            {!players.length && <li className="text-white/50">ninguém por aqui</li>}
          </ul>
          <form onSubmit={submit} className="flex gap-1">
            <input
              value={name}
              maxLength={NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              className="w-24 rounded bg-white/10 px-1 py-0.5 text-white outline-none"
              aria-label="Seu nome"
            />
            <button type="submit" className="rounded bg-white/20 px-1.5">
              ok
            </button>
          </form>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1" title="Jogadores na sala">
        <span style={{ width: 7, height: 7, borderRadius: 4, background: DOT[status], display: 'inline-block' }} />
        {LABEL[status]}
        {status === 'online' && ` · ${players.length}/${MAX_PLAYERS} · ☠${client.counts().pirata} ⚓${client.counts().marinha}`}
      </button>
    </div>
  );
};

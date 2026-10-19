import React, { useEffect, useState } from 'react';
import { netClient } from '../net/net';
import { scorePoints } from '../net/protocol';
import type { Faction } from '../net/faction';

const SIDES: { id: Faction; label: string; color: string }[] = [
  { id: 'pirata', label: '☠️ Piratas', color: '#ffc247' },
  { id: 'marinha', label: '⚓ Marinha', color: '#7fc4ff' },
];

/** Placar online: totais de cada lado e a lista de jogadores (navios afundados, abates, mortes e pontos). Tab abre e fecha. */
export const Scoreboard: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [, setTick] = useState(0);
  const c = netClient();
  useEffect(() => c?.subscribe(() => setTick((t) => t + 1)), [c]);
  if (!c) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3"
      onPointerDown={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#140a05]/95 p-4 text-xs text-white shadow-2xl" onPointerDown={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-wide text-[#ffd400]">Placar</h3>
          <button className="rounded-lg bg-white/10 px-2 py-1 font-bold" onClick={onClose}>
            Fechar (Tab)
          </button>
        </div>
        <p className="mb-3 text-[10px] text-white/60">3 pontos por navio afundado e 1 por abate de lado contrário.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {SIDES.map((side) => {
            const [sinks, kills, deaths] = c.scoreSides[side.id];
            const rows = c.players
              .filter((p) => p.faction === side.id)
              .map((p) => {
                const [s, k, d] = c.scoreRows.get(p.slot) ?? [0, 0, 0];
                return { slot: p.slot, name: p.name, s, k, d, pts: scorePoints(s, k) };
              })
              .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
            return (
              <section key={side.id} className="rounded-xl border border-white/10 bg-black/40 p-3">
                <div className="mb-2 flex items-baseline justify-between border-b border-white/10 pb-1">
                  <span className="font-black" style={{ color: side.color }}>
                    {side.label}
                  </span>
                  <span className="font-mono text-base font-black">{scorePoints(sinks, kills)}</span>
                </div>
                <div className="mb-1 flex justify-between text-[10px] text-white/55">
                  <span>navios {sinks}</span>
                  <span>abates {kills}</span>
                  <span>mortes {deaths}</span>
                </div>
                {rows.length === 0 && <div className="py-1 text-white/40">ninguém neste lado</div>}
                {rows.map((r) => (
                  <div key={r.slot} className={`flex items-center justify-between py-0.5 ${r.slot === c.slot ? 'font-black text-[#38ef7d]' : ''}`}>
                    <span className="max-w-[40%] truncate">{r.name}</span>
                    <span className="font-mono text-[11px] text-white/70">
                      ⚓{r.s} ☠{r.k} ✝{r.d}
                    </span>
                    <span className="w-8 text-right font-mono font-black">{r.pts}</span>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};

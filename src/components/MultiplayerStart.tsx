import { lazy, Suspense, useEffect, useState } from 'react';
import type { NetClient, SocketLike } from '../net/client';
import { FactionProbe } from '../net/factionProbe';
import type { Faction, FactionCounts } from '../net/faction';
import {
  hasSavedFaction,
  netServerUrl,
  saveFaction,
  savedFaction,
  setPlayerName,
  startNet,
  stopNet,
  storedName,
} from '../net/net';

/** A tela em arquivo à parte: sem servidor ela nunca é baixada; com servidor, chega enquanto a abertura compila. */
const StartScreen = lazy(() => import('./StartScreen').then((m) => ({ default: m.StartScreen })));
const preload = () => void import('./StartScreen');

/** Conectando há mais que isto (ms) sem resposta: a tela oferece jogar sozinho. */
const SLOW_MS = 8000;

type Phase = 'start' | 'connecting' | 'playing';

/**
 * Entrada no multiplayer. Sem servidor (arquivo único, `file:`, `bun run dev` sem VITE_SERVER_URL) não mostra nada e o
 * jogo segue sozinho. Com servidor, mostra a tela de início quando a abertura termina (`ready`), conecta só depois de
 * "Zarpar" e volta à tela se a sala recusar o lado (cheio), com as contagens.
 */
export function MultiplayerStart({ ready, onClient }: { ready: boolean; onClient: (c: NetClient | null) => void }) {
  const [url] = useState(netServerUrl);
  const [phase, setPhase] = useState<Phase>(url ? 'start' : 'playing');
  const [counts, setCounts] = useState<FactionCounts | null>(null);
  const [fullSide, setFullSide] = useState<Faction | null>(null);
  const [slow, setSlow] = useState(false);
  const [client, setClient] = useState<NetClient | null>(null);

  useEffect(() => {
    if (url) preload();
  }, [url]);

  // Contagens ao vivo enquanto a tela está aberta (sem entrar na sala)
  useEffect(() => {
    if (!url || phase === 'playing') return;
    const probe = new FactionProbe(
      url,
      {
        socket: (u) => new WebSocket(u) as unknown as SocketLike,
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
        clearTimeout: (h) => window.clearTimeout(h as number),
      },
      (c) => setCounts(c),
    );
    probe.start();
    return () => probe.stop();
  }, [url, phase]);

  // Depois de zarpar: entra (welcome) ou volta à tela (lado cheio)
  useEffect(() => {
    if (!client) return;
    const check = () => {
      if (client.rejected) {
        setCounts(client.rejected.counts);
        setFullSide(client.faction);
        stopNet();
        setClient(null);
        onClient(null);
        setPhase('start');
      } else if (client.status === 'online') {
        setPhase('playing');
      }
    };
    const off = client.subscribe(check);
    check();
    return () => {
      off();
    };
  }, [client, onClient]);

  useEffect(() => {
    if (phase !== 'connecting') return;
    const id = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => () => stopNet(), []);

  if (!url || phase === 'playing' || !ready) return null;
  return (
    <Suspense fallback={null}>
      <StartScreen
        name={storedName()}
        faction={hasSavedFaction() ? savedFaction() : null}
        counts={counts}
        fullSide={fullSide}
        connecting={phase === 'connecting'}
        slow={slow}
        onSail={(name, faction) => {
          saveFaction(faction);
          setPlayerName(name);
          setFullSide(null);
          setSlow(false);
          const c = startNet(faction);
          setClient(c);
          onClient(c);
          setPhase(c ? 'connecting' : 'playing');
        }}
        onOffline={() => {
          stopNet();
          setClient(null);
          onClient(null);
          setPhase('playing');
        }}
      />
    </Suspense>
  );
}

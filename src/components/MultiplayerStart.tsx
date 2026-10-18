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
 * jogo segue sozinho. Com servidor, a tela de início é a primeira coisa que aparece (os shaders compilam por trás);
 * conecta só depois de "Zarpar"; a tela de carregamento só entra depois disso (`onVisible` avisa quando a tela de
 * início está à mostra) e a tela volta se a sala recusar o lado (cheio), com as contagens.
 */
export function MultiplayerStart({
  loading,
  onClient,
  onVisible,
}: {
  /** A abertura (shaders) ainda está compilando. */
  loading: boolean;
  onClient: (c: NetClient | null) => void;
  onVisible: (visible: boolean) => void;
}) {
  const [url] = useState(netServerUrl);
  const [phase, setPhase] = useState<Phase>(url ? 'start' : 'playing');
  const [counts, setCounts] = useState<FactionCounts | null>(null);
  const [fullSide, setFullSide] = useState<Faction | null>(null);
  const [slow, setSlow] = useState(false);
  const [netError, setNetError] = useState<string | null>(null);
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
        if (client.rejected.code === 'faction_full') {
          setCounts(client.rejected.counts);
          setFullSide(client.faction);
        } else setNetError(client.rejected.msg);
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

  // Antes de zarpar a tela de início aparece por cima de tudo; depois de zarpar, enquanto compila, quem aparece é o
  // carregamento, e a tela de início só volta (conectando ou recusada) quando a abertura termina
  const visible = !!url && (phase === 'start' || (phase === 'connecting' && !loading));
  useEffect(() => onVisible(visible), [visible, onVisible]);
  if (!visible) return null;
  return (
    <Suspense fallback={null}>
      <StartScreen
        name={storedName()}
        faction={hasSavedFaction() ? savedFaction() : null}
        counts={counts}
        fullSide={fullSide}
        connecting={phase === 'connecting'}
        slow={slow}
        error={netError}
        onSail={(name, faction) => {
          saveFaction(faction);
          setPlayerName(name);
          setFullSide(null);
          setNetError(null);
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

import { NetClient, serverUrl, type SocketLike } from './client';
import { readLocalState } from './localState';
import { NAME_MAX } from './protocol';
import { setSeaClockSource } from './seaClock';

/** A conexão do jogo (uma só): ligada pelo App quando a página veio de um servidor. */

const NAME_KEY = 'mar-de-pivetes:nome';
export const DEFAULT_NAME = 'Pirata';

let client: NetClient | null = null;

export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY)?.slice(0, NAME_MAX) || DEFAULT_NAME;
  } catch {
    return DEFAULT_NAME;
  }
}

/** Liga a rede se der: página servida por http(s), fora do arquivo único da prévia. Devolve o cliente ou null. */
export function startNet(): NetClient | null {
  if (client) return client;
  if (typeof __NET__ !== 'undefined' && !__NET__) return null;
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return null;
  const room = new URLSearchParams(location.search).get('sala') ?? undefined;
  const override = import.meta.env.VITE_SERVER_URL as string | undefined;
  // No `bun run dev` não há servidor de jogo, a não ser que VITE_SERVER_URL aponte para um
  if (import.meta.env.DEV && !override) return null;
  const url = serverUrl(location, override, room);
  if (!url) return null;
  client = new NetClient(
    url,
    {
      socket: (u) => new WebSocket(u) as unknown as SocketLike,
      now: () => performance.now(),
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (h) => window.clearTimeout(h as number),
      readLocal: readLocalState,
    },
    savedName()
  );
  const c = client;
  c.holdUntilPlaced = true;
  setSeaClockSource(() => c.seaTime());
  c.start();
  return c;
}

export function stopNet(): void {
  client?.stop();
  client = null;
  setSeaClockSource(null);
}

export function netClient(): NetClient | null {
  return client;
}

/** Troca e guarda o nome do jogador. */
export function setPlayerName(name: string): void {
  const n = name.replace(/\p{C}/gu, '').trim().slice(0, NAME_MAX) || DEFAULT_NAME;
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {}
  client?.setName(n);
}

/** O jogador saltou de lugar (teletransporte, renascer): a sala aceita o salto. */
export function netRespawn(): void {
  client?.markRespawn();
}

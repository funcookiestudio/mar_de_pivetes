import { NetClient, serverUrl, type SocketLike } from './client';
import { shipState } from '../core/state';
import { onRebase } from '../core/rebaseCore';
import { readLocalState } from './localState';
import { cleanPlayerName, isFaction, type Faction } from './faction';
import { setSeaClockSource } from './seaClock';

/** A conexão do jogo (uma só): ligada pelo App quando a página veio de um servidor. */

const NAME_KEY = 'mar-de-pivetes:nome';
/** Identidade assinada da sala, guardada no aparelho. */
const TOKEN_KEY = 'mar-de-pivetes:token';
const FACTION_KEY = 'mar-de-pivetes:lado';
export const DEFAULT_NAME = 'Pirata';

let client: NetClient | null = null;
// Depois de um rebase do quadro local os estados guardados dos outros seguem no mesmo quadro
onRebase((dx, dz) => client?.rebase(dx, dz));

/** Nome guardado no aparelho (vazio se nunca escolheu: a tela de início mostra o campo vazio). */
export function storedName(): string {
  try {
    const raw = localStorage.getItem(NAME_KEY);
    return raw ? cleanPlayerName(raw, savedFaction()) : '';
  } catch {
    return '';
  }
}

export function savedName(): string {
  return storedName() || cleanPlayerName('', savedFaction());
}

/** Lado guardado no aparelho (Pirata se nunca escolheu). */
export function savedFaction(): Faction {
  try {
    const f = localStorage.getItem(FACTION_KEY);
    return isFaction(f) ? f : 'pirata';
  } catch {
    return 'pirata';
  }
}

/** Já escolheu um lado neste aparelho? (para pré-marcar o cartão) */
export function hasSavedFaction(): boolean {
  try {
    return isFaction(localStorage.getItem(FACTION_KEY));
  } catch {
    return false;
  }
}

export function saveFaction(f: Faction): void {
  try {
    localStorage.setItem(FACTION_KEY, f);
  } catch {}
}

/**
 * Endereço do servidor de jogo, se a rede pode ligar: página servida por http(s), fora do arquivo único da prévia e,
 * no `bun run dev`, só com VITE_SERVER_URL. Sem endereço, o jogo abre direto sozinho (sem tela de início).
 */
export function netServerUrl(): string | null {
  if (typeof __NET__ !== 'undefined' && !__NET__) return null;
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return null;
  const room = new URLSearchParams(location.search).get('sala') ?? undefined;
  const override = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (import.meta.env.DEV && !override) return null;
  return serverUrl(location, override, room);
}

/** Liga a rede com o lado escolhido na tela de início. Devolve o cliente ou null (sem servidor). */
export function startNet(faction: Faction = savedFaction()): NetClient | null {
  if (client) return client;
  const url = netServerUrl();
  if (!url) return null;
  client = new NetClient(
    url,
    {
      socket: (u) => new WebSocket(u) as unknown as SocketLike,
      now: () => performance.now(),
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (h) => window.clearTimeout(h as number),
      readLocal: readLocalState,
      // Mundo em toro: o que chega (canônico) é levado à imagem mais perto do próprio navio, na entrada
      frame: shipState,
      token: {
        get: () => {
          try {
            return localStorage.getItem(TOKEN_KEY);
          } catch {
            return null;
          }
        },
        set: (t) => {
          try {
            localStorage.setItem(TOKEN_KEY, t);
          } catch {}
        },
      },
    },
    savedName(),
    faction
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

/** Jogando online (há cliente de rede): o servidor decide hora, ondas e vento, e o mundo. */
export const isOnline = (): boolean => client !== null;

/** Troca e guarda o nome do jogador (limpo: até 14 caracteres; vazio vira "Pirata" ou "Marinheiro"). */
export function setPlayerName(name: string): void {
  const n = cleanPlayerName(name, client?.faction ?? savedFaction());
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {}
  client?.setName(n);
}

/** O jogador saltou de lugar (teletransporte, renascer): a sala aceita o salto. */
export function netRespawn(): void {
  client?.markRespawn();
}

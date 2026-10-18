/**
 * Lados do multiplayer (Pirata ou Marinha), comum ao jogo e ao servidor: nomes, equilíbrio dos times e o nome do
 * jogador limpo. Nada aqui depende do navegador.
 */

export const FACTIONS = ['pirata', 'marinha'] as const;
export type Faction = (typeof FACTIONS)[number];

export const FACTION_LABEL: Record<Faction, string> = { pirata: 'Pirata', marinha: 'Marinha' };
/** Nome de quem deixou o campo vazio. */
export const DEFAULT_NAMES: Record<Faction, string> = { pirata: 'Pirata', marinha: 'Marinheiro' };

/** Jogadores de cada lado. */
export type FactionCounts = Record<Faction, number>;

export function isFaction(v: unknown): v is Faction {
  return v === 'pirata' || v === 'marinha';
}

export function otherFaction(f: Faction): Faction {
  return f === 'pirata' ? 'marinha' : 'pirata';
}

/**
 * Diferença a partir da qual o lado escolhido fica cheio: com 2 ou mais jogadores a mais que o outro, a sala recusa
 * quem quer entrar nele. Assim a diferença nunca passa de 2 por causa de quem entra, e com 16 jogadores um lado tem
 * no máximo 9 (o 10º só entraria com 8 do outro lado: 18 na sala).
 */
export const FACTION_MAX_LEAD = 2;
/** Mais jogadores que um lado pode ter numa sala de 16 (e vagas do píer de cada lado). */
export const FACTION_MAX = 9;

/** O lado `f` aceita mais um jogador com estas contagens? */
export function canJoinFaction(counts: FactionCounts, f: Faction): boolean {
  return counts[f] - counts[otherFaction(f)] < FACTION_MAX_LEAD;
}

/** Conta os lados numa lista de jogadores. */
export function countFactions(list: Iterable<{ faction?: Faction }>): FactionCounts {
  const c: FactionCounts = { pirata: 0, marinha: 0 };
  for (const p of list) if (p.faction) c[p.faction]++;
  return c;
}

/** Tamanho máximo do nome (o que aparece sobre o navio). */
export const PLAYER_NAME_MAX = 14;

/**
 * Nome limpo: sem caracteres de controle, espaços das pontas tirados e os do meio juntados num só, cortado em
 * `PLAYER_NAME_MAX` (por caractere, sem partir emoji). Vazio vira o padrão do lado.
 */
export function cleanPlayerName(raw: unknown, faction: Faction = 'pirata'): string {
  const s = typeof raw === 'string' ? raw.replace(/\p{C}/gu, '').replace(/\s+/gu, ' ').trim() : '';
  const cut = [...s].slice(0, PLAYER_NAME_MAX).join('').trim();
  return cut || DEFAULT_NAMES[faction];
}

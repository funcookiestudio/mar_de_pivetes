/**
 * Protocolo do multiplayer, comum ao jogo e ao servidor (Railway e Cloudflare usam o mesmo núcleo, `server/core`).
 *
 * Mensagens raras (entrar, sair, relógio, terreno) vão em JSON; o estado de navio e personagem, que vai e volta
 * várias vezes por segundo, vai em binário compacto. Nada aqui depende do navegador, do Node ou dos Workers.
 */

import { COARSE_CELLS, FINE_CELLS, wrapCell } from '../core/torus';
import { PLAYER_NAME_MAX, type Faction, type FactionCounts } from './faction';

/**
 * Sobe a cada mudança incompatível no formato: jogo e servidor de versões diferentes não conversam.
 * 5 (mundo em toro): toda posição no fio é CANÔNICA, em [-W/2, W/2) com W = `WORLD_SIZE` (estado, tiro, acerto, efeito;
 * as chaves de célula de terreno já eram canônicas); a sala mede tudo com `wrapDelta`. `hello` leva `w` e `welcome`
 * leva `worldSize`: tamanhos diferentes não conversam (erro `world`). Um cliente 4 mandaria posições sem volta e
 * a sala 5 as leria como teleporte, então a versão sobe.
 * 6 (novo layout das ilhas, `LAYOUT_VERSION` 2): as 6 ilhas mudaram de lugar; vagas, nascimento e edições de terreno
 * só fazem sentido com o mesmo layout, então cliente 5 e sala 6 (ou o contrário) não conversam (erro `version`).
 * 7 (combate de verdade no servidor): o dano de cada bala depende da munição (casco e velame, `AMMO_*_DAMAGE`), `hit` e
 * `revive` levam o velame (`rig`) e `welcome` leva o velame de cada um; reparo, encalhe, nadadores, placar, comandos
 * de tripulante, clima e identidade entram nas mensagens novas desta versão.
 */
export const PROTOCOL_VERSION = 7;
/** Folga (m) além de ±W/2 aceita numa coordenada recebida (float32 arredonda 4095,9999 para 4096); a sala embrulha. */
export const CANON_SLACK = 1;
/** Jogadores por sala ("mar"). */
export const MAX_PLAYERS = 16;
/** Intervalo (ms) entre os pacotes de estado que o servidor manda a cada jogador. */
export const TICK_MS = 100;
/** Raio (m) em volta de cada jogador dentro do qual ele recebe o estado dos outros (cobre o anel de ilhas). */
export const INTEREST_RADIUS = 700;
/** Mais rápido que isto (m/s) entre dois estados é teleporte: o estado é recusado. */
export const MAX_SPEED = 40;
/** Folga (m) somada ao deslocamento permitido entre dois estados (onda, atraso da rede). */
export const MOVE_SLACK = 6;
/** Distância máxima (m) entre o jogador e uma célula de terreno que ele alterou. */
export const TERRAIN_REACH = 30;
/** Células por mensagem de terreno (uma bomba mexe em umas 250 do detalhe fino). */
export const TERRAIN_MAX_CELLS = 600;
/** Limites dos valores de uma célula de terreno: desvio de altura (m), terra exposta e queimado (0..1). */
export const TERRAIN_LIMITS = { dMin: -6, dMax: 4 };
/** Efeitos das ferramentas que os outros veem e ouvem: estouro da bomba (com cratera, sem ela, na água), pá e picareta. */
export const FX_KINDS = ['boom', 'blast', 'splash', 'dig', 'fill', 'pick'] as const;
export type FxKind = (typeof FX_KINDS)[number];
/** Distância máxima (m) entre o jogador e o efeito que ele manda (a bomba voa mais longe que o alcance da pá). */
export const FX_REACH = 45;

/** Combate (fase 7): vida do casco, dano por bala, tempo afundando antes de renascer (ms). */
export const HULL_HP = 100;
export const SHOT_DAMAGE = 25;
/** Velame (vela e mastro): integridade cheia. Sem velame o navio perde propulsão (`rigFactor`). */
export const RIG_MAX = 100;
/**
 * Dano de uma bala por munição (0 maciça, 1 corrente, 2 metralha), derivado da tabela do jogo (`AMMO.k`):
 * casco = 25 · k.hull (metralha ×3,5: meia carga dos 7 estilhaços acerta); velame = 10 · k.sail (idem). Maciça quebra
 * o casco; corrente destroça o velame; metralha varre o pano e arranha o casco.
 */
export const AMMO_HULL_DAMAGE = [25, 6, 12] as const;
export const AMMO_RIG_DAMAGE = [4, 30, 18] as const;
/** Quem está fora de navio (nadando ou em terra) também leva bala: vida do corpo, dano por munição e tempo morto antes de renascer (ms). */
export const BODY_HP = 100;
export const BODY_DAMAGE = [50, 15, 35] as const;
export const BODY_DEAD_MS = 3_000;
/** Sem levar bala por tanto tempo (ms), a vida do corpo volta ao máximo. */
export const BODY_HEAL_MS = 10_000;
/**
 * Clima da sala: a sala decide o vento e o mar de todos e troca de tempo a cada `WEATHER_MS`. O clima de cada período sai
 * de `weatherFor(índice, semente)` (a semente é o início do relógio da sala), então reiniciar a sala não o embaralha.
 * `dir` é a direção do vento em graus (de onde vai, como no resto do jogo), `wave` a altura das ondas (m), `chop` a agitação.
 */
export const WEATHER_MS = 4 * 60_000;
export interface Weather {
  i: number;
  name: string;
  speed: number;
  dir: number;
  gust: number;
  wave: number;
  chop: number;
}
const WEATHER_KINDS = [
  { name: 'Calmaria', speed: 2, gust: 0.15, wave: 0.2, chop: 0.3 },
  { name: 'Brisa leve', speed: 5, gust: 0.3, wave: 0.3, chop: 0.4 },
  { name: 'Vento ideal', speed: 8, gust: 0.45, wave: 0.4, chop: 0.5 },
  { name: 'Vento forte', speed: 12, gust: 0.6, wave: 0.55, chop: 0.6 },
  { name: 'Tempestade', speed: 16, gust: 0.75, wave: 0.65, chop: 0.75 },
] as const;
/** Pesos do sorteio dos tempos (vento ideal é o mais comum; calmaria e tempestade, os mais raros). */
const WEATHER_BAG = [0, 1, 1, 2, 2, 2, 3, 3, 4] as const;
const mix32 = (a: number, b: number): number => {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
};
/** Tempos já sorteados por semente (a cadeia nunca repete o anterior, então cada um depende do anterior; guarda para não refazer). */
const kindChains = new Map<number, number[]>();
const kindAt = (i: number, seed: number): number => {
  let chain = kindChains.get(seed);
  if (!chain) kindChains.set(seed, (chain = []));
  for (let j = chain.length; j <= i; j++) {
    let k = WEATHER_BAG[mix32(j, seed) % WEATHER_BAG.length];
    // Nunca repete o mesmo tempo duas vezes seguidas
    if (j > 0 && k === chain[j - 1]) k = (k + 1 + (mix32(j, seed + 7) % 2)) % WEATHER_KINDS.length;
    chain.push(k);
  }
  return chain[i];
};
export function weatherFor(i: number, seed: number): Weather {
  const w = WEATHER_KINDS[kindAt(i, seed)];
  // Direção em passos de 15°
  const dir = (mix32(i, seed + 13) % 24) * 15;
  return { i, ...w, dir };
}
/** Período do clima em `ms` desde o início do relógio da sala. */
export const weatherIndex = (ms: number): number => Math.max(0, Math.floor(ms / WEATHER_MS));

/**
 * Comandos de tripulante: quem está a bordo do navio de outro manda ordens ao dono do navio (leme, velas, vergas,
 * âncora e canhões). A sala confere que o remetente está a bordo daquele navio e repassa só ao dono, que as aplica.
 */
export const CREW_GROUPS = ['all', 'front', 'grande', 'gavea', 'joanete', 'rear', 'main'] as const;
export type CrewCmd =
  /** Leme preso em v (−1..1); 0 solta. */
  | { k: 'helm'; v: number }
  /** Abertura (0..1) das velas do grupo. */
  | { k: 'hoist'; g: (typeof CREW_GROUPS)[number]; v: number }
  | { k: 'rig'; g: (typeof CREW_GROUPS)[number]; d: 'port' | 'starboard' | 'center' }
  | { k: 'anchor'; v: 0 | 1 }
  /** Dispara um bordo: 1 bombordo, −1 boreste. */
  | { k: 'fire'; side: 1 | -1 };

/** Confere um comando vindo da rede; devolve só os campos conhecidos (ou null). */
export function parseCrewCmd(m: unknown): CrewCmd | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  const num = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
  const grp = (g: unknown): g is (typeof CREW_GROUPS)[number] => (CREW_GROUPS as readonly unknown[]).includes(g);
  switch (o.k) {
    case 'helm':
      return num(o.v, -1, 1) ? { k: 'helm', v: o.v } : null;
    case 'hoist':
      return grp(o.g) && num(o.v, 0, 1) ? { k: 'hoist', g: o.g, v: o.v } : null;
    case 'rig':
      return grp(o.g) && (o.d === 'port' || o.d === 'starboard' || o.d === 'center') ? { k: 'rig', g: o.g, d: o.d } : null;
    case 'anchor':
      return o.v === 0 || o.v === 1 ? { k: 'anchor', v: o.v } : null;
    case 'fire':
      return o.side === 1 || o.side === -1 ? { k: 'fire', side: o.side } : null;
    default:
      return null;
  }
}

/** Placar: pontos por navio afundado e por abate (jogador fora de navio morto) de lado contrário. */
export const SCORE_POINTS = { sink: 3, kill: 1 };
export const scorePoints = (sinks: number, kills: number): number => sinks * SCORE_POINTS.sink + kills * SCORE_POINTS.kill;
/** Linha do placar de um jogador: [vaga, navios afundados, abates, mortes]; totais de um lado: [navios, abates, mortes]. */
export type ScoreRow = [slot: number, sinks: number, kills: number, deaths: number];
export type SideScore = [sinks: number, kills: number, deaths: number];
/** Reparo: cada pedido válido (no máximo `RATE.repair` por segundo, ancorado e parado) devolve isto ao casco; com o casco cheio, ao velame. */
export const REPAIR_HULL = 1;
export const REPAIR_RIG = 2;
/** Reparar exige a âncora lançada (extensão ≥) e o navio quase parado (m/s <). */
export const REPAIR_ANCHOR_MIN = 0.9;
export const REPAIR_SPEED_MAX = 0.6;
/** Encalhe: dano do casco por impacto (m/s do navio contra o fundo): 10 por m/s acima de 2, no máximo `GROUND_DAMAGE_MAX` por aviso. */
export const GROUND_DAMAGE_MAX = 20;
export const groundDamage = (impact: number): number => Math.min(GROUND_DAMAGE_MAX, Math.max(0, Math.floor((impact - 2) * 10)));
/** Folga (m/s) entre o impacto avisado e a velocidade do navio na sala, e profundidade máxima (m) do fundo sob o navio para valer. */
export const GROUND_SPEED_SLACK = 2;
export const GROUND_DEPTH_MAX = -4;
/** Fração da propulsão que sobra com o velame no pior estado (0 de integridade). */
export const RIG_MIN_FACTOR = 0.3;
export const rigFactor = (rig: number): number => RIG_MIN_FACTOR + (1 - RIG_MIN_FACTOR) * Math.max(0, Math.min(1, rig / RIG_MAX));
export const SINK_MS = 7_000;
/** Distância máxima (m) entre a boca do canhão e o próprio navio, e velocidade máxima (m/s) de uma bala. */
export const SHOT_REACH = 10;
export const SHOT_SPEED_MAX = 65;
/** Vento máximo (m/s) aceito numa bala (o jogo manda o vento que a moveu). */
export const SHOT_WIND_MAX = 30;
/** Limite (m) das coordenadas de quem está a bordo do navio de outro, nas coordenadas daquele navio. */
export const CREW_BOUNDS = { x: 3.5, yMin: -3, yMax: 8, z: 8 };

/** Uma bala disparada: boca do canhão, velocidade, munição (`AMMO`), vento e hora do servidor no disparo. */
export interface Shot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  am: number;
  wx: number;
  wz: number;
  at: number;
}

/** Tamanho máximo do nome do jogador (o que aparece sobre o navio; ver `cleanPlayerName`). */
export const NAME_MAX = PLAYER_NAME_MAX;
/** Lado (m) das células do terreno grosso e do detalhe fino (iguais aos do `archipelago.ts` e `fineTerrain.ts`). */
export const COARSE_CELL = 2;
export const FINE_CELL = 0.5;

/**
 * Chave de célula de terreno (a mesma do `archipelago.ts` e do `FineLayer`) para índices (i, j) e de volta. Mundo em
 * toro: os índices são canônicos (módulo `n` células em volta do mundo; `n` = `COARSE_CELLS` para a grade de 2 m,
 * `FINE_CELLS` para a de 0,5 m), então i e i + n dão a mesma chave. O formato no fio não mudou; a sala (protocolo 5)
 * recanoniza toda chave recebida.
 */
export const cellKey = (i: number, j: number, n: number = COARSE_CELLS): number =>
  (wrapCell(i, n) + 1e6) * 2e6 + (wrapCell(j, n) + 1e6);
/** Chave de célula do detalhe fino (0,5 m). */
export const fineCellKey = (a: number, b: number): number => cellKey(a, b, FINE_CELLS);
export function cellIndex(key: number): [number, number] {
  const j = (key % 2e6) - 1e6;
  const i = Math.round((key - (j + 1e6)) / 2e6) - 1e6;
  return [i, j];
}

/** Uma célula alterada: [chave, desvio de altura, terra exposta, queimado]. */
export type TerrainCell = [number, number, number, number];

/** Alterações do terreno da sala, no mesmo formato que o jogo já salva (`edits` grosso e `fine` detalhado). */
export interface WorldData {
  edits: TerrainCell[];
  fine: TerrainCell[];
  /**
   * Lado do mundo (m) em que as chaves foram gravadas. Ausente = salvo antes do mundo em toro (chaves em coordenadas
   * infinitas): a sala re-chaveia pelo módulo. Diferente do `WORLD_SIZE` atual: as edições são descartadas.
   */
  w?: number;
  /** Versão do layout das ilhas (`LAYOUT_VERSION`) em que as edições foram gravadas. Ausente = layout 1. Diferente: descartadas. */
  layout?: number;
}

export interface PlayerInfo {
  /** Vaga na sala (0..MAX_PLAYERS−1): identifica o jogador nos pacotes binários. */
  slot: number;
  name: string;
  /** Lado escolhido na tela de início. */
  faction: Faction;
  /** Vaga do píer do próprio lado (0..FACTION_MAX−1), dada pela sala ao entrar: onde o navio nasce e renasce. */
  berth: number;
  /** Vida do casco (só em `welcome`; sem o campo, cheia). */
  hp?: number;
  /** Integridade do velame (só em `welcome`; sem o campo, cheia). */
  rig?: number;
}

// ---- JSON: jogo → servidor ----
export type ClientMsg =
  | { t: 'hello'; v: number; name: string; faction: Faction; w?: number; token?: string }
  /** Antes de entrar (tela de início): quantos há em cada lado. Pode repetir; não ocupa vaga. */
  | { t: 'peek' }
  | { t: 'ping'; c: number }
  | { t: 'terrain'; coarse: TerrainCell[]; fine: TerrainCell[] }
  | { t: 'fx'; k: FxKind; x: number; y: number; z: number }
  | ({ t: 'shot' } & Shot)
  /** Um passo de reparo do próprio navio (a sala confere âncora e velocidade). */
  | { t: 'repair' }
  /** Ordem de tripulante ao dono do navio em que está a bordo (ver `CrewCmd`). */
  | ({ t: 'crewcmd' } & CrewCmd)
  /** O próprio navio bateu no fundo com esta velocidade de impacto (m/s); a sala confere se há fundo raso e calcula o dano. */
  | { t: 'ground'; impact: number };

// ---- JSON: servidor → jogo ----
export type ServerMsg =
  | {
      t: 'welcome';
      v: number;
      /** Lado do mundo (m) da sala: o jogo recusa a sala se for diferente do dele. */
      worldSize: number;
      slot: number;
      /** O próprio jogador como a sala o vê: nome limpo, lado e vaga do píer. */
      me: PlayerInfo;
      /** Hora do servidor (ms) e o início do relógio do mar da sala: ondas, vento e hora do dia saem dele. */
      now: number;
      epoch: number;
      players: PlayerInfo[];
      world: WorldData;
      /** Clima de agora (a sala decide; ver `Weather`). */
      weather?: Weather;
      /** Identidade assinada nova (só quando a sala a emite: primeira vez ou token inválido); o jogo guarda e apresenta no próximo `hello`. */
      token?: string;
    }
  | { t: 'join'; p: PlayerInfo }
  | { t: 'leave'; slot: number }
  | { t: 'pong'; c: number; s: number }
  | { t: 'terrain'; from: number; coarse: TerrainCell[]; fine: TerrainCell[] }
  | { t: 'fx'; from: number; k: FxKind; x: number; y: number; z: number }
  /** Bala de outro jogador, para mostrar (o acerto é a sala que decide). */
  | ({ t: 'shot'; from: number } & Shot)
  /** O navio `slot` levou uma bala de `by` e ficou com `hp` no casco (0: afundando) e `rig` no velame. */
  | { t: 'hit'; slot: number; by: number; hp: number; rig: number; x: number; y: number; z: number }
  /** O tempo mudou (a cada `WEATHER_MS`); o jogo vai para o novo vento e mar aos poucos. */
  | ({ t: 'weather' } & Weather)
  /** Ordem do tripulante `from` ao dono deste navio (só ele recebe). */
  | ({ t: 'crewcmd'; from: number } & CrewCmd)
  /** Placar da sala: por jogador (da sessão atual) e totais de cada lado (guardados com o mundo). */
  | { t: 'score'; rows: ScoreRow[]; f: Record<Faction, SideScore> }
  /** Quem está fora de navio (`slot`) levou uma bala de `by` e ficou com `hp` (0: morto, renasce em `BODY_DEAD_MS`). */
  | { t: 'phit'; slot: number; by: number; hp: number; x: number; y: number; z: number }
  /** Quem morreu (`slot`) renasceu. */
  | { t: 'previve'; slot: number }
  /** Estado do casco e do velame do navio `slot` depois de um reparo ou encalhe (sem efeito de tiro). */
  | { t: 'cond'; slot: number; hp: number; rig: number }
  /** O navio `slot` acabou de afundar e renasce com a vida e o velame cheios. */
  | { t: 'revive'; slot: number; hp: number; rig: number }
  /** Resposta ao `peek`. */
  | { t: 'counts'; counts: FactionCounts; max: number }
  /** `faction_full`: o lado escolhido tem 2 ou mais a mais que o outro (vem com as contagens). */
  | { t: 'error'; code: 'full' | 'version' | 'world' | 'bad' | 'faction_full' | 'name_taken'; msg: string; counts?: FactionCounts };

// ---- Binário: estado de navio e personagem ----

/** Modo do personagem (o mesmo de `playerState.m`). */
export const MODE = { ship: 0, swim: 1, climb: 2 } as const;
/** Bit no byte de modo: o jogador acabou de renascer, a posição pode saltar. */
export const RESPAWN_BIT = 0x80;
/** Bit no byte de modo: de pé no chão (em terra ou vadeando), não nadando. */
export const LAND_BIT = 0x40;
/** Bit no byte de modo: no ar (pulando ou caindo). */
export const AIR_BIT = 0x20;
/** Os bits do modo propriamente dito (`MODE`); o resto são os bits de estado acima. */
export const MODE_MASK = 0x0f;
/** `aboard` quando o personagem não está em navio nenhum. */
export const NOT_ABOARD = 255;

export interface NetState {
  /** Navio: posição (m), altura do casco, rumo (rad), velocidade (m/s), adernamento e caturro (rad). */
  sx: number;
  sz: number;
  sy: number;
  hd: number;
  v: number;
  heel: number;
  pitch: number;
  /** Pano içado (0..1), leme (−1..1) e âncora lançada (0..1). */
  sail: number;
  helm: number;
  anchor: number;
  /** Modo do personagem (`MODE`), com `RESPAWN_BIT` quando renasceu. */
  mode: number;
  /** Vaga do navio em que o personagem está (`NOT_ABOARD` fora de navio). */
  aboard: number;
  /** Personagem: no mundo, ou nas coordenadas do navio quando a bordo; rumo do olhar (rad). */
  px: number;
  py: number;
  pz: number;
  yaw: number;
}

/** Bytes de um estado. */
export const STATE_BYTES = 35;
/** Primeiro byte das mensagens binárias. */
export const BIN = { state: 1, states: 2 } as const;

const ANG = 32767 / Math.PI;
const wrap = (a: number) => {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
};
const i16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

function writeState(dv: DataView, o: number, s: NetState): void {
  dv.setFloat32(o, s.sx, true);
  dv.setFloat32(o + 4, s.sz, true);
  dv.setInt16(o + 8, i16(s.sy * 100), true);
  dv.setInt16(o + 10, i16(wrap(s.hd) * ANG), true);
  dv.setInt16(o + 12, i16(s.v * 100), true);
  dv.setInt16(o + 14, i16(wrap(s.heel) * ANG), true);
  dv.setInt16(o + 16, i16(wrap(s.pitch) * ANG), true);
  dv.setUint8(o + 18, u8(s.sail * 255));
  dv.setInt8(o + 19, Math.max(-127, Math.min(127, Math.round(s.helm * 127))));
  dv.setUint8(o + 20, u8(s.anchor * 255));
  dv.setUint8(o + 21, s.mode & 0xff);
  dv.setUint8(o + 22, s.aboard & 0xff);
  dv.setFloat32(o + 23, s.px, true);
  dv.setFloat32(o + 27, s.pz, true);
  dv.setInt16(o + 31, i16(s.py * 100), true);
  dv.setInt16(o + 33, i16(wrap(s.yaw) * ANG), true);
}

function readState(dv: DataView, o: number): NetState {
  return {
    sx: dv.getFloat32(o, true),
    sz: dv.getFloat32(o + 4, true),
    sy: dv.getInt16(o + 8, true) / 100,
    hd: dv.getInt16(o + 10, true) / ANG,
    v: dv.getInt16(o + 12, true) / 100,
    heel: dv.getInt16(o + 14, true) / ANG,
    pitch: dv.getInt16(o + 16, true) / ANG,
    sail: dv.getUint8(o + 18) / 255,
    helm: dv.getInt8(o + 19) / 127,
    anchor: dv.getUint8(o + 20) / 255,
    mode: dv.getUint8(o + 21),
    aboard: dv.getUint8(o + 22),
    px: dv.getFloat32(o + 23, true),
    pz: dv.getFloat32(o + 27, true),
    py: dv.getInt16(o + 31, true) / 100,
    yaw: dv.getInt16(o + 33, true) / ANG,
  };
}

/** Jogo → servidor: o próprio estado. */
export function encodeState(s: NetState): Uint8Array {
  const b = new Uint8Array(1 + STATE_BYTES);
  b[0] = BIN.state;
  writeState(new DataView(b.buffer), 1, s);
  return b;
}

/** Lê o estado mandado pelo jogo; null se o pacote não tem o tamanho certo ou traz número inválido. */
export function decodeState(b: Uint8Array): NetState | null {
  if (b.length !== 1 + STATE_BYTES || b[0] !== BIN.state) return null;
  const s = readState(new DataView(b.buffer, b.byteOffset, b.byteLength), 1);
  for (const v of [s.sx, s.sz, s.px, s.pz]) if (!Number.isFinite(v) || Math.abs(v) > 1e6) return null;
  return s;
}

/** Servidor → jogo: hora do servidor e os estados dos outros jogadores por perto, cada um com a vaga. */
export function encodeStates(now: number, list: { slot: number; s: NetState }[]): Uint8Array {
  const b = new Uint8Array(2 + 8 + list.length * (1 + STATE_BYTES));
  const dv = new DataView(b.buffer);
  b[0] = BIN.states;
  b[1] = list.length;
  dv.setFloat64(2, now, true);
  let o = 10;
  for (const { slot, s } of list) {
    b[o] = slot;
    writeState(dv, o + 1, s);
    o += 1 + STATE_BYTES;
  }
  return b;
}

export function decodeStates(b: Uint8Array): { now: number; list: { slot: number; s: NetState }[] } | null {
  if (b.length < 10 || b[0] !== BIN.states) return null;
  const n = b[1];
  if (b.length !== 10 + n * (1 + STATE_BYTES)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const list: { slot: number; s: NetState }[] = [];
  let o = 10;
  for (let k = 0; k < n; k++) {
    list.push({ slot: b[o], s: readState(dv, o + 1) });
    o += 1 + STATE_BYTES;
  }
  return { now: dv.getFloat64(2, true), list };
}

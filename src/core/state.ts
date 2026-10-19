import * as THREE from 'three';
import { loadDiscoveredSpecies } from './discoveredSpecies';

/**
 * Estado dinâmico do mar e ondulações sincronizados com o shader
 */
export const SEAS = {
  wt: 0,       // Tempo acumulado das ondas (sincronizado com uT)
  amp: 1.0,    // Amplitude efetiva das ondas (uH = userAmp x fator do vento)
  userAmp: 1.0, // Altura de onda escolhida pelo jogador nas configurações
  swellDir: 0, // Rotação (rad) da direção das ondas, seguindo o vento com inércia
  chop: 0.85   // Choppiness (uC)
};

/**
 * Estado dinâmico de navegação e cinemática do navio (Ship State)
 */
export const shipState = {
  px: 0,       // Posição no mundo X (metros)
  pz: 0,       // Posição no mundo Z (metros)
  v: 0,        // Velocidade à vante (nós / m/s)
  sw: 0,       // Deriva lateral (leeway / sway)
  hd: 0,       // Rumo / Heading (radianos)
  r: 0,        // Taxa de guinada / Yaw rate (rad/s)
  heel: 0,     // Adernamento / Banda lateral / Roll (radianos)
  hr: 0,       // Taxa de variação de adernamento (rad/s)
  pt: 0,       // Caturro / Arfagem / Pitch (radianos)
  ptv: 0,
  wr: 0,
  wrv: 0,
  y: 0,        // Altitude vertical real do casco (metros)
  vy: 0,       // Velocidade vertical / Heave (m/s)
  surge: 0,    // Velocidade de oscilação longitudinal das ondas (m/s)
  sway: 0,     // Velocidade de oscilação transversal das ondas (m/s)
  svx: 0,      // Velocidade absoluta no eixo X do mundo
  svz: 0,      // Velocidade absoluta no eixo Z do mundo
  fl: 0        // Contagem de velas batendo pano (luffing)
};

/**
 * Estado dinâmico do vento (Wind)
 */
export const windState = {
  s: 6.5,      // Velocidade do vento em m/s (ou nós base)
  d: 0.4,      // Direção do vento no mundo (radianos)
  vx: 0,       // Componente X do vento no mundo
  vz: 0        // Componente Z do vento no mundo
};

// Inicializa componentes do vetor de vento
windState.vx = windState.s * Math.sin(windState.d);
windState.vz = windState.s * Math.cos(windState.d);

/**
 * Estado do leme e timão (Helm)
 */
export const helmState = {
  a: 0,        // Ângulo atual do leme (radianos / -1 a +1 normalizado)
  t: 0         // Ângulo alvo requisitado pelo timoneiro (-1 a +1)
};

/**
 * Estado da âncora (Anchor)
 */
export const anchorState = {
  d: 0,        // Extensão lançada da âncora (0 = recolhida, 1 = fundo)
  t: 0,        // Alvo (0 = recolher, 1 = lançar)
  set: 0,      // Fundeada com firmeza (1 = cravada no fundo)
  ax: 0,       // Posição X do ferro no leito marinho
  az: 0,       // Posição Z do ferro no leito marinho
  hold: 0,     // Tempo segurando botão de soltar
  up: 0,       // Içando âncora
  wnow: 0
};

/**
 * Estado da escada (Ladder)
 */
export const ladderState = {
  d: 0,        // Extensão lançada da escada (0 = recolhida, 1 = baixada)
  t: 0         // Alvo (0 = recolher, 1 = baixar)
};

/**
 * Estado do jogador (Player)
 */
export const playerState = {
  m: 'ship' as 'ship' | 'swim' | 'climb', // Modo: a bordo, nadando ou escalando
  wx: 0,       // Posição absoluta X no mundo
  wz: 0,       // Posição absoluta Z no mundo
  y: 0.35,     // Altitude Y no mundo
  vx: 0,       // Velocidade linear X
  vz: 0,       // Velocidade linear Z
  vy: 0,       // Velocidade vertical Y
  speed: 0,    // Velocidade escalar instantânea
  air: false,  // Está no ar (pulando ou caindo da amurada)
  wet: false,  // Na água
  onLand: false, // De pé em terra firme ou numa construção (píer, assoalho...), não nadando
  dive: false, // Mergulhando: a cabeça embaixo d'água
  o2: 1,       // Fôlego (0..1): gasta embaixo d'água, enche na superfície
  s: 1,        // Lado da escada (-1 = bombordo, 1 = estibordo)
  cy: 0,       // Altura atual na escada de cordas
  ladder: null as any
};

/**
 * Posição e orientação relativa da câmera em 1ª Pessoa (First Person)
 */
export const fpvView = {
  x: 0,
  y: 0.35,
  z: 0.9,
  yaw: Math.PI,
  pit: 0
};

/**
 * Estado do sistema de câmera
 */
export const cameraState = {
  fpv: false   // true = Primeira pessoa no navio/nado; false = Câmera livre orbital
};

/**
 * Estado de interação (Interaction)
 */
export const interactionState = {
  near: null as any,
  grab: null as any,
  limHit: false,
  ePrev: false,
  pX: 0,
  pY: 0,
  tHold: false,
  tJump: false,
  tDive: false, // Botão de mergulhar/descer (toque)
  tFree: false,
  tDec: false,
  tInc: false
};

/**
 * Referência de origem local de coordenadas
 */
export const originRef = {
  x: 0,
  z: 0
};

/**
 * Controle de input de teclado
 */
export const keys: Record<string, number> = {};

/**
 * Controle de analógico virtual / touch joystick (Movimento do Jogador ou Leme/Velas do Barco)
 */
export const joy = {
  id: -1,
  dx: 0,
  dy: 0
};

/**
 * Controle de analógico virtual da câmera (Olhar FPV ou Órbita 3ª pessoa)
 */
export const camJoy = {
  id: -1,
  dx: 0,
  dy: 0
};

/**
 * Configuração e estado dos analógicos virtuais
 */
export const VIRTUAL_ANALOGS = {
  enabled: true,
  sprint: false
};

export const lk = {
  id: -1
};

export interface InventoryFishItem {
  id: number;
  speciesId: number;
  name: string;
  weight: number;
  tier: number;
  icon: string;
}

/** Lugares na mochila de peixes. */
export const BACKPACK_SIZE = 8;

/**
 * Estado geral do jogo
 */
export const GAME = {
  state: 'PLAY',
  canControl: true,
  backpack: [] as InventoryFishItem[],
  discoveredSpecies: loadDiscoveredSpecies(),
  hp: 100,
  /** Integridade do velame (0..100): online a sala decide; sem ela, a propulsão cai (`rigFactor`). */
  rig: 100,
  /** Vida do jogador (0..100; fora de navio, online a sala decide): metade esquerda do anel da bússola. */
  body: 100,
  /** Online (ligado pelo `combatSystem`): casco e velame são da sala; encalhe e reparo vão para ela. */
  online: false,
  /** Maior velocidade de impacto (m/s) no fundo desde o último aviso à sala (0: nenhum). */
  groundHit: 0,
  wood: 50,
  isRepairing: false
};

/**
 * Paleta de cores para elementos interativos
 */
export const GC: Record<string, THREE.Color> = {
  h: new THREE.Color('#ffd36a'), // Talhas e içamentos (dourado)
  r: new THREE.Color('#ff6a55'), // Rotação de vergas e escotas (coral / avermelhado)
  s: new THREE.Color('#f0e4c6')  // Velas (tecido)
};

/**
 * GameWorld: agrupa todo o estado mutável de uma partida.
 *
 * As fatias continuam sendo os mesmos objetos exportados acima (as referências importadas pelos módulos seguem
 * válidas); `resetGameWorld()` as devolve ao estado inicial in-place. Uma cena recém-criada ou destruída deve
 * chamar o reset para não herdar posição, vida, inventário ou entradas de teclado da partida anterior.
 */
export const gameWorld = {
  seas: SEAS,
  ship: shipState,
  wind: windState,
  helm: helmState,
  anchor: anchorState,
  ladder: ladderState,
  player: playerState,
  fpv: fpvView,
  camera: cameraState,
  interaction: interactionState,
  origin: originRef,
  game: GAME,
  keys,
  joy,
  camJoy,
  lk,
};

export type GameWorld = typeof gameWorld;

type Slice = Record<string, unknown>;

// Instantâneo do estado inicial, tirado no carregamento do módulo (antes de qualquer mutação).
const INITIAL_WORLD: Record<string, Slice> = {};
for (const [name, slice] of Object.entries(gameWorld)) INITIAL_WORLD[name] = structuredClone(slice) as Slice;

/** Restaura todas as fatias do GameWorld ao estado inicial, preservando a identidade dos objetos. */
export function resetGameWorld(): void {
  for (const [name, slice] of Object.entries(gameWorld) as [string, Slice][]) {
    const initial = INITIAL_WORLD[name];
    for (const key of Object.keys(slice)) {
      if (!(key in initial)) delete slice[key];
    }
    Object.assign(slice, structuredClone(initial));
  }
}

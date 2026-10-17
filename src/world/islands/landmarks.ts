import { ss as sstep } from './islandMath';
import { caveiraGround, caveiraHeight, caveiraShoreRadius } from './caveiraIsland';
import { luaGround, luaHeight, luaShoreRadius } from './luaIsland';
import { krakenGround, krakenHeight, krakenShoreRadius } from './krakenIsland';
import { volcanoGround, volcanoHeight, volcanoShoreRadius } from './volcanoIsland';
import { BERTH, pirateGround, pirateHeight, pirateShoreRadius } from './pirateIsland';
import { GROUND } from './palette';

/**
 * Ilhas desenhadas ("marcos") encaixadas no relevo procedural. Cada uma tem a própria função de altura em coordenadas
 * locais; perto dela o mar procedural dá lugar à ilha e ilhas procedurais vizinhas afundam, deixando mar aberto.
 */
export interface Landmark {
  id: string;
  /** Origem da ilha no mundo (o local (0, 0)). */
  x: number;
  z: number;
  /** Giro da ilha em y (mesmo sentido do three.js): o +z local aponta para (sin ry, cos ry) no mundo. */
  ry: number;
  height: (lx: number, lz: number) => number;
  /** Material do chão (ver `palette.ts`); 0 = cor padrão do jogo. */
  ground: (lx: number, lz: number, h: number, slope: number) => number;
  /** 1 na linha da costa; a ilha vale até `blend[0]`, mistura até `blend[1]` e afunda o procedural até `clear`. */
  shore: (lx: number, lz: number) => number;
  blend: [number, number];
  clear: number;
  /** Raio (m) além do qual a ilha não influencia nada: corte rápido. */
  reach: number;
}

/** Profundidade mínima do mar ao redor de um marco, para nada do relevo procedural encostar. */
const CLEAR_DEPTH = -8;
/** Fundo mais fundo que uma ilha desenhada pode ter (igual ao mar procedural). */
const FLOOR = -24;

/**
 * A ilha pirata fica de modo que a vaga do navio caia na origem do mundo, onde o jogo começa:
 * o navio nasce atracado ao lado do píer, com a proa para o mar.
 */
export const PIRATE_OUTPOST: Landmark = {
  id: 'pirate',
  x: -BERTH.x,
  z: -BERTH.z,
  ry: 0,
  height: pirateHeight,
  ground: pirateGround,
  shore: pirateShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.2,
  reach: 54 * 3.4,
};

/**
 * Ilha da Caveira: a ~700 m da partida, um pouco à direita da proa (o navio nasce olhando para +z). Girada para a
 * caveira e a praia ficarem de frente para quem vem do posto pirata.
 */
const CAVEIRA_BEARING = 0.44;
export const CAVEIRA: Landmark = {
  id: 'caveira',
  x: Math.round(700 * Math.sin(CAVEIRA_BEARING)),
  z: Math.round(700 * Math.cos(CAVEIRA_BEARING)),
  ry: CAVEIRA_BEARING - Math.PI,
  height: caveiraHeight,
  ground: caveiraGround,
  shore: caveiraShoreRadius,
  blend: [1.8, 2.4],
  // A elipse da ilha é estreita num eixo: limpa um anel mais largo para nenhuma ilha procedural encostar no atol
  clear: 4.2,
  reach: 160,
};

/**
 * Ilha da Lua Minguante: a ~1,2 km da partida, à esquerda da proa (do lado oposto da Caveira). Girada para a baía
 * do crescente (e o galeão partido dentro dela) ficar de frente para quem vem do posto pirata.
 */
const LUA_BEARING = -0.6;
const LUA_X = Math.round(1200 * Math.sin(LUA_BEARING));
const LUA_Z = Math.round(1200 * Math.cos(LUA_BEARING));
export const LUA: Landmark = {
  id: 'lua',
  x: LUA_X,
  z: LUA_Z,
  // a baía abre para +x local, que no mundo aponta para (cos ry, −sin ry): para a partida
  ry: Math.atan2(LUA_Z, -LUA_X),
  height: luaHeight,
  ground: luaGround,
  shore: luaShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.6,
  reach: 150,
};

/**
 * Ilha do Vulcão: a ~1,7 km da partida, quase à frente da proa, além das outras duas. Girada para a parte oeste
 * (vila e farol) ficar de frente para quem vem do posto pirata, com o vulcão ao fundo.
 */
const VOLCANO_BEARING = 0.05;
export const VOLCANO: Landmark = {
  id: 'volcano',
  x: Math.round(1700 * Math.sin(VOLCANO_BEARING)),
  z: Math.round(1700 * Math.cos(VOLCANO_BEARING)),
  // o −x local (a vila) aponta para a partida: (−cos ry, sin ry) = direção da partida
  ry: Math.atan2(-Math.cos(VOLCANO_BEARING), Math.sin(VOLCANO_BEARING)),
  height: volcanoHeight,
  ground: volcanoGround,
  shore: volcanoShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.6,
  reach: 150,
};

/**
 * Ilha do Kraken: a ~1,1 km da partida, à direita (do lado da Caveira, mais aberta). Girada para a praia sul (com os
 * tentáculos entrando no mar e o naufrágio na areia) ficar de frente para quem vem do posto pirata.
 */
const KRAKEN_BEARING = 1.25;
export const KRAKEN: Landmark = {
  id: 'kraken',
  x: Math.round(1100 * Math.sin(KRAKEN_BEARING)),
  z: Math.round(1100 * Math.cos(KRAKEN_BEARING)),
  // o +z local (a praia sul) aponta para (sin ry, cos ry) = direção da partida
  ry: KRAKEN_BEARING + Math.PI,
  height: krakenHeight,
  ground: krakenGround,
  shore: krakenShoreRadius,
  blend: [1.9, 2.5],
  clear: 3.8,
  reach: 230,
};

export const LANDMARKS: readonly Landmark[] = [PIRATE_OUTPOST, CAVEIRA, LUA, VOLCANO, KRAKEN];

/** Coordenadas locais da ilha `L` para o ponto do mundo (x, z). */
export function toLocal(L: Landmark, x: number, z: number): [number, number] {
  const dx = x - L.x;
  const dz = z - L.z;
  if (!L.ry) return [dx, dz];
  const c = Math.cos(L.ry);
  const s = Math.sin(L.ry);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Ponto do mundo para as coordenadas locais (lx, lz) da ilha `L`. */
export function toWorld(L: Landmark, lx: number, lz: number): [number, number] {
  if (!L.ry) return [L.x + lx, L.z + lz];
  const c = Math.cos(L.ry);
  const s = Math.sin(L.ry);
  return [L.x + lx * c + lz * s, L.z - lx * s + lz * c];
}

/** Onde o navio começa: na vaga do píer da ilha pirata, proa para o mar. */
export const SPAWN = {
  x: PIRATE_OUTPOST.x + BERTH.x,
  z: PIRATE_OUTPOST.z + BERTH.z,
  heading: BERTH.heading,
};

/** Material do chão no ponto do mundo (só dentro da ilha propriamente dita, onde ela não se mistura ao mar). */
export function landmarkGround(x: number, z: number, h: number, slope: number): number {
  for (const L of LANDMARKS) {
    const dx = x - L.x;
    const dz = z - L.z;
    if (dx * dx + dz * dz > L.reach * L.reach) continue;
    const [lx, lz] = toLocal(L, x, z);
    if (L.shore(lx, lz) >= L.blend[0]) continue;
    return L.ground(lx, lz, h, slope);
  }
  return GROUND.none;
}

/** Aplica os marcos sobre a altura procedural `h` no ponto do mundo (x, z). */
export function applyLandmarks(x: number, z: number, h: number): number {
  for (const L of LANDMARKS) {
    const dx = x - L.x;
    const dz = z - L.z;
    if (dx * dx + dz * dz > L.reach * L.reach) continue;
    const [lx, lz] = toLocal(L, x, z);
    const r = L.shore(lx, lz);
    if (r >= L.clear) continue;
    // Afunda suavemente a terra procedural ao redor, para a ilha ficar cercada de mar navegável.
    const clearW = 1 - sstep(L.blend[1], L.clear, r);
    const hp = h - clearW * Math.max(0, h - CLEAR_DEPTH);
    const w = 1 - sstep(L.blend[0], L.blend[1], r);
    if (w <= 0) {
      h = hp;
      continue;
    }
    const hi = Math.max(FLOOR, L.height(lx, lz));
    h = hi * w + hp * (1 - w);
  }
  return h;
}

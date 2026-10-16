import { ss as sstep } from './islandMath';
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
  height: pirateHeight,
  ground: pirateGround,
  shore: pirateShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.2,
  reach: 54 * 3.4,
};

export const LANDMARKS: readonly Landmark[] = [PIRATE_OUTPOST];

/** Onde o navio começa: na vaga do píer da ilha pirata, proa para o mar. */
export const SPAWN = {
  x: PIRATE_OUTPOST.x + BERTH.x,
  z: PIRATE_OUTPOST.z + BERTH.z,
  heading: BERTH.heading,
};

/** Material do chão no ponto do mundo (só dentro da ilha propriamente dita, onde ela não se mistura ao mar). */
export function landmarkGround(x: number, z: number, h: number, slope: number): number {
  for (const L of LANDMARKS) {
    const lx = x - L.x;
    const lz = z - L.z;
    if (lx * lx + lz * lz > L.reach * L.reach) continue;
    if (L.shore(lx, lz) >= L.blend[0]) continue;
    return L.ground(lx, lz, h, slope);
  }
  return GROUND.none;
}

/** Aplica os marcos sobre a altura procedural `h` no ponto do mundo (x, z). */
export function applyLandmarks(x: number, z: number, h: number): number {
  for (const L of LANDMARKS) {
    const lx = x - L.x;
    const lz = z - L.z;
    if (lx * lx + lz * lz > L.reach * L.reach) continue;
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

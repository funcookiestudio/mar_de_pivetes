import { ss as sstep } from './islandMath';
import { caveiraGround, caveiraHeight, caveiraShoreRadius } from './caveiraIsland';
import { luaGround, luaHeight, luaShoreRadius } from './luaIsland';
import { krakenGround, krakenHeight, krakenShoreRadius } from './krakenIsland';
import { volcanoGround, volcanoHeight, volcanoShoreRadius } from './volcanoIsland';
import { BERTH, BERTHS, pirateGround, pirateHeight, pirateShoreRadius } from './pirateIsland';
import { MARINHA_REACH, marinhaGround, marinhaHeight, marinhaShoreRadius } from './marinhaIsland';
import { GROUND } from './palette';
import { wrapDelta } from '../../core/torus';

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
 * A Ilha Pirata é a do centro; as outras ficam em volta dela, a `RING` m do centro dela (de centro a centro): perto o
 * bastante para serem vistas do navio através da neblina do dia, longe o bastante para a vegetação e os enfeites delas
 * só aparecerem chegando perto (ver `VEGETATION_VISIBLE_DIST`). `bearing` é o rumo a partir da Ilha Pirata (0 = +z, a
 * proa do navio na partida; positivo para +x).
 */
export const RING = 340;
const around = (bearing: number): [number, number] => [
  Math.round(PIRATE_OUTPOST.x + RING * Math.sin(bearing)),
  Math.round(PIRATE_OUTPOST.z + RING * Math.cos(bearing)),
];

/** Ilha da Caveira: à frente e à direita da proa. Girada para a caveira e a praia ficarem de frente para a Ilha Pirata. */
const CAVEIRA_BEARING = 0.5;
const [CAVEIRA_X, CAVEIRA_Z] = around(CAVEIRA_BEARING);
export const CAVEIRA: Landmark = {
  id: 'caveira',
  x: CAVEIRA_X,
  z: CAVEIRA_Z,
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
 * Ilha da Lua Minguante: à esquerda (do lado oposto da Caveira). Girada para a baía do crescente (e o galeão partido
 * dentro dela) ficar de frente para a Ilha Pirata.
 */
const LUA_BEARING = -1.0;
const [LUA_X, LUA_Z] = around(LUA_BEARING);
export const LUA: Landmark = {
  id: 'lua',
  x: LUA_X,
  z: LUA_Z,
  // a baía abre para +x local, que no mundo aponta para (cos ry, −sin ry): para a Ilha Pirata
  ry: Math.atan2(Math.cos(LUA_BEARING), -Math.sin(LUA_BEARING)),
  height: luaHeight,
  ground: luaGround,
  shore: luaShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.6,
  reach: 150,
};

/**
 * Ilha do Vulcão: atrás da Ilha Pirata, à esquerda. Girada para a parte oeste (vila e farol) ficar de frente para a
 * Ilha Pirata, com o vulcão ao fundo.
 */
const VOLCANO_BEARING = -2.55;
const [VOLCANO_X, VOLCANO_Z] = around(VOLCANO_BEARING);
export const VOLCANO: Landmark = {
  id: 'volcano',
  x: VOLCANO_X,
  z: VOLCANO_Z,
  // o −x local (a vila) aponta para a Ilha Pirata: (−cos ry, sin ry) = −(sin b, cos b)
  ry: Math.atan2(-Math.cos(VOLCANO_BEARING), Math.sin(VOLCANO_BEARING)),
  height: volcanoHeight,
  ground: volcanoGround,
  shore: volcanoShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.6,
  reach: 150,
};

/**
 * Ilha do Kraken: atrás da Ilha Pirata, à direita. Girada para a praia sul (com os braços entrando no mar e o
 * naufrágio na areia) ficar de frente para a Ilha Pirata.
 */
const KRAKEN_BEARING = 2.0;
const [KRAKEN_X, KRAKEN_Z] = around(KRAKEN_BEARING);
export const KRAKEN: Landmark = {
  id: 'kraken',
  x: KRAKEN_X,
  z: KRAKEN_Z,
  // o +z local (a praia sul) aponta para (sin ry, cos ry) = −(sin b, cos b)
  ry: KRAKEN_BEARING + Math.PI,
  height: krakenHeight,
  ground: krakenGround,
  shore: krakenShoreRadius,
  blend: [1.9, 2.5],
  clear: 3.8,
  reach: 230,
};

/**
 * Posto da Marinha: num segundo anel, bem à frente da proa e um pouco à esquerda, mais longe que as outras (`MARINHA_RING`
 * m da Ilha Pirata). Girado para o porto (+z local) ficar de frente para a Ilha Pirata.
 */
export const MARINHA_RING = 580;
const MARINHA_BEARING = -0.3;
export const MARINHA: Landmark = {
  id: 'marinha',
  x: Math.round(PIRATE_OUTPOST.x + MARINHA_RING * Math.sin(MARINHA_BEARING)),
  z: Math.round(PIRATE_OUTPOST.z + MARINHA_RING * Math.cos(MARINHA_BEARING)),
  ry: MARINHA_BEARING + Math.PI,
  height: marinhaHeight,
  ground: marinhaGround,
  shore: marinhaShoreRadius,
  blend: [1.8, 2.4],
  clear: 3.2,
  reach: MARINHA_REACH,
};

export const LANDMARKS: readonly Landmark[] = [PIRATE_OUTPOST, CAVEIRA, LUA, VOLCANO, KRAKEN, MARINHA];

/** Coordenadas locais da ilha `L` para o ponto do mundo (x, z). */
export function toLocal(L: Landmark, x: number, z: number): [number, number] {
  // Mundo em toro: a imagem de (x, z) mais perto da ilha (L.x, L.z ficam canônicos, em [-W/2, W/2))
  const dx = wrapDelta(L.x, x);
  const dz = wrapDelta(L.z, z);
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
/** As vagas do píer no mundo, lado a lado (a primeira é `SPAWN`): onde os jogadores de uma sala nascem primeiro. */
export const DOCK_SPAWNS = BERTHS.map((b, k) => (k === 0 ? SPAWN : { x: PIRATE_OUTPOST.x + b.x, z: PIRATE_OUTPOST.z + b.z, heading: b.heading }));

/** Material do chão no ponto do mundo (só dentro da ilha propriamente dita, onde ela não se mistura ao mar). */
export function landmarkGround(x: number, z: number, h: number, slope: number): number {
  for (const L of LANDMARKS) {
    const dx = wrapDelta(L.x, x);
    const dz = wrapDelta(L.z, z);
    if (dx * dx + dz * dz > L.reach * L.reach) continue;
    const [lx, lz] = toLocal(L, x, z);
    if (L.shore(lx, lz) >= L.blend[0]) continue;
    return L.ground(lx, lz, h, slope);
  }
  return GROUND.none;
}

/** Raio de costa de cada marco no ponto da última consulta (∞ fora do alcance), entre as duas passadas abaixo. */
const shoreAt = new Float64Array(LANDMARKS.length);

/**
 * Aplica os marcos sobre a altura procedural `h` no ponto do mundo (x, z). Primeiro o relevo procedural afunda em volta
 * de todos eles (anel de mar navegável); depois cada ilha entra por cima. Assim o anel de mar de uma ilha nunca afunda
 * a terra de outra vizinha.
 */
export function applyLandmarks(x: number, z: number, h: number): number {
  for (let k = 0; k < LANDMARKS.length; k++) {
    const L = LANDMARKS[k];
    const dx = wrapDelta(L.x, x);
    const dz = wrapDelta(L.z, z);
    shoreAt[k] = Infinity;
    if (dx * dx + dz * dz > L.reach * L.reach) continue;
    const [lx, lz] = toLocal(L, x, z);
    const r = L.shore(lx, lz);
    shoreAt[k] = r;
    if (r >= L.clear) continue;
    const clearW = 1 - sstep(L.blend[1], L.clear, r);
    h -= clearW * Math.max(0, h - CLEAR_DEPTH);
  }
  for (let k = 0; k < LANDMARKS.length; k++) {
    const L = LANDMARKS[k];
    const r = shoreAt[k];
    if (r >= L.blend[1]) continue;
    const w = 1 - sstep(L.blend[0], L.blend[1], r);
    const [lx, lz] = toLocal(L, x, z);
    h = Math.max(FLOOR, L.height(lx, lz)) * w + h * (1 - w);
  }
  return h;
}

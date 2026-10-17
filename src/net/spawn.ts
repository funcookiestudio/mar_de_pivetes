/**
 * Onde cada jogador começa no mar. Todos nascem no mesmo píer, então a sala distribui as vagas: cada jogador tem a
 * própria vaga (as do píer, lado a lado, e depois um leque de lugares à frente dele, no mar aberto), sem depender de
 * ninguém mais ter chegado antes. Se a vaga já tem navio por perto (alguém parou ali), vale a próxima livre.
 */

export interface SpawnSpot {
  x: number;
  z: number;
  /** Rumo do navio (rad): para longe do píer. */
  heading: number;
}

/** Distância mínima (m) entre o navio que nasce e qualquer outro. O casco tem ~11 m: sobra espaço para manobrar. */
export const SPAWN_GAP = 26;
/** Raios (m) dos anéis do leque e quantos lugares cada um tem; o leque abre ±75° em volta do rumo do píer. */
const RINGS = [
  { r: 55, n: 5 },
  { r: 85, n: 7 },
  { r: 115, n: 9 },
  { r: 145, n: 11 },
  { r: 175, n: 13 },
];
/** Uma vaga do píer está tomada se há navio a menos disto (m) dela (as vizinhas ficam a 10 m). */
export const BERTH_GAP = 5;
const FAN = (150 * Math.PI) / 180;
/** Fundo mínimo (m) no lugar e à volta dele (proa, popa e costados) para o navio não encalhar. */
const DEPTH_CENTER = -6;
const DEPTH_AROUND = -3;
const AROUND = 9;

/**
 * Lugares de partida, em ordem fixa: as vagas do píer primeiro, depois os anéis do mais perto ao mais longe, abertos a
 * partir do meio do píer.
 */
export function spawnSpots(docks: readonly SpawnSpot[]): SpawnSpot[] {
  const spots: SpawnSpot[] = [...docks];
  const cx = docks.reduce((a, d) => a + d.x, 0) / docks.length;
  const cz = docks.reduce((a, d) => a + d.z, 0) / docks.length;
  const heading = docks[0].heading;
  for (const { r, n } of RINGS) {
    for (let k = 0; k < n; k++) {
      // Do meio para as pontas, alternando os lados
      const side = k % 2 ? -1 : 1;
      const a = heading + side * Math.ceil(k / 2) * (FAN / (n - 1));
      spots.push({ x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, heading: a });
    }
  }
  return spots;
}

/** O lugar é mar fundo, com folga em volta (os do píer não são testados: ficam na bacia dragada). */
function deepEnough(s: SpawnSpot, depthAt: (x: number, z: number) => number): boolean {
  if (depthAt(s.x, s.z) > DEPTH_CENTER) return false;
  for (const [dx, dz] of [
    [AROUND, 0],
    [-AROUND, 0],
    [0, AROUND],
    [0, -AROUND],
  ]) {
    if (depthAt(s.x + dx, s.z + dz) > DEPTH_AROUND) return false;
  }
  return true;
}

/**
 * Vaga de partida da vaga `slot` da sala: a de mesmo número na lista, ou a próxima que esteja livre (nenhum navio de
 * `occupied` a menos de `BERTH_GAP` de uma vaga do píer, ou de `SPAWN_GAP` de um lugar no mar) e funda. Sem nenhuma
 * boa, devolve a de mesmo número.
 */
export function pickSpawn(
  slot: number,
  occupied: readonly { x: number; z: number }[],
  depthAt: (x: number, z: number) => number,
  docks: readonly SpawnSpot[],
): SpawnSpot {
  const spots = spawnSpots(docks);
  const first = ((slot % spots.length) + spots.length) % spots.length;
  for (let k = 0; k < spots.length; k++) {
    const i = (first + k) % spots.length;
    const s = spots[i];
    const dock = i < docks.length;
    if (!dock && !deepEnough(s, depthAt)) continue;
    const gap = dock ? BERTH_GAP : SPAWN_GAP;
    if (occupied.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < gap)) continue;
    return s;
  }
  return spots[first];
}

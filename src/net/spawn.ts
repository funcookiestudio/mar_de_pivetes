/**
 * Onde cada jogador começa no mar. Todos nascem no mesmo píer, então a sala distribui as vagas: cada jogador tem a
 * própria vaga (a do píer e, depois, um leque de lugares à frente dele, no mar aberto), sem depender de ninguém
 * mais ter chegado antes. Se a vaga já tem navio por perto (alguém parou ali), vale a próxima livre.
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
  { r: 45, n: 5 },
  { r: 75, n: 7 },
  { r: 105, n: 9 },
  { r: 135, n: 11 },
  { r: 165, n: 13 },
];
const FAN = (150 * Math.PI) / 180;
/** Fundo mínimo (m) no lugar e à volta dele (proa, popa e costados) para o navio não encalhar. */
const DEPTH_CENTER = -6;
const DEPTH_AROUND = -3;
const AROUND = 9;

/** Lugares de partida, em ordem fixa: o píer primeiro, depois os anéis do mais perto ao mais longe. */
export function spawnSpots(dock: SpawnSpot): SpawnSpot[] {
  const spots: SpawnSpot[] = [dock];
  for (const { r, n } of RINGS) {
    for (let k = 0; k < n; k++) {
      // Do meio para as pontas, alternando os lados
      const side = k % 2 ? -1 : 1;
      const a = dock.heading + side * Math.ceil(k / 2) * (FAN / (n - 1));
      const x = dock.x + Math.sin(a) * r;
      const z = dock.z + Math.cos(a) * r;
      spots.push({ x, z, heading: a });
    }
  }
  return spots;
}

/** O lugar é mar fundo, com folga em volta (o do píer não é testado: o píer o torna raso de propósito). */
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
 * `occupied` a menos de `SPAWN_GAP`) e funda. Sem nenhuma boa, devolve a de mesmo número.
 */
export function pickSpawn(
  slot: number,
  occupied: readonly { x: number; z: number }[],
  depthAt: (x: number, z: number) => number,
  dock: SpawnSpot,
): SpawnSpot {
  const spots = spawnSpots(dock);
  const first = ((slot % spots.length) + spots.length) % spots.length;
  for (let k = 0; k < spots.length; k++) {
    const s = spots[(first + k) % spots.length];
    if (s !== dock && !deepEnough(s, depthAt)) continue;
    if (occupied.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < SPAWN_GAP)) continue;
    return s;
  }
  return spots[first];
}

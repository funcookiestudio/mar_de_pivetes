/**
 * Balística pura (sem three, sem navegador): a mesma conta que o jogo usa para mover a bala de canhão e que a sala do
 * multiplayer (`server/core/room.ts`) usa para decidir os acertos entre jogadores. Mundo em toro: as distâncias
 * navio-bala são `wrapDelta`, então coordenadas canônicas (rede) e do quadro local (jogo) dão o mesmo acerto.
 */

import { HULL_CAPSULE } from '../../ship/physics/shipContact';
import { wrapDelta } from '../../core/torus';

/** Gravidade (m/s²), coeficiente de arrasto e passo de integração (s). */
export const BALLISTICS = { g: 9.8, CD: 0.004, DT: 1 / 120 } as const;

/** Arrasto de cada munição (o `cd` de `AMMO`, repetido aqui para a sala não depender da tabela do jogo). */
export const AMMO_CD = [1, 1.3, 3] as const;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Um subpasso: gravidade e arrasto do ar relativo ao vento. Muda `p` e `v`. */
export function stepBall(p: Vec3, v: Vec3, cd: number, wx = 0, wy = 0, wz = 0): void {
  const rx = v.x - wx, ry = v.y - wy, rz = v.z - wz;
  const s = Math.hypot(rx, ry, rz) * BALLISTICS.CD * cd, D = BALLISTICS.DT;
  v.x -= s * rx * D;
  v.y += (-BALLISTICS.g - s * ry) * D;
  v.z -= s * rz * D;
  p.x += v.x * D;
  p.y += v.y * D;
  p.z += v.z * D;
}

/** Volume do casco para os acertos: a cápsula da colisão entre navios (um pouco mais larga) e uma faixa de altura. */
export const HULL_HIT = { half: HULL_CAPSULE.half, radius: HULL_CAPSULE.radius + 0.3, below: 1.4, above: 3.4 };

/** Um navio alvo: posição e altura do casco, rumo (rad, 0 para +Z) e velocidade à vante (m/s). */
export interface HullTarget {
  id: number;
  x: number;
  y: number;
  z: number;
  hd: number;
  v: number;
}

/** O ponto (x, y, z) está dentro do casco do navio parado em (sx, sy, sz) com rumo `hd`? */
export function insideHull(x: number, y: number, z: number, sx: number, sy: number, sz: number, hd: number): boolean {
  if (y < sy - HULL_HIT.below || y > sy + HULL_HIT.above) return false;
  // Mundo em toro: a menor diferença dando a volta (uma bala que cruza a emenda acerta o navio do outro lado)
  const dx = wrapDelta(sx, x), dz = wrapDelta(sz, z);
  // Coordenadas do navio: ao longo do rumo e de lado
  const along = dx * Math.sin(hd) + dz * Math.cos(hd);
  const side = dx * Math.cos(hd) - dz * Math.sin(hd);
  const a = Math.max(-HULL_HIT.half, Math.min(HULL_HIT.half, along));
  return Math.hypot(along - a, side) < HULL_HIT.radius;
}

/** Corpo de quem está fora de navio (nadando ou em terra): cilindro vertical em (x, z), de `y - below` a `y + above`. */
export interface BodyTarget {
  id: number;
  x: number;
  y: number;
  z: number;
}
export const BODY_HIT = { radius: 0.7, below: 0.6, above: 1.3 };

/** O ponto (x, y, z) está dentro do corpo parado em (bx, by, bz)? */
export function insideBody(x: number, y: number, z: number, bx: number, by: number, bz: number): boolean {
  if (y < by - BODY_HIT.below || y > by + BODY_HIT.above) return false;
  return Math.hypot(wrapDelta(bx, x), wrapDelta(bz, z)) < BODY_HIT.radius;
}

export interface ShotTrace {
  /** Navio atingido (id do alvo), ou -1 se a bala caiu na água ou se perdeu. */
  id: number;
  /** Corpo atingido (id do `BodyTarget`), ou -1 (só quando `id` é -1). */
  body: number;
  /** Tempo de voo (s) e onde parou. */
  t: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Voo completo da bala a partir de `p0` com velocidade `v0`: o primeiro casco que ela atravessa (os alvos andam pelo
 * rumo e velocidade durante o voo) ou onde ela bate no chão (`ground`: terreno e ondas) ou cai abaixo de `water` (mar plano, sem `ground`).
 */
export function traceShot(
  p0: Vec3,
  v0: Vec3,
  cd: number,
  wind: { x: number; z: number },
  targets: readonly HullTarget[],
  water = 0,
  maxT = 15,
  /** Chão (terreno ou onda) em (x, z) no tempo de voo t e altura y; a bala para quando y <= chão (ver `groundPure.ts`). */
  ground?: (x: number, z: number, t: number, y: number) => number,
  /** Corpos de quem nada ou anda fora de navio (parados durante o voo). */
  bodies: readonly BodyTarget[] = [],
): ShotTrace {
  const p = { ...p0 }, v = { ...v0 };
  let t = 0;
  while (t < maxT) {
    stepBall(p, v, cd, wind.x, 0, wind.z);
    t += BALLISTICS.DT;
    for (const s of targets) {
      const sx = s.x + Math.sin(s.hd) * s.v * t, sz = s.z + Math.cos(s.hd) * s.v * t;
      if (insideHull(p.x, p.y, p.z, sx, s.y, sz, s.hd)) return { id: s.id, body: -1, t, ...p };
    }
    for (const b of bodies) if (insideBody(p.x, p.y, p.z, b.x, b.y, b.z)) return { id: -1, body: b.id, t, ...p };
    if (ground ? p.y <= ground(p.x, p.z, t, p.y) : p.y < water) return { id: -1, body: -1, t, ...p };
  }
  return { id: -1, body: -1, t, ...p };
}

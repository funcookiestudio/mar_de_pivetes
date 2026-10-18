import { wrapDelta, wrapCell, nearestImage, WORLD_SIZE } from '../../core/torus';

/**
 * Colisão das construções das ilhas com o jogador a pé ou nadando.
 *
 * Cada colisor é uma caixa orientada (giro só em y) ou um cilindro vertical, com faixa de altura [y0, y1]. O topo de
 * qualquer colisor serve de chão (píer, assoalho, degraus, caixotes) e o corpo bloqueia o jogador quando a faixa
 * dele (dos pés + degrau até a cabeça) cruza a do colisor (paredes, estacas, troncos). Caixas podem ter o topo
 * inclinado ao longo do z local (rampas).
 */
export interface Collider {
  x: number;
  z: number;
  /** Meia largura (x local) e meia profundidade (z local) da caixa; para cilindro, `hx` é o raio e `hz` < 0. */
  hx: number;
  hz: number;
  /** cos e sin do giro em y. */
  c: number;
  s: number;
  y0: number;
  y1: number;
  /** Quanto o topo (e a base) sobe por metro de z local: rampas. */
  slope: number;
}

export function boxCollider(x: number, z: number, w: number, d: number, ry: number, y0: number, y1: number, slope = 0): Collider {
  return { x, z, hx: w / 2, hz: d / 2, c: Math.cos(ry), s: Math.sin(ry), y0, y1, slope };
}

export function cylCollider(x: number, z: number, r: number, y0: number, y1: number): Collider {
  return { x, z, hx: r, hz: -1, c: 1, s: 0, y0, y1, slope: 0 };
}

/** O mesmo colisor girado `ry` em torno da origem e deslocado (x, y, z): como `PropBuilder.group`. */
export function moveCollider(k: Collider, x: number, y: number, z: number, ry: number): Collider {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  // Mesmo giro do three.js em y: x' = x·cos + z·sin, z' = −x·sin + z·cos
  const nc = k.c * c - k.s * s;
  const ns = k.s * c + k.c * s;
  return { ...k, x: x + k.x * c + k.z * s, z: z - k.x * s + k.z * c, c: nc, s: ns, y0: k.y0 + y, y1: k.y1 + y };
}

/** Raio do jogador (m). */
export const PLAYER_RADIUS = 0.3;
/** Degrau mais alto que se sobe andando (m). */
export const STEP_HEIGHT = 0.45;
/** Altura do corpo do jogador em pé (m). */
export const BODY_HEIGHT = 1.75;
/** Folga na borda: o jogador fica de pé enquanto o centro estiver a até isto (m) do chão do colisor. */
const EDGE_GRACE = 0.18;

const CELL = 4;
/** Células da grade espacial em volta do mundo (mundo em toro: os índices dão a volta). */
const CELLS_AROUND = WORLD_SIZE / CELL;

/** Colisores no mundo, numa grade espacial para as consultas por quadro custarem só os vizinhos. */
export class ColliderSet {
  private readonly cells = new Map<number, Collider[]>();
  private n = 0;

  get size(): number {
    return this.n;
  }

  private key(i: number, j: number): number {
    return (wrapCell(i, CELLS_AROUND) + 32768) * 65536 + (wrapCell(j, CELLS_AROUND) + 32768);
  }

  add(k: Collider): void {
    // Caixa envolvente, com margem para o raio do jogador e a folga da borda
    const ext = (k.hz < 0 ? k.hx : Math.abs(k.c) * k.hx + Math.abs(k.s) * k.hz) + PLAYER_RADIUS + EDGE_GRACE;
    const ez = (k.hz < 0 ? k.hx : Math.abs(k.s) * k.hx + Math.abs(k.c) * k.hz) + PLAYER_RADIUS + EDGE_GRACE;
    const i0 = Math.floor((k.x - ext) / CELL);
    const i1 = Math.floor((k.x + ext) / CELL);
    const j0 = Math.floor((k.z - ez) / CELL);
    const j1 = Math.floor((k.z + ez) / CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const id = this.key(i, j);
        let list = this.cells.get(id);
        if (!list) this.cells.set(id, (list = []));
        list.push(k);
      }
    }
    this.n++;
  }

  addAll(list: readonly Collider[], x = 0, y = 0, z = 0): void {
    for (const k of list) this.add(x || y || z ? moveCollider(k, x, y, z, 0) : k);
  }

  clear(): void {
    this.cells.clear();
    this.n = 0;
  }

  private near(x: number, z: number): Collider[] | undefined {
    return this.cells.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL)));
  }

  /** Topo mais alto sob (x, z) que não passe de `maxTop` (o que dá para subir); −∞ se não houver. */
  topAt(x: number, z: number, maxTop: number): number {
    const list = this.near(x, z);
    let best = -Infinity;
    if (!list) return best;
    for (const k of list) {
      const dx = wrapDelta(k.x, x);
      const dz = wrapDelta(k.z, z);
      let top: number;
      if (k.hz < 0) {
        const r = k.hx + EDGE_GRACE;
        if (dx * dx + dz * dz > r * r) continue;
        top = k.y1;
      } else {
        const lx = dx * k.c - dz * k.s;
        const lz = dx * k.s + dz * k.c;
        if (Math.abs(lx) > k.hx + EDGE_GRACE || Math.abs(lz) > k.hz + EDGE_GRACE) continue;
        top = k.y1 + k.slope * Math.max(-k.hz, Math.min(k.hz, lz));
      }
      if (top <= maxTop && top > best) best = top;
    }
    return best;
  }

  /** Alguma construção a menos de `r` m de (x, z) no chão (pá e bomba não mexem no relevo sob casas e píeres). */
  nearAny(x: number, z: number, r: number): boolean {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get(this.key(i, j));
        if (!list) continue;
        for (const k of list) {
          const dx = wrapDelta(k.x, x);
          const dz = wrapDelta(k.z, z);
          let d: number;
          if (k.hz < 0) {
            d = Math.hypot(dx, dz) - k.hx;
          } else {
            const lx = Math.abs(dx * k.c - dz * k.s) - k.hx;
            const lz = Math.abs(dx * k.s + dz * k.c) - k.hz;
            d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
          }
          if (d < r) return true;
        }
      }
    }
    return false;
  }

  /** (x, y, z) está dentro de algum volume (sem a folga da borda)? */
  contains(x: number, z: number, y: number): boolean {
    const list = this.near(x, z);
    if (!list) return false;
    for (const k of list) {
      if (y < k.y0 || y > k.y1) continue;
      const dx = wrapDelta(k.x, x);
      const dz = wrapDelta(k.z, z);
      if (k.hz < 0) {
        if (dx * dx + dz * dz <= k.hx * k.hx) return true;
      } else if (Math.abs(dx * k.c - dz * k.s) <= k.hx && Math.abs(dx * k.s + dz * k.c) <= k.hz) return true;
    }
    return false;
  }

  /** Base mais baixa sobre (x, z) que fique acima de `minY` (o teto de quem nada por baixo); +∞ se não houver. */
  bottomAt(x: number, z: number, minY: number): number {
    const list = this.near(x, z);
    let best = Infinity;
    if (!list) return best;
    for (const k of list) {
      const dx = wrapDelta(k.x, x);
      const dz = wrapDelta(k.z, z);
      let bot: number;
      if (k.hz < 0) {
        if (dx * dx + dz * dz > k.hx * k.hx) continue;
        bot = k.y0;
      } else {
        const lx = dx * k.c - dz * k.s;
        const lz = dx * k.s + dz * k.c;
        if (Math.abs(lx) > k.hx || Math.abs(lz) > k.hz) continue;
        bot = k.y0 + k.slope * lz;
      }
      if (bot >= minY && bot < best) best = bot;
    }
    return best;
  }

  /**
   * Empurra o círculo do jogador (raio `r`, em (x, z)) para fora de tudo que cruza a faixa de altura [lo, hi].
   * Devolve true se houve contato; a posição corrigida fica em `out`.
   */
  resolve(x: number, z: number, lo: number, hi: number, r: number, out: { x: number; z: number }): boolean {
    out.x = x;
    out.z = z;
    const list = this.near(x, z);
    if (!list) return false;
    let hit = false;
    // Duas passadas resolvem cantos entre duas paredes
    for (let pass = 0; pass < 2; pass++) {
      for (const k of list) {
        const dx = wrapDelta(k.x, out.x);
        const dz = wrapDelta(k.z, out.z);
        if (k.hz < 0) {
          if (k.y1 <= lo || k.y0 >= hi) continue;
          const R = k.hx + r;
          const d2 = dx * dx + dz * dz;
          if (d2 >= R * R) continue;
          const d = Math.sqrt(d2) || 1e-4;
          out.x = k.x + (dx / d) * R;
          out.z = k.z + (dz / d) * R;
          hit = true;
          continue;
        }
        let lx = dx * k.c - dz * k.s;
        let lz = dx * k.s + dz * k.c;
        const qz = Math.max(-k.hz, Math.min(k.hz, lz));
        const sl = k.slope * qz;
        if (k.y1 + sl <= lo || k.y0 + sl >= hi) continue;
        const qx = Math.max(-k.hx, Math.min(k.hx, lx));
        const ex = lx - qx;
        const ez = lz - qz;
        const e2 = ex * ex + ez * ez;
        if (e2 >= r * r) continue;
        if (e2 > 1e-8) {
          // Fora da caixa, encostando: afasta até o raio
          const e = Math.sqrt(e2);
          lx = qx + (ex / e) * r;
          lz = qz + (ez / e) * r;
        } else {
          // Centro dentro da caixa: sai pelo lado mais perto
          const px = k.hx - Math.abs(lx);
          const pz = k.hz - Math.abs(lz);
          if (px < pz) lx = (lx < 0 ? -1 : 1) * (k.hx + r);
          else lz = (lz < 0 ? -1 : 1) * (k.hz + r);
        }
        // De volta ao mundo (giro inverso)
        out.x = k.x + lx * k.c + lz * k.s;
        out.z = k.z - lx * k.s + lz * k.c;
        hit = true;
      }
    }
    if (hit) {
      // Mundo em toro: `k.x + ...` cai no quadro do colisor; devolve no ramo de quem chamou (|saída − entrada| < W/2)
      out.x = nearestImage(out.x, x);
      out.z = nearestImage(out.z, z);
    }
    return hit;
  }
}

/** Colisores de todas as ilhas desenhadas, em coordenadas do mundo (preenchido por `IslandProps`). */
export const WORLD_COLLIDERS = new ColliderSet();

/** Interiores de todas as ilhas (casas, farol), em coordenadas do mundo (preenchido por `IslandProps`). */
export const WORLD_INTERIORS = new ColliderSet();

/** Zona de perigo (lago de lava...): disco no mundo com a superfície em `y`. Quem afunda nele é jogado para fora. */
export interface Hazard {
  x: number;
  z: number;
  r: number;
  y: number;
  label: string;
}

/** Zonas de perigo de todas as ilhas, em coordenadas do mundo (preenchido por `IslandProps`). */
export const HAZARDS: Hazard[] = [];

/** A zona de perigo em que os pés (em `feet`) estão, se houver. */
export function hazardAt(x: number, z: number, feet: number): Hazard | null {
  for (const h of HAZARDS) {
    if (feet < h.y + 0.3 && wrapDelta(h.x, x) ** 2 + wrapDelta(h.z, z) ** 2 < h.r * h.r) return h;
  }
  return null;
}

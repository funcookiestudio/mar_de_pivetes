import { ILHAS } from '../world/archipelago';
import { LANDMARKS, toWorld, type Landmark } from '../world/islands/landmarks';
import { BODY_HEIGHT, hazardAt, PLAYER_RADIUS, STEP_HEIGHT, WORLD_COLLIDERS } from '../world/islands/colliders';

/** Destinos do teletransporte, na ordem das teclas 0, 1, 2...: o posto pirata e as outras ilhas desenhadas. */
export const TELEPORT_NAMES: Record<string, string> = {
  pirate: 'Posto Pirata',
  caveira: 'Ilha da Caveira',
  lua: 'Ilha da Lua Minguante',
  volcano: 'Ilha do Vulcão',
  kraken: 'Ilha do Kraken',
};

/** Onde cada ilha prefere receber o jogador (coordenadas locais): o píer, a vila, a frente do crânio... */
const PREFERRED: Record<string, { lx: number; lz: number; strict: boolean }> = {
  pirate: { lx: -2, lz: 26.5, strict: false },
  caveira: { lx: 8, lz: -10, strict: true },
  lua: { lx: 0, lz: 0, strict: true },
  volcano: { lx: -35, lz: 0, strict: true },
  kraken: { lx: 0, lz: 12, strict: true },
};

const out = { x: 0, z: 0 };

/** Ponto livre de pé: em terra seca, fora da lava, sem construção em cima nem encostada. */
function standable(x: number, z: number, strict: boolean): number | null {
  const h = ILHAS.tH(x, z);
  const y = Math.max(h, WORLD_COLLIDERS.topAt(x, z, h + STEP_HEIGHT));
  if (strict) {
    if (h < 1.2 || h > 8) return null;
    if (Math.abs(ILHAS.tH(x + 2, z) - ILHAS.tH(x - 2, z)) > 1.5 || Math.abs(ILHAS.tH(x, z + 2) - ILHAS.tH(x, z - 2)) > 1.5) return null;
  } else if (y < 0.3) return null;
  if (hazardAt(x, z, y)) return null;
  if (WORLD_COLLIDERS.resolve(x, z, y + STEP_HEIGHT, y + BODY_HEIGHT, PLAYER_RADIUS + 0.4, out)) return null;
  return y;
}

/** Procura em anéis a partir do ponto preferido da ilha o primeiro lugar onde dá para ficar de pé. */
export function findTeleportSpot(L: Landmark): { x: number; z: number; y: number } | null {
  const p = PREFERRED[L.id] ?? { lx: 0, lz: 0, strict: true };
  for (let r = 0; r <= 70; r += 2) {
    const n = r === 0 ? 1 : Math.ceil((2 * Math.PI * r) / 2);
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      const [x, z] = toWorld(L, p.lx + r * Math.cos(a), p.lz + r * Math.sin(a));
      const y = standable(x, z, p.strict);
      if (y !== null) return { x, z, y };
    }
  }
  return null;
}

/** Destino da tecla `index` (0 = posto pirata), ou null se não existe. */
export function teleportTarget(index: number): { name: string; x: number; z: number; y: number; cx: number; cz: number } | null {
  const L = LANDMARKS[index];
  if (!L) return null;
  const spot = findTeleportSpot(L);
  return spot ? { name: TELEPORT_NAMES[L.id] ?? L.id, ...spot, cx: L.x, cz: L.z } : null;
}

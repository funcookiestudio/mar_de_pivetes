import { LODRingConfig } from './types';

/**
 * Definições e cálculo de anéis concêntricos de chunks de terreno.
 * Permite renderização progressiva por distância (LOD).
 */
export const DEFAULT_LOD_RINGS: LODRingConfig[] = [
  {
    ringIndex: 0,
    name: 'Near (Interativo / Deformável)',
    innerRadius: 0,
    outerRadius: 140,
    cellSize: 1.5,
    cellsPerChunk: 16,
    chunkWorldSize: 24, // 16 * 1.5m = 24m
    maxActiveChunks: 72,
    priority: 1,
    skirtHeight: 1.5
  },
  {
    ringIndex: 1,
    name: 'Mid (Ilhas Próximas / Silhueta Média)',
    innerRadius: 128,
    outerRadius: 400,
    cellSize: 3.0,
    cellsPerChunk: 16,
    chunkWorldSize: 48, // 16 * 3.0m = 48m
    maxActiveChunks: 64,
    priority: 2,
    skirtHeight: 3.0
  },
  {
    ringIndex: 2,
    name: 'Far (Horizonte / Topografia Distante)',
    innerRadius: 384,
    outerRadius: 1000,
    cellSize: 6.0,
    cellsPerChunk: 16,
    chunkWorldSize: 96, // 16 * 6.0m = 96m
    maxActiveChunks: 48,
    priority: 3,
    skirtHeight: 6.0
  }
];

export class TerrainChunkRing {
  public rings: LODRingConfig[];

  constructor(rings: LODRingConfig[] = DEFAULT_LOD_RINGS) {
    this.rings = [...rings].sort((a, b) => a.ringIndex - b.ringIndex);
  }

  /**
   * Determina qual anel de LOD deve conter uma coordenada de mundo (x, z) relativa ao foco.
   */
  public getRingForDistance(distance: number): LODRingConfig {
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      if (distance <= ring.outerRadius) {
        return ring;
      }
    }
    return this.rings[this.rings.length - 1];
  }

  /**
   * Converte coordenadas de mundo em coordenadas de grid de chunk para um anel específico.
   */
  public worldToChunkCoord(wx: number, wz: number, ringIndex: number): { cx: number; cz: number } {
    const ring = this.rings[ringIndex] || this.rings[0];
    const size = ring.chunkWorldSize;
    return {
      cx: Math.floor(wx / size),
      cz: Math.floor(wz / size)
    };
  }

  /**
   * Converte coordenadas de chunk para o ponto central no mundo.
   */
  public chunkToWorldCenter(cx: number, cz: number, ringIndex: number): { x: number; z: number } {
    const ring = this.rings[ringIndex] || this.rings[0];
    const size = ring.chunkWorldSize;
    return {
      x: (cx + 0.5) * size,
      z: (cz + 0.5) * size
    };
  }

  /**
   * Avalia a distância entre o centro de um chunk e o ponto de foco.
   */
  public getChunkDistance(cx: number, cz: number, ringIndex: number, focusX: number, focusZ: number): number {
    const center = this.chunkToWorldCenter(cx, cz, ringIndex);
    return Math.hypot(center.x - focusX, center.z - focusZ);
  }

  /**
   * Gera a lista de candidatos a chunks para um anel de LOD específico ao redor do foco.
   */
  public getCandidateChunksForRing(
    ringIndex: number,
    focusX: number,
    focusZ: number
  ): Array<{ cx: number; cz: number; distance: number; ringIndex: number }> {
    const ring = this.rings[ringIndex];
    if (!ring) return [];

    const centerCoord = this.worldToChunkCoord(focusX, focusZ, ringIndex);
    const radiusInChunks = Math.ceil(ring.outerRadius / ring.chunkWorldSize);
    const minRadiusSq = (ring.innerRadius * 0.9) ** 2;
    const maxRadiusSq = (ring.outerRadius * 1.1) ** 2;

    const results: Array<{ cx: number; cz: number; distance: number; ringIndex: number }> = [];

    for (let dz = -radiusInChunks; dz <= radiusInChunks; dz++) {
      for (let dx = -radiusInChunks; dx <= radiusInChunks; dx++) {
        const cx = centerCoord.cx + dx;
        const cz = centerCoord.cz + dz;
        const dist = this.getChunkDistance(cx, cz, ringIndex, focusX, focusZ);
        const distSq = dist * dist;

        if ((ring.innerRadius === 0 || distSq >= minRadiusSq) && distSq <= maxRadiusSq) {
          results.push({ cx, cz, distance: dist, ringIndex });
        }
      }
    }

    results.sort((a, b) => a.distance - b.distance);
    return results.slice(0, ring.maxActiveChunks);
  }
}

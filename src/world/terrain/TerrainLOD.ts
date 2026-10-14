import * as THREE from 'three';
import { TerrainChunkRing, DEFAULT_LOD_RINGS } from './TerrainChunkRing';
import { LODRingConfig, TerrainLODChunk, TerrainLODStats } from './types';
import { baseH, CELL, CS, CW } from '../archipelago';

export interface TerrainLODOptions {
  rings?: LODRingConfig[];
  hysteresisDistance?: number;
}

/**
 * Coordenador de LOD (Level of Detail) Distante e Anéis de Chunks.
 * Estrutura extensível para streaming progressivo com anéis concêntricos ao redor do jogador/embarcação.
 */
export class TerrainLODManager {
  public ringHelper: TerrainChunkRing;
  public hysteresis: number;

  private activeChunks: Map<string, TerrainLODChunk> = new Map();
  private focusPos = new THREE.Vector2(0, 0);
  private lastUpdatePos = new THREE.Vector2(-99999, -99999);

  constructor(options: TerrainLODOptions = {}) {
    this.ringHelper = new TerrainChunkRing(options.rings ?? DEFAULT_LOD_RINGS);
    this.hysteresis = options.hysteresisDistance ?? 16.0;
  }

  /**
   * Atualiza os anéis de LOD com base na nova posição do jogador/câmera.
   */
  public updateFocus(focusX: number, focusZ: number, force: boolean = false): boolean {
    const distSq = (focusX - this.lastUpdatePos.x) ** 2 + (focusZ - this.lastUpdatePos.y) ** 2;
    if (!force && distSq < 8.0 * 8.0) {
      return false;
    }

    this.focusPos.set(focusX, focusZ);
    this.lastUpdatePos.set(focusX, focusZ);

    // Planeja chunks ativos em todos os anéis
    const desiredKeys = new Set<string>();

    for (const ring of this.ringHelper.rings) {
      const candidates = this.ringHelper.getCandidateChunksForRing(ring.ringIndex, focusX, focusZ);
      for (const cand of candidates) {
        const key = `R${cand.ringIndex}_${cand.cx},${cand.cz}`;
        desiredKeys.add(key);

        if (!this.activeChunks.has(key)) {
          const center = this.ringHelper.chunkToWorldCenter(cand.cx, cand.cz, cand.ringIndex);
          this.activeChunks.set(key, {
            key,
            cx: cand.cx,
            cz: cand.cz,
            ringIndex: cand.ringIndex,
            lodLevel: cand.ringIndex,
            worldX: center.x,
            worldZ: center.z,
            distanceToFocus: cand.distance,
            isLoaded: false
          });
        }
      }
    }

    // Limpa chunks além do limite com histerese
    for (const [key, chunk] of this.activeChunks) {
      if (!desiredKeys.has(key)) {
        const ring = this.ringHelper.rings[chunk.ringIndex];
        const dist = Math.hypot(chunk.worldX - focusX, chunk.worldZ - focusZ);
        if (dist > (ring ? ring.outerRadius + this.hysteresis : 1000)) {
          this.activeChunks.delete(key);
        }
      }
    }

    return true;
  }

  /**
   * Retorna estatísticas de telemetria do sistema de LOD.
   */
  public getStats(): TerrainLODStats {
    let r0 = 0, r1 = 0, r2 = 0;
    for (const c of this.activeChunks.values()) {
      if (c.ringIndex === 0) r0++;
      else if (c.ringIndex === 1) r1++;
      else r2++;
    }

    // 512 triângulos por chunk padrão (16x16 células * 2)
    const trianglesPerChunk = 512;
    const totalTriangles = (r0 + r1 + r2) * trianglesPerChunk;

    return {
      totalChunks: this.activeChunks.size,
      ring0Chunks: r0,
      ring1Chunks: r1,
      ring2Chunks: r2,
      activeTriangles: totalTriangles,
      lastFocusPos: { x: this.focusPos.x, z: this.focusPos.y }
    };
  }

  /**
   * Retorna os chunks ordenados por prioridade para geração/carregamento assíncrono.
   */
  public getPendingLoadQueue(): TerrainLODChunk[] {
    const pending = Array.from(this.activeChunks.values()).filter(c => !c.isLoaded);
    return pending.sort((a, b) => {
      if (a.ringIndex !== b.ringIndex) {
        return a.ringIndex - b.ringIndex; // Chunks mais próximos primeiro
      }
      return a.distanceToFocus - b.distanceToFocus;
    });
  }

  /**
   * Marca um chunk como carregado na GPU.
   */
  public markChunkLoaded(key: string, mesh?: THREE.Mesh): void {
    const chunk = this.activeChunks.get(key);
    if (chunk) {
      chunk.isLoaded = true;
      chunk.mesh = mesh;
    }
  }

  public clear(): void {
    this.activeChunks.clear();
  }
}

/** Instância atual (ligação viva do ES; troca depois de `recreateTerrainLOD()`). */
export let terrainLOD = new TerrainLODManager();

/** Descarta a instância atual e cria uma nova, sem anéis nem chunks ativos. */
export function recreateTerrainLOD(): TerrainLODManager {
  terrainLOD.clear();
  terrainLOD = new TerrainLODManager();
  return terrainLOD;
}

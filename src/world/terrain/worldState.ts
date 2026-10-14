export interface TerrainWorldState {
  seedX: number;
  seedZ: number;
  /** Cada item: [chave do vértice, delta de altura, terra exposta, queimado]. */
  edits: number[][];
}

/** Valida um JSON de mundo salvo; devolve null se estiver malformado. */
export function parseTerrainWorld(json: string): TerrainWorldState | null {
  try {
    const s = JSON.parse(json) as Partial<TerrainWorldState> | null;
    if (!s || !Number.isFinite(s.seedX) || !Number.isFinite(s.seedZ) || !Array.isArray(s.edits)) return null;
    for (const e of s.edits) {
      if (!Array.isArray(e) || e.length !== 4 || !e.every(Number.isFinite)) return null;
    }
    return { seedX: s.seedX as number, seedZ: s.seedZ as number, edits: s.edits };
  } catch {
    return null;
  }
}

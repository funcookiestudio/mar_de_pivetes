export interface TerrainWorldState {
  seedX: number;
  seedZ: number;
  /** Cada item: [chave do vértice, delta de altura, terra exposta, queimado]. */
  edits: number[][];
  /** Lado do mundo (m) em que as chaves foram gravadas. Ausente = salvo antes do mundo em toro (chaves em coordenadas infinitas). */
  worldSize?: number;
  /** Versão do layout das ilhas (`LAYOUT_VERSION`) em que as edições foram gravadas. Ausente = layout 1 (descartadas). */
  layout?: number;
  /** Detalhe fino (0,5 m): [chave do vértice fino, altura, terra, queimado]. Ausente em mundos salvos antes dele. */
  fine?: number[][];
}

/** Valida um JSON de mundo salvo; devolve null se estiver malformado. */
export function parseTerrainWorld(json: string): TerrainWorldState | null {
  try {
    const s = JSON.parse(json) as Partial<TerrainWorldState> | null;
    if (!s || !Number.isFinite(s.seedX) || !Number.isFinite(s.seedZ) || !Array.isArray(s.edits)) return null;
    for (const e of s.edits) {
      if (!Array.isArray(e) || e.length !== 4 || !e.every(Number.isFinite)) return null;
    }
    if (s.fine !== undefined) {
      if (!Array.isArray(s.fine)) return null;
      for (const e of s.fine) {
        if (!Array.isArray(e) || e.length !== 4 || !e.every(Number.isFinite)) return null;
      }
    }
    if (s.worldSize !== undefined && !Number.isFinite(s.worldSize)) return null;
    return {
      seedX: s.seedX as number,
      seedZ: s.seedZ as number,
      ...(s.worldSize !== undefined ? { worldSize: s.worldSize } : {}),
      ...(Number.isFinite(s.layout) ? { layout: s.layout } : {}),
      edits: s.edits,
      ...(s.fine ? { fine: s.fine } : {})
    };
  } catch {
    return null;
  }
}

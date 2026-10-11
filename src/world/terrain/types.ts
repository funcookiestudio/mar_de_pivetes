import * as THREE from 'three';

export interface LODRingConfig {
  ringIndex: number;
  name: string;
  innerRadius: number;   // Raio interno em metros
  outerRadius: number;   // Raio externo em metros
  cellSize: number;      // Tamanho de cada célula em metros
  cellsPerChunk: number; // Células por lado do chunk (ex: 16 ou 8)
  chunkWorldSize: number;// Largura total do chunk no mundo (cellSize * cellsPerChunk)
  maxActiveChunks: number;
  priority: number;
  skirtHeight?: number;  // Altura da saia perimetral para evitar frestas entre LODs
}

export interface TerrainLODChunk {
  key: string;
  cx: number;
  cz: number;
  ringIndex: number;
  lodLevel: number;
  worldX: number;
  worldZ: number;
  distanceToFocus: number;
  isLoaded: boolean;
  mesh?: THREE.Mesh;
}

export interface TerrainLODStats {
  totalChunks: number;
  ring0Chunks: number;
  ring1Chunks: number;
  ring2Chunks: number;
  activeTriangles: number;
  lastFocusPos: { x: number; z: number };
}

import * as THREE from 'three';
import { clamp } from '../core/math';
import { COARSE_CELLS, WORLD_SIZE, nearestImage, wrapCell } from '../core/torus';
import { Audio } from '../core/audio';
import { onRebase } from '../core/rebaseCore';
import { perfCount } from '../debug/perfMetrics';
import { shadeColor, tmpColor } from './terrain/terrainColor';
import { landmarkGround, SPAWN } from './islands/landmarks';
import { GROUND_COLORS } from './islands/palette';
import type { TerrainWorldState } from './terrain/worldState';
import { TerrainEffects } from './terrain/terrainEffects';
import type { TerrainToolMode } from './terrain/tools/toolTypes';
import { BOMB, SHOVEL, shovelHeight, soilKind, type Soil } from './terrain/tools/toolRules';
import { cellInterp, FINE, FineLayer, SUB } from './terrain/fineTerrain';
import type { FxKind, TerrainCell, WorldData } from '../net/protocol';

const T = THREE;

// Constantes estruturais da grade de chunks
export const CELL = 2;              // Largura de cada célula em metros
export const CS = 16;               // Quantidade de células por lado do chunk (16x16 = 256 células = 512 triângulos)
export const W = CS + 1;            // Vértices por lado (17x17 = 289 vértices)
export const CW = CS * CELL;        // Largura total de um chunk no mundo (32 metros)
export const VR = 4;                // Raio de varredura em chunks (stream radius)
/** Distância² (em chunks) até onde o chão é criado na hora: 2 = o anel de 3x3 ao redor do foco. */
export const NEAR_RING_D2 = 2;
/** Chunks soltos guardados para reaproveitar (cada um tem ~45 KB de buffers e uma geometria na GPU). */
const CHUNK_POOL_MAX = 12;
export const TARGET_ACTIVE_CHUNKS = 64; // 64 chunks x 512 triângulos = exatamente 32.768 triângulos (idêntico à malha do oceano)
export { MIN_HEIGHT, MAX_HEIGHT } from './terrain/terrainBounds';
import { MIN_HEIGHT, MAX_HEIGHT, UNDERWATER_HIDE_Y } from './terrain/terrainBounds';

export {
  baseH,
  terrainHash,
  terrainNoise,
  terrainFbm,
  getTerrainSeedOffset,
  setTerrainSeedOffset
} from './terrain/heightField';
import { baseH, getTerrainSeedOffset, setTerrainSeedOffset } from './terrain/heightField';
import { LAYOUT_VERSION } from './islands/layout';

/** Chunks em volta do mundo por eixo (mundo em toro). */
const CHUNKS_AROUND = COARSE_CELLS / CS;

/**
 * Chave global única para vértice inteiro (i, j). Mundo em toro: os índices dão a volta (módulo `COARSE_CELLS`), então
 * uma edição de cada lado da emenda (i e i + N) compartilha a mesma chave. Dentro de ±W/2 a chave é a de sempre.
 */
export const EK = (i: number, j: number): number => (wrapCell(i, COARSE_CELLS) + 1e6) * 2e6 + (wrapCell(j, COARSE_CELLS) + 1e6);
/** Índices (i, j) de uma chave `EK` (a mesma conta das células finas). */
export function keyIndex(key: number): [number, number] {
  const j = (key % 2e6) - 1e6;
  return [Math.round((key - (j + 1e6)) / 2e6) - 1e6, j];
}

export interface ChunkData {
  cx: number;
  cz: number;
  base: Float32Array; // Alturas base procedurais
  hh: Float32Array;   // Alturas atuais computadas com edits
  dd: Float32Array;   // Camada de terra/escavação exposta
  bb: Float32Array;   // Camada de queimado/explosão
  pos: Float32Array;  // Posições dos vértices (BufferAttribute)
  col: Float32Array;  // Cores dos vértices (BufferAttribute)
  geo: THREE.BufferGeometry;
  mesh: THREE.Mesh;
  /** Inteiro abaixo de `UNDERWATER_HIDE_Y`: só aparece mergulhando. */
  deep?: boolean;
}

/**
 * Gerenciador de Terreno Procedural Infinito com Deformação em Tempo Real
 */
export class ArchipelagoTerrainManager {
  public group: THREE.Group = new THREE.Group();
  public edits: Map<number, Float32Array> = new Map();
  /** Detalhe fino (0,5 m) onde o jogador cavou, quebrou pedra ou explodiu. */
  public readonly fine = new FineLayer();
  public chunks: Map<string, ChunkData> = new Map();

  private terrainMaterial: THREE.MeshLambertMaterial;
  /** Mergulhando, o fundo fundo (escondido da superfície pelo mar opaco) aparece. */
  private showDeep = false;
  // Partículas, onda de choque e tremor de câmera
  private effects = new TerrainEffects();

  // Ferramentas ativas de deformação
  public toolMode: TerrainToolMode = 'none';
  public shovelRadius: number = 0.5; // 50 cm para escavar e aterrar
  public bombRadius: number = BOMB.RADIUS;
  public toolRadius: number = 0.5;
  public onModified?: (x: number, z: number, radius: number) => void;
  /** Chaves das células (grossas e finas) que uma ferramenta deste jogador mudou: o multiplayer manda à sala. */
  public onCellsChanged?: (coarse: number[], fine: number[]) => void;
  /** Efeito de ferramenta deste jogador (estouro, pá, picareta), para os outros verem e ouvirem. */
  public onFx?: (k: FxKind, x: number, y: number, z: number) => void;
  private lastStreamKey = '';
  /** Chunk sob o foco do último `stream` (para levar eventos canônicos da rede à imagem que está na tela). */
  private focusCx = 0;
  private focusCz = 0;
  /** Chunk em construção, calculado em fatias de linhas ao longo de vários quadros (ver `stream`). */
  private job: { cx: number; cz: number; base: Float32Array; row: number; waited?: boolean } | null = null;
  /** Orçamento de CPU por quadro para construir chunks novos, em ms (o cálculo da altura base é o trecho caro). */
  public streamBudgetMs = 2;
  /** Chunks soltos (malha, buffers) guardados para o próximo chunk: sem alocar nem recriar buffers da GPU a cada fileira. */
  private pool: ChunkData[] = [];
  /** Chunks a descartar de verdade (geometria da GPU), um por quadro. */
  private disposeQueue: ChunkData[] = [];
  /** Média móvel (ms) do custo de montar um chunk depois das alturas prontas: o quadro só o começa se couber no orçamento. */
  private buildCostMs = 1;
  /** Os `TARGET_ACTIVE_CHUNKS` do chunk central atual, do mais perto ao mais longe (recalculado só ao trocar de chunk). */
  private selection: [number, number, number][] = [];
  private baseCache = new Map<number, number>();
  private baseCacheSeedX = NaN;
  private baseCacheSeedZ = NaN;

  constructor() {
    this.terrainMaterial = new T.MeshLambertMaterial({
      vertexColors: true,
      reflectivity: 0.2
    });

    this.group.add(this.effects.group);
  }

  public get cameraShake(): number {
    return this.effects.cameraShake;
  }

  /**
   * Rebase do quadro local (ver `core/rebase.ts`): subtrai dx/dz (múltiplos de W) das chaves e das posições dos chunks.
   * As alturas são periódicas, então os chunks seguem válidos; só mudam de índice e de lugar.
   */
  public rebase(dx: number, dz: number): void {
    const sx = Math.round(dx / CW), sz = Math.round(dz / CW);
    const all = [...this.chunks.values()];
    this.chunks.clear();
    for (const ch of all) {
      ch.cx -= sx;
      ch.cz -= sz;
      ch.mesh.position.set(ch.cx * CW, 0, ch.cz * CW);
      this.chunks.set(`${ch.cx},${ch.cz}`, ch);
    }
    if (this.job) {
      this.job.cx -= sx;
      this.job.cz -= sz;
    }
    this.focusCx -= sx;
    this.focusCz -= sz;
    this.lastStreamKey = '';
    this.selection = [];
    this.effects.rebase(dx, dz);
  }

  /** Mostra (mergulhando) ou esconde o fundo abaixo de `UNDERWATER_HIDE_Y`. */
  public setShowDeep(on: boolean): void {
    if (on === this.showDeep) return;
    this.showDeep = on;
    for (const ch of this.chunks.values()) if (ch.mesh) ch.mesh.visible = on || !ch.deep;
  }

  public getMaterial(): THREE.Material {
    return this.terrainMaterial;
  }

  public getSeed(): { sx: number; sz: number } {
    const s = getTerrainSeedOffset();
    return { sx: s.x, sz: s.z };
  }

  public setSeed(sx: number, sz: number): void {
    setTerrainSeedOffset(sx, sz);
    this.clearAll();
  }

  public getEdit(i: number, j: number, createIfMissing: boolean = false): Float32Array | undefined {
    const key = EK(i, j);
    let edit = this.edits.get(key);
    if (!edit && createIfMissing) {
      edit = new Float32Array(3); // [delta_altura, terra_escavada, queimado]
      this.edits.set(key, edit);
    }
    return edit;
  }

  /** Altura do vértice inteiro (i, j): base procedural + edição. */
  private vertexHeight(i: number, j: number): number {
    const k = EK(i, j);
    const e = this.edits.get(k);
    return this.cachedBaseH(k, i, j) + (e ? e[0] : 0);
  }

  /** Altura base procedural no vértice (gi, gj) da grade de 2 m (a dos chunks e do mapa de altura), via cache. */
  public baseHeightAtGrid(gi: number, gj: number): number {
    return this.cachedBaseH(EK(gi, gj), gi, gj);
  }

  /** baseH é cara (vários FBM); cache limitado, invalidado quando a seed muda. */
  private cachedBaseH(k: number, i: number, j: number): number {
    const seed = getTerrainSeedOffset();
    if (seed.x !== this.baseCacheSeedX || seed.z !== this.baseCacheSeedZ || this.baseCache.size > 200000) {
      this.baseCache.clear();
      this.baseCacheSeedX = seed.x;
      this.baseCacheSeedZ = seed.z;
    }
    let h = this.baseCache.get(k);
    if (h === undefined) {
      h = baseH(i * CELL, j * CELL);
      this.baseCache.set(k, h);
    }
    return h;
  }

  /**
   * Obtém a altitude em qualquer coordenada de mundo (x, z), interpolada sobre os
   * mesmos triângulos da malha (diagonal alternada por (i + j) & 1, como em fillChunk).
   */
  public getHeight(x: number, z: number): number {
    return this.coarseHeight(x, z) + this.fine.delta(x, z);
  }

  /** Altura só da malha de 2 m (sem o detalhe fino). */
  private coarseHeight(x: number, z: number): number {
    const gx = x / CELL;
    const gz = z / CELL;
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const u = gx - i;
    const v = gz - j;
    // Caminho rápido: coordenada sobre um vértice
    if (u === 0 && v === 0) return this.vertexHeight(i, j);
    return cellInterp(
      u, v, (i + j) & 1,
      this.vertexHeight(i, j), this.vertexHeight(i + 1, j), this.vertexHeight(i, j + 1), this.vertexHeight(i + 1, j + 1)
    );
  }

  /**
   * Atualiza malha de um chunk específico calculando normais e cores facetadas
   */
  public fillChunk(ch: ChunkData, cells?: { i0: number; i1: number; j0: number; j1: number }): void {
    const x0 = ch.cx * CS;
    const z0 = ch.cz * CS;
    const { hh, dd, bb, pos, col } = ch;
    const ci0 = cells ? Math.max(0, cells.i0) : 0;
    const ci1 = cells ? Math.min(CS - 1, cells.i1) : CS - 1;
    const cj0 = cells ? Math.max(0, cells.j0) : 0;
    const cj1 = cells ? Math.min(CS - 1, cells.j1) : CS - 1;
    if (ci0 > ci1 || cj0 > cj1) return;

    let maxH = -Infinity;
    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const e = this.edits.get(EK(x0 + i, z0 + j));
        const h = ch.base[k] + (e ? e[0] : 0);
        hh[k] = h;
        if (h > maxH) maxH = h;
        dd[k] = e ? e[1] : 0;
        bb[k] = e ? e[2] : 0;
      }
    }
    // Chunk inteiro abaixo da água: o oceano é opaco, então ninguém o vê. Sem malha desenhada, sem draw call.
    ch.deep = maxH < UNDERWATER_HIDE_Y;
    if (ch.mesh) ch.mesh.visible = this.showDeep || !ch.deep;

    // Chunk com escavação em detalhe: refaz a malha inteira (células finas em 4×4)
    if (this.chunkHasFine(ch)) {
      this.fillFine(ch);
      return;
    }

    for (let j = cj0; j <= cj1; j++) {
      for (let i = ci0; i <= ci1; i++) {
        let p = (j * CS + i) * 18;
        const a = j * W + i;
        const b = a + 1;
        const c = a + W;
        const d = c + 1;
        const t = ((i + j) & 1) ? [a, c, b, b, c, d] : [a, c, d, a, d, b];

        for (let q = 0; q < 6; q += 3) {
          const x = t[q];
          const y = t[q + 1];
          const z = t[q + 2];
          const h0 = hh[x];
          const h1 = hh[y];
          const h2 = hh[z];

          const avgH = (h0 + h1 + h2) / 3;
          const slope = (Math.max(h0, h1, h2) - Math.min(h0, h1, h2)) / CELL;
          const avgD = (dd[x] + dd[y] + dd[z]) / 3;
          const avgB = (bb[x] + bb[y] + bb[z]) / 3;
          const variation = (i * 7 + j * 13 + q) % 5;
          const avgBase = (ch.base[x] + ch.base[y] + ch.base[z]) / 3;

          shadeColor(avgH, slope, avgD, avgB, variation, avgBase);
          // Ilhas desenhadas: cores do modelo (onde o jogador não cavou nem queimou).
          if (avgD < 0.05 && avgB < 0.05) {
            const wx = (x0 + ((t[q] % W) + (t[q + 1] % W) + (t[q + 2] % W)) / 3) * CELL;
            const wz = (z0 + (((t[q] / W) | 0) + ((t[q + 1] / W) | 0) + ((t[q + 2] / W) | 0)) / 3) * CELL;
            const g = landmarkGround(wx, wz, avgH, slope);
            if (g) tmpColor.setHex(GROUND_COLORS[g]).multiplyScalar(0.9 + 0.04 * variation);
          }

          for (let m = 0; m < 3; m++) {
            const v = t[q + m];
            pos[p] = (v % W) * CELL;
            pos[p + 1] = hh[v];
            pos[p + 2] = ((v / W) | 0) * CELL;

            col[p] = tmpColor.r;
            col[p + 1] = tmpColor.g;
            col[p + 2] = tmpColor.b;
            p += 3;
          }
        }
      }
    }

    ch.geo.attributes.position.needsUpdate = true;
    ch.geo.attributes.color.needsUpdate = true;
    ch.geo.computeVertexNormals();
    ch.geo.computeBoundingSphere();
  }

  private chunkHasFine(ch: ChunkData): boolean {
    if (this.fine.cells.size === 0) return false;
    const x0 = ch.cx * CS;
    const z0 = ch.cz * CS;
    for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) if (this.fine.hasCell(x0 + i, z0 + j)) return true;
    return false;
  }

  /**
   * Malha de um chunk com detalhe fino: células normais em 2 triângulos e as escavadas em 4×4 quadradinhos de 0,5 m
   * (32 triângulos), com a mesma diagonal da célula grossa. Cores pela mesma regra de `fillChunk`.
   */
  private fillFine(ch: ChunkData): void {
    const x0 = ch.cx * CS;
    const z0 = ch.cz * CS;
    const { hh, dd, bb, base } = ch;
    let nFine = 0;
    for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) if (this.fine.hasCell(x0 + i, z0 + j)) nFine++;
    const nTri = (CS * CS - nFine) * 2 + nFine * SUB * SUB * 2;
    if (ch.pos.length !== nTri * 9) {
      ch.pos = new Float32Array(nTri * 9);
      ch.col = new Float32Array(nTri * 9);
      ch.geo.setAttribute('position', new T.BufferAttribute(ch.pos, 3));
      ch.geo.setAttribute('color', new T.BufferAttribute(ch.col, 3));
      ch.geo.deleteAttribute('normal');
    }
    const pos = ch.pos;
    const col = ch.col;
    let p = 0;
    // Vértice de trabalho: posição local, altura, terra, queimado e altura base
    const vx = [0, 0, 0], vy = [0, 0, 0], vz = [0, 0, 0], vd = [0, 0, 0], vb = [0, 0, 0], vbase = [0, 0, 0];
    const emit = (size: number, variation: number) => {
      const avgH = (vy[0] + vy[1] + vy[2]) / 3;
      const slope = (Math.max(vy[0], vy[1], vy[2]) - Math.min(vy[0], vy[1], vy[2])) / size;
      const avgD = (vd[0] + vd[1] + vd[2]) / 3;
      const avgB = (vb[0] + vb[1] + vb[2]) / 3;
      shadeColor(avgH, slope, avgD, avgB, variation, (vbase[0] + vbase[1] + vbase[2]) / 3);
      if (avgD < 0.05 && avgB < 0.05) {
        const wx = x0 * CELL + (vx[0] + vx[1] + vx[2]) / 3;
        const wz = z0 * CELL + (vz[0] + vz[1] + vz[2]) / 3;
        const g = landmarkGround(wx, wz, avgH, slope);
        if (g) tmpColor.setHex(GROUND_COLORS[g]).multiplyScalar(0.9 + 0.04 * variation);
      }
      for (let m = 0; m < 3; m++) {
        pos[p] = vx[m];
        pos[p + 1] = vy[m];
        pos[p + 2] = vz[m];
        col[p] = tmpColor.r;
        col[p + 1] = tmpColor.g;
        col[p + 2] = tmpColor.b;
        p += 3;
      }
    };
    for (let j = 0; j < CS; j++) {
      for (let i = 0; i < CS; i++) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        const flip = (i + j) & 1;
        const tri = flip ? [a, c, b, b, c, d] : [a, c, d, a, d, b];
        if (!this.fine.hasCell(x0 + i, z0 + j)) {
          for (let q = 0; q < 6; q += 3) {
            for (let m = 0; m < 3; m++) {
              const v = tri[q + m];
              vx[m] = (v % W) * CELL;
              vz[m] = ((v / W) | 0) * CELL;
              vy[m] = hh[v];
              vd[m] = dd[v];
              vb[m] = bb[v];
              vbase[m] = base[v];
            }
            emit(CELL, (i * 7 + j * 13 + q) % 5);
          }
          continue;
        }
        // Célula fina: os mesmos dois triângulos da célula, subdivididos em 4×4
        const at = (arr: Float32Array, u: number, w: number) => cellInterp(u, w, flip, arr[a], arr[b], arr[c], arr[d]);
        for (let sb = 0; sb < SUB; sb++) {
          for (let sa = 0; sa < SUB; sa++) {
            // Cantos do quadradinho, na ordem a, b, c, d
            const corner = (k: number, m: number) => {
              const ka = sa + (k & 1);
              const kb = sb + (k >> 1);
              const u = ka / SUB, w = kb / SUB;
              const e = this.fine.get((x0 + i) * SUB + ka, (z0 + j) * SUB + kb);
              vx[m] = (i + u) * CELL;
              vz[m] = (j + w) * CELL;
              vy[m] = at(hh, u, w) + (e ? e[0] : 0);
              vd[m] = Math.min(1, at(dd, u, w) + (e ? e[1] : 0));
              vb[m] = Math.min(1, at(bb, u, w) + (e ? e[2] : 0));
              vbase[m] = at(base, u, w);
            };
            const order = flip ? [0, 2, 1, 1, 2, 3] : [0, 2, 3, 0, 3, 1];
            for (let q = 0; q < 6; q += 3) {
              for (let m = 0; m < 3; m++) corner(order[q + m], m);
              emit(FINE, (i * 7 + j * 13 + sa * 3 + sb * 5 + q) % 5);
            }
          }
        }
      }
    }
    ch.geo.attributes.position.needsUpdate = true;
    ch.geo.attributes.color.needsUpdate = true;
    ch.geo.computeVertexNormals();
    ch.geo.computeBoundingSphere();
  }

  /**
   * Mexe no detalhe fino ao redor de (cx, cz): `modifier` recebe cada vértice de 0,5 m até `reach`·`radius` (com a
   * distância normalizada `r`) e o desvio dele. Redesenha os chunks tocados.
   */
  public modifyFine(cx: number, cz: number, radius: number, modifier: (e: () => Float32Array, r: number) => void, reach = 1.1): void {
    perfCount('mods');
    const L = radius * reach;
    const a0 = Math.floor((cx - L) / FINE), a1 = Math.ceil((cx + L) / FINE);
    const b0 = Math.floor((cz - L) / FINE), b1 = Math.ceil((cz + L) / FINE);
    for (let b = b0; b <= b1; b++) {
      for (let a = a0; a <= a1; a++) {
        const r = Math.hypot(a * FINE - cx, b * FINE - cz) / radius;
        if (r < reach) modifier(() => this.fine.ensure(a, b), r);
      }
    }
    if (this.onCellsChanged) {
      const keys: number[] = [];
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (this.fine.get(a, b)) keys.push(EK(a, b));
      if (keys.length) this.onCellsChanged([], keys);
    }
    const c0x = Math.floor((a0 - 1) / SUB / CS), c1x = Math.floor((a1 + 1) / SUB / CS);
    const c0z = Math.floor((b0 - 1) / SUB / CS), c1z = Math.floor((b1 + 1) / SUB / CS);
    this.forChunkImages(c0x, c1x, c0z, c1z, (ch) => this.fillChunk(ch));
    this.onModified?.(cx, cz, L);
  }

  /**
   * Chama `fn` para cada chunk carregado que é uma imagem de algum chunk de [x0, x1] × [z0, z1] (índices de chunk, no
   * quadro de quem chama). Mundo em toro: os chunks guardam o índice sem embrulhar e ficam no quadro local, então uma
   * célula perto da emenda pode estar visível em duas imagens; `fn` recebe também o índice (a, b) da imagem no quadro
   * de quem chamou. Com tudo dentro de ±W/2 só a imagem 0 existe e o resultado é o de sempre.
   */
  private forChunkImages(x0: number, x1: number, z0: number, z1: number, fn: (ch: ChunkData, a: number, b: number) => void): void {
    if (this.chunks.size === 0) return;
    const wide = x1 - x0 + 1 >= CHUNKS_AROUND || z1 - z0 + 1 >= CHUNKS_AROUND;
    for (const ch of this.chunks.values()) {
      // Imagem do chunk dentro da janela de CHUNKS_AROUND chunks que começa em x0 / z0
      const a = ch.cx - CHUNKS_AROUND * Math.floor((ch.cx - x0) / CHUNKS_AROUND);
      const b = ch.cz - CHUNKS_AROUND * Math.floor((ch.cz - z0) / CHUNKS_AROUND);
      if (!wide && (a > x1 || b > z1)) continue;
      fn(ch, a, b);
    }
  }

  /**
   * Instancia um novo chunk procedural na coordenada de grade (cx, cz)
   */
  public addChunk(cx: number, cz: number): ChunkData {
    const base = new Float32Array(W * W);
    for (let j = 0; j < W; j++) this.baseRow(base, cx, cz, j);
    return this.buildChunk(cx, cz, base);
  }

  /** Altura base procedural de uma linha de vértices do chunk (a parte cara da criação). */
  private baseRow(base: Float32Array, cx: number, cz: number, j: number): void {
    const gj = cz * CS + j;
    for (let i = 0; i < W; i++) {
      // Mesma grade de vértices que o mapa de altura do oceano usa: o cache evita calcular `baseH` duas vezes
      // (e, nas bordas, uma vez por chunk vizinho). O valor é idêntico a `baseH(gi * CELL, gj * CELL)`.
      const gi = cx * CS + i;
      base[j * W + i] = this.cachedBaseH(EK(gi, gj), gi, gj);
    }
  }

  /** Cria a malha do chunk a partir das alturas base já calculadas (reaproveitando a de um chunk solto, se houver). */
  private buildChunk(cx: number, cz: number, base: Float32Array): ChunkData {
    const n = W * W;
    const t0 = performance.now();
    let ch = this.pool.pop();
    if (ch) {
      ch.cx = cx;
      ch.cz = cz;
      ch.base = base;
      ch.deep = undefined;
    } else {
      ch = {
        cx,
        cz,
        base,
        hh: new Float32Array(n),
        dd: new Float32Array(n),
        bb: new Float32Array(n),
        pos: new Float32Array(CS * CS * 18),
        col: new Float32Array(CS * CS * 18),
        geo: new T.BufferGeometry(),
        mesh: null as any
      };
      ch.geo.setAttribute('position', new T.BufferAttribute(ch.pos, 3));
      ch.geo.setAttribute('color', new T.BufferAttribute(ch.col, 3));
      ch.mesh = new T.Mesh(ch.geo, this.terrainMaterial);
    }
    ch.mesh.position.set(cx * CW, 0, cz * CW);

    this.group.add(ch.mesh);
    this.chunks.set(`${cx},${cz}`, ch);
    this.fillChunk(ch);
    perfCount('ch_add');
    this.buildCostMs = this.buildCostMs * 0.7 + (performance.now() - t0) * 0.3;
    return ch;
  }

  /** Tira o chunk da cena. A malha padrão volta ao estoque (até `CHUNK_POOL_MAX`); o resto é descartado aos poucos. */
  private releaseChunk(c: ChunkData): void {
    this.group.remove(c.mesh);
    const standard = c.pos.length === CS * CS * 18 && c.geo.attributes.position.array === c.pos;
    if (standard && this.pool.length < CHUNK_POOL_MAX) this.pool.push(c);
    else this.disposeQueue.push(c);
    perfCount('ch_del');
  }

  /** Libera a geometria da GPU de um chunk descartado por quadro (apagar vários buffers de uma vez trava no celular). */
  private drainDisposals(all = false): void {
    do {
      const c = this.disposeQueue.shift();
      if (!c) break;
      c.geo.dispose();
    } while (all);
  }

  /** Ordem de construção dos que faltam: o anel de 3x3 primeiro, depois os mais perto, com folga para os da frente. */
  public static buildOrder(needed: [number, number, number][], ccx: number, ccz: number, dirX: number, dirZ: number): [number, number, number][] {
    const score = (e: [number, number, number]) => {
      const ahead = (e[1] - ccx) * dirX + (e[2] - ccz) * dirZ;
      return (e[0] <= NEAR_RING_D2 ? 0 : 1000) + e[0] - 1.5 * ahead;
    };
    return needed.map((e) => [score(e), e] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }

  /**
   * Realiza o streaming contínuo de chunks ao redor da posição de foco (tx, tz).
   * Mantém exatamente 64 chunks ativos (64 chunks x 512 triângulos = 32.768 triângulos,
   * correspondendo exatamente à contagem da malha do oceano).
   */
  public stream(tx: number, tz: number, loadAllImmediately: boolean = false, dirX = 0, dirZ = 0): void {
    this.drainDisposals();
    const ccx = Math.floor(tx / CW);
    const ccz = Math.floor(tz / CW);
    this.focusCx = ccx;
    this.focusCz = ccz;

    // Mesmo chunk central e nada pendente: nada a recalcular
    const streamKey = `${ccx},${ccz}`;
    if (streamKey === this.lastStreamKey && this.chunks.size >= TARGET_ACTIVE_CHUNKS) return;
    if (streamKey !== this.lastStreamKey || !this.selection.length) {
      this.lastStreamKey = streamKey;
      // Avalia todos os chunks candidatos ao redor do foco e ordena por proximidade circular
      const candidates: [number, number, number][] = [];
      for (let dz = -VR; dz <= VR; dz++) {
        for (let dx = -VR; dx <= VR; dx++) {
          candidates.push([dx * dx + dz * dz, ccx + dx, ccz + dz]);
        }
      }
      candidates.sort((a, b) => a[0] - b[0]);
      // Seleciona exatamente os TARGET_ACTIVE_CHUNKS (64) mais próximos do jogador
      this.selection = candidates.slice(0, TARGET_ACTIVE_CHUNKS);
      const activeKeys = new Set(this.selection.map(([_, cx, cz]) => `${cx},${cz}`));

      // Descarrega qualquer chunk que não faça parte dos 64 ativos (a geometria só é liberada aos poucos)
      for (const [key, c] of this.chunks) {
        if (!activeKeys.has(key)) {
          this.releaseChunk(c);
          this.chunks.delete(key);
        }
      }
    }

    // Identifica chunks ativos que ainda não foram instanciados
    const needed = this.selection.filter(([_, cx, cz]) => !this.chunks.has(`${cx},${cz}`));

    // Carrega em ordem de proximidade. Imediato se solicitado; senão, em fatias dentro de um orçamento de CPU por
    // quadro (um chunk inteiro custa vários ms e, três por quadro, travava o jogo ao navegar no celular).
    if (loadAllImmediately) {
      this.job = null;
      for (const [, cx, cz] of needed) this.addChunk(cx, cz);
      return;
    }
    if (!needed.length) return;
    // No máximo UM chunk por quadro, mesmo no anel de 3x3: ao navegar, o chunk novo mais perto está a ≥ 1 chunk (32 m)
    // do navio, e três de uma vez custavam dezenas de ms num quadro só. A exceção é o chunk sob o foco (teleporte,
    // quadro muito lento), que não pode faltar: esse sai na hora, inteiro.
    const underFocus = needed.find((e) => e[0] === 0);
    if (underFocus) {
      if (this.job && this.job.cx === underFocus[1] && this.job.cz === underFocus[2]) this.job = null;
      this.addChunk(underFocus[1], underFocus[2]);
      return;
    }
    const ordered = ArchipelagoTerrainManager.buildOrder(needed, ccx, ccz, dirX, dirZ);
    // Termina primeiro o que já estava em construção (a ordem pode mudar com a direção; recomeçar jogaria o trabalho fora)
    if (this.job) {
      const cur = ordered.findIndex((e) => e[1] === this.job!.cx && e[2] === this.job!.cz);
      if (cur > 0) ordered.unshift(ordered.splice(cur, 1)[0]);
    }
    const [, cx, cz] = ordered[0];
    let job = this.job;
    if (!job || job.cx !== cx || job.cz !== cz) {
      job = this.job = { cx, cz, base: new Float32Array(W * W), row: 0 };
    }
    const deadline = performance.now() + this.streamBudgetMs;
    while (job.row < W) {
      this.baseRow(job.base, cx, cz, job.row++);
      if (performance.now() >= deadline) break;
    }
    if (job.row < W) return; // continua no próximo quadro
    // Alturas prontas: montar a malha só se couber no orçamento que sobrou (senão fica para o próximo quadro)
    if (this.streamBudgetMs > 0 && !job.waited && performance.now() + this.buildCostMs > deadline) {
      job.waited = true;
      return;
    }
    this.job = null;
    this.buildChunk(cx, cz, job.base);
  }

  /**
   * Modifica vértices em uma área circular e atualiza chunks correspondentes
   */
  public modifyArea(cx: number, cz: number, radius: number, modifier: (i: number, j: number, normalizedDist: number) => void): void {
    perfCount('mods');
    const effRadius = Math.max(radius, 0.45);
    const L = Math.max(radius * 1.5, CELL * 1.0);
    const i0 = Math.floor((cx - L) / CELL);
    const i1 = Math.ceil((cx + L) / CELL);
    const j0 = Math.floor((cz - L) / CELL);
    const j1 = Math.ceil((cz + L) / CELL);

    let affected = false;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const r = Math.hypot(i * CELL - cx, j * CELL - cz) / effRadius;
        if (r < 1.1) {
          modifier(i, j, r);
          affected = true;
        }
      }
    }

    // Se nenhum vértice caiu dentro do raio milimétrico, aplica no vértice mais próximo
    if (!affected) {
      const nearI = Math.round(cx / CELL);
      const nearJ = Math.round(cz / CELL);
      const dist = Math.hypot(nearI * CELL - cx, nearJ * CELL - cz);
      const r = dist / (effRadius * 1.6);
      if (r < 1.0) {
        modifier(nearI, nearJ, Math.min(0.85, r));
      }
    }

    if (this.onCellsChanged) {
      const keys: number[] = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.edits.has(EK(i, j))) keys.push(EK(i, j));
      if (keys.length) this.onCellsChanged(keys, []);
    }

    // Atualiza apenas os chunks impactados pela modificação
    const minChunkX = Math.floor((i0 - 1) / CS);
    const maxChunkX = Math.floor(i1 / CS);
    const minChunkZ = Math.floor((j0 - 1) / CS);
    const maxChunkZ = Math.floor(j1 / CS);

    this.forChunkImages(minChunkX, maxChunkX, minChunkZ, maxChunkZ, (ch, a, b) => {
      // Células tocadas: vértices i0..i1 afetam as células i0-1..i1 (no quadro de (a, b), a imagem do chunk que cobre a área)
      this.fillChunk(ch, { i0: i0 - 1 - a * CS, i1: i1 - a * CS, j0: j0 - 1 - b * CS, j1: j1 - b * CS });
    });

    this.onModified?.(cx, cz, effRadius);
  }

  private setVertexHeight(e: Float32Array, i: number, j: number, targetH: number): void {
    const b = baseH(i * CELL, j * CELL);
    e[0] = clamp(targetH, MIN_HEIGHT, MAX_HEIGHT) - b;
  }

  /**
   * Escava ou Aterra terreno com interpolação suave (raio padrão 50cm)
   */
  public carve(cx: number, cz: number, radius: number = this.shovelRadius, depth: number = 2.0, paintDirt: boolean = true): void {
    this.modifyArea(cx, cz, radius, (i, j, r) => {
      if (r >= 1) return;
      const f = Math.pow(1 - r * r, 2);
      const e = this.getEdit(i, j, true)!;
      const b = baseH(i * CELL, j * CELL);
      this.setVertexHeight(e, i, j, b + e[0] - depth * f);
      if (paintDirt) {
        e[1] = Math.min(1, e[1] + f * 1.5);
      }
    });
  }

  /**
   * Gera explosão com cratera central de 1.5m, borda elevada, partículas e onda de choque
   */
  public boom(x: number, y: number, z: number, radius: number = this.bombRadius): void {
    // Cratera em detalhe fino: fundo em bacia, borda elevada, terra queimada e exposta
    this.modifyFine(x, z, radius, (edit, r) => {
      let dh = r < 1 ? -2.6 * Math.pow(1 - r * r, 2) : 0;
      dh += 0.55 * Math.exp(-Math.pow((r - 1.08) * 6, 2));
      if (Math.abs(dh) < 0.01 && r > 1.15) return;
      const e = edit();
      e[0] = Math.max(-SHOVEL.MAX_DIG - 1, e[0] + dh);
      e[2] = Math.min(1, e[2] + Math.max(0, 1.15 - r));
      e[1] = Math.min(1, e[1] + Math.max(0, 1.3 - r));
    }, 1.35);

    this.effects.explosion(x, y, z, radius, baseH(x, z));
  }

  /** Pedra, terra ou lava no ponto (x, z), pela regra de `soilKind` (a mesma das cores do relevo). */
  public soilAt(x: number, z: number): Soil {
    return this.groundInfoAt(x, z).soil;
  }

  /** Chão no ponto (x, z) para escolher o som dos passos: altura, tipo de solo, material da ilha e terra exposta. */
  public groundInfoAt(x: number, z: number): { h: number; soil: Soil; ground: number; dirt: number } {
    // A inclinação da rocha é a do relevo grosso (as paredes de um buraco não viram pedra)
    const h = this.coarseHeight(x, z);
    const hs = [this.coarseHeight(x - 1, z), this.coarseHeight(x + 1, z), this.coarseHeight(x, z - 1), this.coarseHeight(x, z + 1)];
    const slope = (Math.max(...hs) - Math.min(...hs)) / CELL;
    const e = this.edits.get(EK(Math.round(x / CELL), Math.round(z / CELL)));
    const f = this.fine.get(Math.round(x / FINE), Math.round(z / FINE));
    const dirt = Math.max(e ? e[1] : 0, f ? f[1] : 0);
    const ground = landmarkGround(x, z, h, slope);
    return { h: this.getHeight(x, z), soil: soilKind(h, slope, baseH(x, z), dirt, ground), ground, dirt };
  }

  /**
   * Um golpe de pá (ou de picareta, `rock`) em (x, z): `dig` tira uma bacia de terra, `fill` põe. Respeita os limites
   * do buraco e do monte em relação ao chão original. Devolve quanto (0..1 de uma pá cheia) de terra mexeu.
   */
  public shovelAt(
    x: number, y: number, z: number, mode: 'dig' | 'fill',
    depth: number = SHOVEL.DEPTH, radius: number = SHOVEL.RADIUS, rock = false
  ): number {
    const sign = mode === 'dig' ? -1 : 1;
    let moved = 0;
    let weight = 0;
    this.modifyFine(x, z, radius, (edit, r) => {
      if (r >= 1) return;
      // Cavar abre uma bacia redonda; aterrar faz um monte de topo achatado (não um pico)
      const f = mode === 'dig' ? 1 - r * r : 1 - r * r * r;
      const e = edit();
      const cur = e[0];
      const h = shovelHeight(cur, 0, sign, f, depth);
      moved += Math.abs(h - cur);
      weight += depth * f;
      e[0] = h;
      // Cavar expõe terra; aterrar cobre com terra solta também
      e[1] = Math.min(1, e[1] + f * (mode === 'dig' ? 0.8 : 0.5));
    });
    if (moved < 1e-3) return 0;
    this.onFx?.(rock ? 'pick' : mode, x, y, z);
    if (rock) {
      this.effects.emitChips(x, y, z, 7, 3.6, 0.13);
      Audio.play('dig');
    } else {
      this.effects.emitDirt(x, y, z, mode === 'dig' ? 6 : 3, mode === 'dig' ? 3.2 : 1.6, baseH(x, z), 0.16);
      Audio.play(mode);
    }
    return Math.min(1, moved / Math.max(weight, 1e-3));
  }

  /** Explosão da bomba: cratera com borda, terra queimada, partículas e onda de choque. */
  public explodeAt(x: number, y: number, z: number, radius: number = BOMB.RADIUS): void {
    this.boom(x, y, z, radius);
    Audio.play('boom');
    this.onFx?.('boom', x, y, z);
  }

  /** Estouro sem cratera (sobre ou junto de uma construção). */
  public blastOnly(x: number, y: number, z: number, radius: number = BOMB.RADIUS): void {
    this.effects.explosion(x, y, z, radius, baseH(x, z));
    Audio.play('boom');
    this.onFx?.('blast', x, y, z);
  }

  /** Bomba que caiu em água funda: só o estouro, sem cratera no leito. */
  public splashBoom(x: number, z: number): void {
    this.effects.waterBlast(x, z);
    Audio.play('boom');
    this.onFx?.('splash', x, 0, z);
  }

  /**
   * Efeito da ferramenta de outro jogador: só partículas, onda de choque e som (o relevo chega à parte, em células).
   * `audible` diz se está perto o bastante para ouvir.
   */
  public remoteFx(k: FxKind, x: number, y: number, z: number, audible: boolean): void {
    if (k === 'boom' || k === 'blast') this.effects.explosion(x, y, z, BOMB.RADIUS, baseH(x, z));
    else if (k === 'splash') this.effects.waterBlast(x, z);
    else if (k === 'pick') this.effects.emitChips(x, y, z, 7, 3.6, 0.13);
    else this.effects.emitDirt(x, y, z, k === 'dig' ? 6 : 3, k === 'dig' ? 3.2 : 1.6, baseH(x, z), 0.16);
    if (audible) Audio.play(k === 'pick' ? 'dig' : k === 'blast' || k === 'splash' ? 'boom' : k);
  }

  /** Células de terreno vindas da sala (valores absolutos): grava e redesenha o que tocam, sem avisar `onCellsChanged`. */
  public applyCells(coarse: readonly TerrainCell[], fine: readonly TerrainCell[]): void {
    // Chave canônica (módulo N): uma chave de fora do quadro vira a do quadro
    for (const [key, d, dirt, burn] of coarse) {
      const [i, j] = keyIndex(key);
      this.edits.set(EK(i, j), Float32Array.of(d, dirt, burn));
    }
    for (const [key, d, dirt, burn] of fine) {
      const [a, b] = keyIndex(key);
      this.fine.ensure(a, b).set([d, dirt, burn]);
    }
    this.refreshCells(coarse.map((c) => c[0]), fine.map((c) => c[0]));
  }

  /** Troca todas as alterações do terreno pelo mundo da sala (ao entrar): o que só existia aqui some. */
  public replaceWorld(world: WorldData): void {
    const oldCoarse = [...this.edits.keys()];
    const oldFine = this.fine.export().map((c) => c[0]);
    this.edits.clear();
    this.fine.clear();
    this.applyCells(world.edits, world.fine);
    this.refreshCells(oldCoarse, oldFine);
  }

  /** Redesenha os chunks que contêm as células dadas e avisa o mapa de alturas. */
  private refreshCells(coarse: readonly number[], fine: readonly number[]): void {
    // Chunks tocados pelo índice canônico (módulo CHUNKS_AROUND): vale para toda imagem carregada
    const touched = new Set<string>();
    const mark = (i: number, j: number, x: number, z: number, r: number) => {
      // Um vértice entra nas células dos dois lados dele
      for (const ci of [Math.floor((i - 1) / CS), Math.floor(i / CS)]) {
        for (const cj of [Math.floor((j - 1) / CS), Math.floor(j / CS)]) {
          touched.add(`${wrapCell(ci, CHUNKS_AROUND)},${wrapCell(cj, CHUNKS_AROUND)}`);
        }
      }
      // O mapa de alturas segue o foco sem embrulhar: avisa na imagem mais perto dele
      this.onModified?.(nearestImage(x, this.focusCx * CW), nearestImage(z, this.focusCz * CW), r);
    };
    for (const key of coarse) {
      const [i, j] = keyIndex(key);
      mark(i, j, i * CELL, j * CELL, CELL);
    }
    for (const key of fine) {
      const [a, b] = keyIndex(key);
      // Como índice de vértice grosso, cobre a célula dele e a anterior (a do lado, quando o fino cai na aresta)
      mark(Math.floor(a / SUB), Math.floor(b / SUB), a * FINE, b * FINE, FINE);
    }
    if (touched.size === 0) return;
    for (const ch of this.chunks.values()) {
      if (touched.has(`${wrapCell(ch.cx, CHUNKS_AROUND)},${wrapCell(ch.cz, CHUNKS_AROUND)}`)) this.fillChunk(ch);
    }
  }

  public emitDirt(x: number, y: number, z: number, count: number, speed: number): void {
    this.effects.emitDirt(x, y, z, count, speed, baseH(x, z));
  }

  /** Mostra ou esconde as partículas de terra, lascas e a onda de choque (chave "Partículas da areia" do painel de FPS). */
  public setEffectsVisible(v: boolean): void {
    this.effects.group.visible = v;
  }

  public getParticleCount(): number {
    return this.effects.particleCount;
  }

  /** Atualiza física das partículas de deformação e efeito de onda de choque. */
  public updateEffects(dt: number): void {
    this.effects.update(dt, (x, z) => this.getHeight(x, z));
  }

  /**
   * Encontra terra firme em espiral ao redor de uma coordenada inicial, evitando uma zona (avoidX, avoidZ)
   */
  public findLand(startX: number = 0, startZ: number = 0, avoidX: number = -1e6, avoidZ: number = -1e6): { x: number; z: number } {
    for (let r = 0; r < 2400; r += 30) {
      for (let a = 0; a < 12; a++) {
        const x = startX + Math.cos(a * 0.5236) * r;
        const z = startZ + Math.sin(a * 0.5236) * r;
        if (baseH(x, z) > 3.5) {
          if (Math.hypot(x - avoidX, z - avoidZ) > 40) {
            return { x, z };
          }
        }
      }
    }
    return { x: startX, z: startZ };
  }

  /**
   * Limpa todo o relevo e reinicia mundo com novas seeds
   */
  public resetWorld(
    seedX?: number,
    seedZ?: number,
    avoidX?: number,
    avoidZ?: number,
    rng: () => number = Math.random
  ): { x: number; z: number; seedX: number; seedZ: number } {
    this.clearAll();
    this.edits.clear();
    this.fine.clear();
    const sx = seedX !== undefined ? seedX : rng() * 1e4;
    const sz = seedZ !== undefined ? seedZ : rng() * 1e4;
    setTerrainSeedOffset(sx, sz);
    // a partida é o píer pirata (a origem do mundo é a Ilha do Kraken)
    return { ...this.findLand(SPAWN.x, SPAWN.z, avoidX, avoidZ), seedX: sx, seedZ: sz };
  }

  /** Estado serializável do mundo: seed e edições do jogador (JSON-safe). */
  public exportState(): TerrainWorldState {
    const seed = getTerrainSeedOffset();
    const edits: number[][] = [];
    for (const [key, e] of this.edits) edits.push([key, e[0], e[1], e[2]]);
    return { seedX: seed.x, seedZ: seed.z, worldSize: WORLD_SIZE, layout: LAYOUT_VERSION, edits, fine: this.fine.export() };
  }

  public importState(state: TerrainWorldState): void {
    this.clearAll();
    this.edits.clear();
    setTerrainSeedOffset(state.seedX, state.seedZ);
    if (state.worldSize !== undefined && state.worldSize !== WORLD_SIZE) {
      // Mundo salvo com outro tamanho: os índices das células não batem com este mundo, então as edições são descartadas
      console.info(`[terreno] mundo salvo com W=${state.worldSize} m, este tem W=${WORLD_SIZE} m: edições descartadas (seed mantida)`);
      this.fine.clear();
      return;
    }
    if ((state.layout ?? 1) !== LAYOUT_VERSION) {
      // As ilhas mudaram de lugar: edições gravadas perto das posições antigas cairiam em mar aberto
      console.info(`[terreno] mundo salvo com layout ${state.layout ?? 1}, este tem layout ${LAYOUT_VERSION}: edições descartadas (seed mantida)`);
      this.fine.clear();
      return;
    }
    // Sem `worldSize` é um mundo salvo antes do toro (chaves em coordenadas infinitas). As edições só existem perto das
    // ilhas (|coord| << W/2), onde o módulo não muda o índice: re-chavear pelo EK canônico é sem perdas.
    for (const [key, d, dirt, burn] of state.edits) {
      const [i, j] = keyIndex(key);
      this.edits.set(EK(i, j), Float32Array.of(d, dirt, burn));
    }
    this.fine.import(state.fine ?? []);
  }

  public clearAll(): void {
    this.lastStreamKey = '';
    this.job = null; // as alturas em cálculo dependem da seed do mundo, que pode ter mudado
    for (const c of this.chunks.values()) {
      this.group.remove(c.mesh);
      c.geo.dispose();
    }
    this.chunks.clear();
    this.selection = [];
    for (const c of this.pool) c.geo.dispose();
    this.pool = [];
    this.drainDisposals(true);

    this.effects.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.group.removeFromParent();
    this.edits.clear();
    this.fine.clear();
    this.terrainMaterial.dispose();
    this.effects.dispose();
  }
}

/** Instância atual do terreno (ligação viva do ES; troca depois de `recreateArchipelagoTerrain()`). */
export let archipelagoTerrain = new ArchipelagoTerrainManager();

onRebase((dx, dz) => archipelagoTerrain.rebase(dx, dz));

/** Descarta a instância atual (chunks, materiais e edições) e cria um terreno novo e vazio. */
export function recreateArchipelagoTerrain(): ArchipelagoTerrainManager {
  archipelagoTerrain.dispose();
  archipelagoTerrain = new ArchipelagoTerrainManager();
  return archipelagoTerrain;
}

/**
 * Interface de consulta física e colisão do arquipélago
 */
export const ILHAS = {
  SEA: 0,

  /**
   * Retorna a altura do terreno na coordenada do mundo (x, z).
   */
  tH(x: number, z: number): number {
    return archipelagoTerrain.getHeight(x, z);
  },

  /**
   * Verifica colisão física entre o casco do navio e o relevo das ilhas.
   * Amostra a quilha (profundidade de calado ~ -0.85m), proa e popa.
   */
  hit(x: number, z: number, hd: number = 0): boolean {
    // Casco e quilha raspam se o relevo estiver acima de -0.85m
    const keelDepth = -0.85;

    // Ponto central
    if (archipelagoTerrain.getHeight(x, z) >= keelDepth) return true;

    // Proa (frente +Z com rotação hd)
    const sinH = Math.sin(hd);
    const cosH = Math.cos(hd);
    const bowX = x + sinH * 4.5;
    const bowZ = z + cosH * 4.5;
    if (archipelagoTerrain.getHeight(bowX, bowZ) >= keelDepth) return true;

    // Popa (trás -Z com rotação hd)
    const sternX = x - sinH * 4.0;
    const sternZ = z - cosH * 4.0;
    if (archipelagoTerrain.getHeight(sternX, sternZ) >= keelDepth) return true;

    // Boreste e Bombordo (+X / -X laterais)
    const starboardX = x + cosH * 1.7;
    const starboardZ = z - sinH * 1.7;
    if (archipelagoTerrain.getHeight(starboardX, starboardZ) >= keelDepth) return true;

    const portX = x - cosH * 1.7;
    const portZ = z + sinH * 1.7;
    if (archipelagoTerrain.getHeight(portX, portZ) >= keelDepth) return true;

    return false;
  }
};

/**
 * Retorna o grupo Three.js do arquipélago para conexão direta com a cena.
 */
export function createArchipelagoMesh(): THREE.Group {
  return archipelagoTerrain.group;
}


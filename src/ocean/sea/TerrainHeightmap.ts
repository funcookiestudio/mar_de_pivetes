import * as THREE from 'three';
import { archipelagoTerrain, getTerrainSeedOffset, MIN_HEIGHT, MAX_HEIGHT, CELL } from '../../world/archipelago';
import { perfCount } from '../../debug/perfMetrics';

export interface TerrainHeightmapOptions {
  resolution?: number;              // Resolução da textura (ex: 256x256)
  updateDistanceThreshold?: number; // Distância mínima para iniciar nova reconstrução (ex: 6m)
}

/**
 * Gerenciador da textura dinâmica HalfFloat de altura do terreno para os shaders do oceano.
 * Grava a altura real em metros com THREE.DataUtils.toHalfFloat(h) perfeitamente alinhada à grade.
 * Realiza reconstrução incremental em buffer secundário (máx 24 linhas por frame).
 */
export class TerrainHeightmap {
  public resolution: number;
  public worldExtent: number;
  public updateThreshold: number;

  public center = new THREE.Vector2(0, 0);
  private activeCenter = new THREE.Vector2(-99999, -99999);
  private activeOriginX = 0;
  private activeOriginZ = 0;

  private activeData: Uint16Array;
  private stagingData: Uint16Array;
  private activeTexture: THREE.DataTexture;
  private stagingTexture: THREE.DataTexture;

  public get texture(): THREE.DataTexture {
    return this.activeTexture;
  }

  // Estado da reconstrução incremental
  private rebuildInProgress = false;
  private rebuildRow = 0;
  private rebuildGridCenterX = 0;
  private rebuildGridCenterZ = 0;
  private rebuildOriginX = 0;
  private rebuildOriginZ = 0;
  private rebuildBoundCenterX = 0;
  private rebuildBoundCenterZ = 0;
  // Reaproveita texels do buffer ativo na sobreposição entre grades alinhadas (mesma seed)
  private rebuildReuse = false;
  private rebuildShiftI = 0;
  private rebuildShiftJ = 0;
  private activeSeedX = NaN;
  private activeSeedZ = NaN;

  // Região suja agrupada por frame para notifyTerrainModified
  private hasDirtyRegion = false;
  private dirtyMinX = Infinity;
  private dirtyMaxX = -Infinity;
  private dirtyMinZ = Infinity;
  private dirtyMaxZ = -Infinity;

  private isReady = false;
  /** A reconstrução em curso é a primeira ou foi forçada: roda sem orçamento de CPU. */
  private rebuildForced = false;
  /** Orçamento (ms) de CPU por quadro para recalcular o mapa de alturas ao andar. */
  public rebuildBudgetMs = 0.8;

  public uniforms: {
    uTerrainHeightmap: { value: THREE.DataTexture };
    uTerrainBounds: { value: THREE.Vector4 };
    uTerrainHeightRange: { value: THREE.Vector2 };
    uTerrainHeightmapReady: { value: number };
  };

  constructor(options: TerrainHeightmapOptions = {}) {
    this.resolution = options.resolution ?? 256;
    this.worldExtent = this.resolution * CELL;
    this.updateThreshold = options.updateDistanceThreshold ?? 6.0;

    const totalTexels = this.resolution * this.resolution;
    this.activeData = new Uint16Array(totalTexels);
    this.stagingData = new Uint16Array(totalTexels);

    const defaultDeepHalf = THREE.DataUtils.toHalfFloat(-24.0);
    this.activeData.fill(defaultDeepHalf);
    this.stagingData.fill(defaultDeepHalf);

    this.activeTexture = new THREE.DataTexture(
      this.activeData,
      this.resolution,
      this.resolution,
      THREE.RedFormat,
      THREE.HalfFloatType
    );
    this.activeTexture.minFilter = THREE.LinearFilter;
    this.activeTexture.magFilter = THREE.LinearFilter;
    this.activeTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.activeTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.activeTexture.generateMipmaps = false;
    this.activeTexture.needsUpdate = true;

    this.stagingTexture = new THREE.DataTexture(
      this.stagingData,
      this.resolution,
      this.resolution,
      THREE.RedFormat,
      THREE.HalfFloatType
    );
    this.stagingTexture.minFilter = THREE.LinearFilter;
    this.stagingTexture.magFilter = THREE.LinearFilter;
    this.stagingTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.stagingTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.stagingTexture.generateMipmaps = false;

    this.uniforms = {
      uTerrainHeightmap: { value: this.activeTexture },
      uTerrainBounds: {
        value: new THREE.Vector4(0, 0, this.worldExtent, 1.0 / this.worldExtent)
      },
      uTerrainHeightRange: {
        value: new THREE.Vector2(MIN_HEIGHT, MAX_HEIGHT)
      },
      uTerrainHeightmapReady: { value: 0 }
    };
  }

  /**
   * Atualização chamada a cada frame no loop de renderização.
   * Processa modificações locais agrupadas e avança a reconstrução incremental em até 24 linhas.
   */
  public update(centerX: number, centerZ: number, force: boolean = false): boolean {
    // 1. Processa modificações locais agrupadas do frame anterior
    if (this.hasDirtyRegion && this.isReady) {
      const minI = Math.max(0, Math.floor((this.dirtyMinX - this.activeOriginX) / CELL));
      const maxI = Math.min(this.resolution - 1, Math.ceil((this.dirtyMaxX - this.activeOriginX) / CELL));
      const minJ = Math.max(0, Math.floor((this.dirtyMinZ - this.activeOriginZ) / CELL));
      const maxJ = Math.min(this.resolution - 1, Math.ceil((this.dirtyMaxZ - this.activeOriginZ) / CELL));

      if (minI <= maxI && minJ <= maxJ) {
        for (let j = minJ; j <= maxJ; j++) {
          const wz = this.activeOriginZ + j * CELL;
          const rowOffset = j * this.resolution;
          for (let i = minI; i <= maxI; i++) {
            const wx = this.activeOriginX + i * CELL;
            const h = archipelagoTerrain.getHeight(wx, wz);
            const halfH = THREE.DataUtils.toHalfFloat(h);
            this.activeData[rowOffset + i] = halfH;
            if (this.rebuildInProgress && j < this.rebuildRow) {
              this.stagingData[rowOffset + i] = halfH;
            }
          }
        }
        this.activeTexture.needsUpdate = true;
      }

      this.hasDirtyRegion = false;
      this.dirtyMinX = Infinity;
      this.dirtyMaxX = -Infinity;
      this.dirtyMinZ = Infinity;
      this.dirtyMaxZ = -Infinity;
    }

    // 2. Alinha o centro do mapa à grade de vértices (múltiplo de CELL)
    const gridCenterX = Math.round(centerX / CELL) * CELL;
    const gridCenterZ = Math.round(centerZ / CELL) * CELL;
    this.center.set(gridCenterX, gridCenterZ);

    const distSq = (gridCenterX - this.activeCenter.x) ** 2 + (gridCenterZ - this.activeCenter.y) ** 2;
    const thresholdSq = this.updateThreshold * this.updateThreshold;

    // Dispara nova reconstrução em buffer secundário se o alvo mudou significativamente ou force
    if (force || !this.isReady || (!this.rebuildInProgress && distSq >= thresholdSq)) {
      if (
        force ||
        !this.rebuildInProgress ||
        this.rebuildGridCenterX !== gridCenterX ||
        this.rebuildGridCenterZ !== gridCenterZ
      ) {
        this.rebuildGridCenterX = gridCenterX;
        this.rebuildGridCenterZ = gridCenterZ;
        const halfCount = Math.floor(this.resolution / 2);
        this.rebuildOriginX = gridCenterX - halfCount * CELL;
        this.rebuildOriginZ = gridCenterZ - halfCount * CELL;
        this.rebuildBoundCenterX = this.rebuildOriginX + 0.5 * (this.resolution - 1) * CELL;
        this.rebuildBoundCenterZ = this.rebuildOriginZ + 0.5 * (this.resolution - 1) * CELL;
        this.rebuildRow = 0;
        this.rebuildInProgress = true;
        this.rebuildForced = force || !this.isReady;
        const seed = getTerrainSeedOffset();
        this.rebuildReuse = !force && this.isReady && seed.x === this.activeSeedX && seed.z === this.activeSeedZ;
        this.rebuildShiftI = Math.round((this.rebuildOriginX - this.activeOriginX) / CELL);
        this.rebuildShiftJ = Math.round((this.rebuildOriginZ - this.activeOriginZ) / CELL);
      }
    }

    // 3. Executa a reconstrução incremental, por orçamento de CPU (4 a 24 linhas por quadro)
    if (this.rebuildInProgress) {
      // Orçamento de CPU por quadro em vez de um número fixo de linhas: cada linha custa 256 alturas, e as de uma
      // faixa nova (não reaproveitada) custam muito mais que as copiadas. No mínimo 4 e no máximo 24 por quadro; com
      // `rebuildBudgetMs` = Infinity volta a ser sempre o máximo.
      // A primeira construção e as forçadas (teleporte, seed nova) não têm orçamento: o mar sem relevo atrás da tela de
      // carregamento ou logo depois de saltar apareceria escuro (sem os baixios) por vários quadros.
      const MIN_ROWS = 4, MAX_ROWS = 24;
      const deadline = this.rebuildForced ? Infinity : performance.now() + this.rebuildBudgetMs;
      const endRow = Math.min(this.resolution, this.rebuildRow + MAX_ROWS);

      let j = this.rebuildRow;
      for (; j < endRow; j++) {
        if (j - this.rebuildRow >= MIN_ROWS && performance.now() >= deadline) break;
        const wz = this.rebuildOriginZ + j * CELL;
        const rowOffset = j * this.resolution;
        const sj = j + this.rebuildShiftJ;
        const rowReusable = this.rebuildReuse && sj >= 0 && sj < this.resolution;
        for (let i = 0; i < this.resolution; i++) {
          const si = i + this.rebuildShiftI;
          if (rowReusable && si >= 0 && si < this.resolution) {
            this.stagingData[rowOffset + i] = this.activeData[sj * this.resolution + si];
            continue;
          }
          const wx = this.rebuildOriginX + i * CELL;
          const h = archipelagoTerrain.getHeight(wx, wz);
          this.stagingData[rowOffset + i] = THREE.DataUtils.toHalfFloat(h);
        }
      }

      this.rebuildRow = j;

      // Se todas as 256 linhas foram computadas no buffer secundário, troca textura e uniforms
      if (this.rebuildRow >= this.resolution) {
        this.stagingTexture.needsUpdate = true;

        // Inverte texturas e buffers
        const tmpTex = this.activeTexture;
        this.activeTexture = this.stagingTexture;
        this.stagingTexture = tmpTex;

        const tmpData = this.activeData;
        this.activeData = this.stagingData;
        this.stagingData = tmpData;

        this.activeOriginX = this.rebuildOriginX;
        this.activeOriginZ = this.rebuildOriginZ;
        this.activeCenter.set(this.rebuildGridCenterX, this.rebuildGridCenterZ);
        const seedNow = getTerrainSeedOffset();
        this.activeSeedX = seedNow.x;
        this.activeSeedZ = seedNow.z;

        // Atualiza uniforms: amostrar (origemX + i*CELL, origemZ + j*CELL) devolve exatamente texel (i, j)
        this.uniforms.uTerrainHeightmap.value = this.activeTexture;
        this.uniforms.uTerrainBounds.value.set(
          this.rebuildBoundCenterX,
          this.rebuildBoundCenterZ,
          this.worldExtent,
          1.0 / this.worldExtent
        );
        this.uniforms.uTerrainHeightRange.value.set(MIN_HEIGHT, MAX_HEIGHT);
        this.uniforms.uTerrainHeightmapReady.value = 1;

        this.isReady = true;
        this.rebuildInProgress = false;
        perfCount('hm');
        return true;
      }
    }

    return false;
  }

  /** Rebase do quadro local: os texels (alturas periódicas) valem; só as origens andam. */
  public rebase(dx: number, dz: number): void {
    this.activeOriginX -= dx;
    this.activeOriginZ -= dz;
    this.activeCenter.x -= dx;
    this.activeCenter.y -= dz;
    this.rebuildGridCenterX -= dx;
    this.rebuildGridCenterZ -= dz;
    this.rebuildOriginX -= dx;
    this.rebuildOriginZ -= dz;
    this.rebuildBoundCenterX -= dx;
    this.rebuildBoundCenterZ -= dz;
    this.center.x -= dx;
    this.center.y -= dz;
    if (this.hasDirtyRegion) {
      this.dirtyMinX -= dx;
      this.dirtyMaxX -= dx;
      this.dirtyMinZ -= dz;
      this.dirtyMaxZ -= dz;
    }
    const b = this.uniforms.uTerrainBounds.value;
    b.x -= dx;
    b.y -= dz;
  }

  /**
   * Notifica que uma área foi modificada.
   * Marca apenas o retângulo afetado como sujo, agrupando chamadas do mesmo frame.
   */
  public notifyTerrainModified(x: number, z: number, radius: number = 2.0): void {
    const r = Math.max(radius, CELL);
    this.dirtyMinX = Math.min(this.dirtyMinX, x - r);
    this.dirtyMaxX = Math.max(this.dirtyMaxX, x + r);
    this.dirtyMinZ = Math.min(this.dirtyMinZ, z - r);
    this.dirtyMaxZ = Math.max(this.dirtyMaxZ, z + r);
    this.hasDirtyRegion = true;
  }

  /**
   * Amostra a altura real em metros armazenada na textura para consultas na CPU.
   */
  public sampleAtWorldPos(wx: number, wz: number): number {
    if (!this.isReady) {
      return archipelagoTerrain.getHeight(wx, wz);
    }

    const fi = (wx - this.activeOriginX) / CELL;
    const fj = (wz - this.activeOriginZ) / CELL;

    if (fi < 0 || fi > this.resolution - 1 || fj < 0 || fj > this.resolution - 1) {
      return MIN_HEIGHT;
    }

    const i0 = Math.floor(fi);
    const j0 = Math.floor(fj);
    const i1 = Math.min(this.resolution - 1, i0 + 1);
    const j1 = Math.min(this.resolution - 1, j0 + 1);
    const fx = fi - i0;
    const fy = fj - j0;

    const h00 = THREE.DataUtils.fromHalfFloat(this.activeData[j0 * this.resolution + i0]);
    const h10 = THREE.DataUtils.fromHalfFloat(this.activeData[j0 * this.resolution + i1]);
    const h01 = THREE.DataUtils.fromHalfFloat(this.activeData[j1 * this.resolution + i0]);
    const h11 = THREE.DataUtils.fromHalfFloat(this.activeData[j1 * this.resolution + i1]);

    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return h0 + (h1 - h0) * fy;
  }

  public dispose(): void {
    this.activeTexture.dispose();
    this.stagingTexture.dispose();
  }
}

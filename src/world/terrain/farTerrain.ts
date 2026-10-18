import * as THREE from 'three';
import { archipelagoTerrain, CELL, getTerrainSeedOffset } from '../archipelago';
import { createFarTerrainMaterial, FarTerrainUniforms } from './farTerrainMaterial';
import { landmarkGround } from '../islands/landmarks';

/** Floats por vértice em `aFar`: altura, inclinação e material do chão. */
export const FAR_STRIDE = 3;
import { OCEAN_COVER_RADIUS, UNDERWATER_HIDE_Y } from './terrainBounds';

/** Maior passo da malha (em células) que ainda é calculado em fatias; acima disso, é calculado na hora. */
const MAX_SLICED_STEP = 8;

/**
 * Um nível do terreno distante: malha de `n` x `n` células de `cell` metros, presa a uma grade fixa do mundo.
 *
 * A altura de cada vértice (e dos 4 vizinhos, para a inclinação) vem da CPU, pelo mesmo cache de `baseH` que os chunks
 * e o mapa de altura usam, em vez de ser recalculada no shader de vértices a cada quadro (eram 6 chamadas de
 * `terrainBaseH` por vértice, cada uma com vários FBM, e perto de ilhas ainda mais cara).
 * Só as fileiras novas são calculadas quando a malha anda uma célula, e em fatias de CPU por quadro: enquanto o valor
 * exato não chega, a célula nova (sempre na borda distante da malha) usa o do vizinho mais próximo.
 */
class FarLevel {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial;
  readonly uniforms: FarTerrainUniforms;
  readonly aFar: THREE.BufferAttribute;
  private readonly geo: THREE.PlaneGeometry;
  private readonly n: number;
  private readonly side: number; // lado da janela de alturas: n + 3 (1 de margem de cada lado, +1 vértice)
  private readonly gridStep: number; // células da grade de 2 m por célula deste nível
  private win: Float32Array;
  private spare: Float32Array;
  /**
   * Inclinação e material do chão de cada célula da janela, guardados junto da altura: só as células novas (e as da
   * borda velha, que não tinham vizinhos) são recalculadas ao andar. Antes, cada passo reescrevia os ~16 mil vértices,
   * com `landmarkGround` em cada um (até 15 ms por quadro).
   */
  private slopeWin: Float32Array;
  private slopeSpare: Float32Array;
  private groundWin: Float32Array;
  private groundSpare: Float32Array;
  /** 1 = a altura da célula é a exata; 0 = provisória (cópia do vizinho), a calcular em `refine`. */
  private exact: Uint8Array;
  private spareExact: Uint8Array;
  private cursor = 0;
  private pending = 0;
  private dirty = false;
  private touched = false;
  private indexStale = false;
  /** Triângulos desenhados no momento (os demais estão submersos e escondidos). */
  drawnTriangles = 0;
  private readonly vi: Int16Array; // posição (i, j) de cada vértice na malha
  private readonly vj: Int16Array;
  private readonly covered: Uint8Array; // 1 = vértice dentro do raio em que o oceano cobre a vista
  private readonly baseIndex: Uint16Array; // índice original da malha (todos os triângulos)
  private readonly drawIndex: THREE.BufferAttribute; // só os triângulos que podem aparecer
  private readonly vAt: Int32Array; // vértice na posição (i, j) da malha: j * (n + 1) + i
  private ox = NaN; // índice de rede (mundo / cell) do vértice (0, 0)
  private oz = NaN;
  private seedX = NaN;
  private seedZ = NaN;

  constructor(readonly cell: number, extent: number, readonly inner: number) {
    this.n = Math.round(extent / cell);
    this.side = this.n + 3;
    this.gridStep = cell / CELL;
    this.geo = new THREE.PlaneGeometry(extent, extent, this.n, this.n);
    this.geo.rotateX(-Math.PI / 2);
    this.geo.deleteAttribute('normal');
    this.geo.deleteAttribute('uv');

    const pos = this.geo.getAttribute('position');
    const count = pos.count;
    this.vi = new Int16Array(count);
    this.vj = new Int16Array(count);
    for (let v = 0; v < count; v++) {
      this.vi[v] = Math.round((pos.getX(v) + extent / 2) / cell);
      this.vj[v] = Math.round((pos.getZ(v) + extent / 2) / cell);
    }
    this.covered = new Uint8Array(count);
    for (let v = 0; v < count; v++) {
      this.covered[v] = Math.abs(pos.getX(v)) <= OCEAN_COVER_RADIUS && Math.abs(pos.getZ(v)) <= OCEAN_COVER_RADIUS ? 1 : 0;
    }
    this.baseIndex = Uint16Array.from((this.geo.getIndex() as THREE.BufferAttribute).array as ArrayLike<number>);
    this.drawIndex = new THREE.BufferAttribute(new Uint16Array(this.baseIndex.length), 1);
    this.drawIndex.setUsage(THREE.DynamicDrawUsage);
    this.geo.setIndex(this.drawIndex);
    this.geo.setDrawRange(0, 0);
    this.vAt = new Int32Array(count);
    for (let v = 0; v < count; v++) this.vAt[this.vj[v] * (this.n + 1) + this.vi[v]] = v;
    // (altura, inclinação, material do chão das ilhas desenhadas: ver islands/palette.ts)
    this.aFar = new THREE.BufferAttribute(new Float32Array(count * FAR_STRIDE), FAR_STRIDE);
    this.aFar.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aFar', this.aFar);

    this.win = new Float32Array(this.side * this.side);
    this.spare = new Float32Array(this.side * this.side);
    this.slopeWin = new Float32Array(this.side * this.side);
    this.slopeSpare = new Float32Array(this.side * this.side);
    this.groundWin = new Float32Array(this.side * this.side);
    this.groundSpare = new Float32Array(this.side * this.side);
    this.exact = new Uint8Array(this.side * this.side);
    this.spareExact = new Uint8Array(this.side * this.side);

    const res = createFarTerrainMaterial(cell, inner);
    this.material = res.material;
    this.uniforms = res.uniforms;
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
  }

  private heightAt(li: number, lj: number): number {
    // (li, lj) é o índice de rede do mundo; a grade de 2 m tem `gridStep` células por célula da rede
    return archipelagoTerrain.baseHeightAtGrid(li * this.gridStep, lj * this.gridStep);
  }

  /** Células ainda com altura provisória. */
  get pendingCells(): number {
    return this.pending;
  }

  /** Posiciona a malha e desliza a janela de alturas; células novas ficam provisórias (ver `refine`). */
  shift(focusX: number, focusZ: number): void {
    const seed = getTerrainSeedOffset();
    this.uniforms.uFocus.value.set(focusX, focusZ);

    // Posicionamento com snap à grade do mundo para evitar "nadar" (grade fixa)
    const cx = Math.round(focusX / this.cell);
    const cz = Math.round(focusZ / this.cell);
    this.mesh.position.x = cx * this.cell;
    this.mesh.position.z = cz * this.cell;

    const ox = cx - this.n / 2;
    const oz = cz - this.n / 2;
    const seedChanged = seed.x !== this.seedX || seed.z !== this.seedZ;
    if (!seedChanged && ox === this.ox && oz === this.oz) return;

    const S = this.side;
    const dx = ox - this.ox;
    const dz = oz - this.oz;
    const reuse = !seedChanged && Number.isFinite(dx) && Math.abs(dx) < S && Math.abs(dz) < S;
    // Só passos pequenos (navegar) são fatiados. Um salto grande (teleporte, novo mundo) calcula as células novas já:
    // a borda errada ficaria à vista e o custo único é aceitável.
    const sliced = reuse && Math.abs(dx) <= MAX_SLICED_STEP && Math.abs(dz) <= MAX_SLICED_STEP;
    const next = this.spare;
    const nextExact = this.spareExact;
    const nextSlope = this.slopeSpare;
    const nextGround = this.groundSpare;
    let pending = 0;
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const k = j * S + i;
        const oi = i + dx;
        const oj = j + dz;
        if (reuse) {
          if (oi >= 0 && oi < S && oj >= 0 && oj < S) {
            const o = oj * S + oi;
            next[k] = this.win[o];
            nextExact[k] = this.exact[o];
            nextSlope[k] = this.slopeWin[o];
            nextGround[k] = this.groundWin[o];
          } else if (sliced) {
            // fora da janela antiga: provisório, igual ao vizinho mais próximo dela
            next[k] = this.win[Math.min(S - 1, Math.max(0, oj)) * S + Math.min(S - 1, Math.max(0, oi))];
            nextExact[k] = 0;
          } else {
            next[k] = this.heightAt(ox - 1 + i, oz - 1 + j);
            nextExact[k] = 1;
          }
        } else {
          // primeira vez, salto longe ou seed nova: calcula tudo agora (não há vizinho válido para copiar)
          next[k] = this.heightAt(ox - 1 + i, oz - 1 + j);
          nextExact[k] = 1;
        }
        if (!nextExact[k]) pending++;
      }
    }
    this.spare = this.win;
    this.win = next;
    this.spareExact = this.exact;
    this.exact = nextExact;
    this.slopeSpare = this.slopeWin;
    this.slopeWin = nextSlope;
    this.groundSpare = this.groundWin;
    this.groundWin = nextGround;
    this.pending = pending;
    this.ox = ox;
    this.oz = oz;
    this.seedX = seed.x;
    this.seedZ = seed.z;
    // Inclinação e chão: só onde a janela antiga não tinha todos os vizinhos (a faixa nova e a borda velha, que fica
    // dentro da malha agora). As demais células têm exatamente os mesmos vizinhos de antes.
    for (let j = 1; j < S - 1; j++) {
      for (let i = 1; i < S - 1; i++) {
        const oi = i + dx;
        const oj = j + dz;
        if (reuse && oi >= 1 && oi < S - 1 && oj >= 1 && oj < S - 1) continue;
        this.deriveCell(i, j);
      }
    }
    this.dirty = true;
  }

  /** Rebase do quadro local: a janela de alturas (periódicas) segue valendo; só o índice de rede anda. */
  rebase(dx: number, dz: number): void {
    this.ox -= Math.round(dx / this.cell);
    this.oz -= Math.round(dz / this.cell);
    this.mesh.position.x -= dx;
    this.mesh.position.z -= dz;
    this.uniforms.uFocus.value.x -= dx;
    this.uniforms.uFocus.value.y -= dz;
  }

  /** Calcula alturas exatas das células provisórias até `deadline` (performance.now), no mínimo 8 por chamada. */
  refine(deadline: number): void {
    if (this.pending > 0) {
      const S = this.side;
      const total = S * S;
      let done = 0;
      for (let step = 0; step < total && this.pending > 0; step++) {
        const k = (this.cursor + step) % total;
        if (this.exact[k]) continue;
        const ci = k % S;
        const cj = (k - ci) / S;
        this.win[k] = this.heightAt(this.ox - 1 + ci, this.oz - 1 + cj);
        this.exact[k] = 1;
        this.pending--;
        // uma altura nova muda a inclinação e o chão do próprio vértice e dos 4 vizinhos (a escrita no vértice só
        // precisa acontecer se não vai haver reescrita total)
        this.updateAround(ci, cj, !this.dirty);
        this.indexStale = true;
        if (++done >= 8 && performance.now() >= deadline) {
          this.cursor = (k + 1) % total;
          break;
        }
      }
    }
    if (this.dirty) this.writeAttribute();
    else if (this.touched) {
      this.touched = false;
      this.aFar.needsUpdate = true;
    }
    // Alturas exatas chegaram: refaz a lista de desenho (antes ela usou valores provisórios na borda)
    if (this.indexStale && this.pending === 0) this.rebuildIndex();
  }

  /** Recalcula a inclinação (diferença central, passo = célula, como no shader antigo) e o chão da célula (i, j). */
  private deriveCell(i: number, j: number): void {
    const S = this.side;
    const w = this.win;
    const c = j * S + i;
    const inv = 1 / (2 * this.cell);
    const gx = (w[c + 1] - w[c - 1]) * inv;
    const gz = (w[c + S] - w[c - S]) * inv;
    const slope = Math.sqrt(gx * gx + gz * gz);
    this.slopeWin[c] = slope;
    this.groundWin[c] = landmarkGround((this.ox - 1 + i) * this.cell, (this.oz - 1 + j) * this.cell, w[c], slope);
  }

  /** Copia altura, inclinação e chão da célula `c` da janela para o vértice `v`. */
  private writeVertex(v: number, c: number): void {
    const out = this.aFar.array as Float32Array;
    out[v * FAR_STRIDE] = this.win[c];
    out[v * FAR_STRIDE + 1] = this.slopeWin[c];
    out[v * FAR_STRIDE + 2] = this.groundWin[c];
  }

  private writeAttribute(): void {
    this.dirty = false;
    const S = this.side;
    for (let v = 0; v < this.vi.length; v++) this.writeVertex(v, (this.vj[v] + 1) * S + (this.vi[v] + 1));
    this.aFar.needsUpdate = true;
    this.rebuildIndex();
  }

  /**
   * Deixa na lista de desenho só os triângulos que podem aparecer: os que têm algum vértice acima da água (ou fora do
   * alcance do oceano). A altura varia linearmente no triângulo, então "todos os vértices abaixo do limite" é exato.
   */
  private rebuildIndex(): void {
    this.indexStale = false;
    const h = this.aFar.array as Float32Array;
    const src = this.baseIndex;
    const dst = this.drawIndex.array as Uint16Array;
    let n = 0;
    for (let t = 0; t < src.length; t += 3) {
      const a = src[t];
      const b = src[t + 1];
      const c = src[t + 2];
      if (
        h[a * FAR_STRIDE] < UNDERWATER_HIDE_Y && h[b * FAR_STRIDE] < UNDERWATER_HIDE_Y && h[c * FAR_STRIDE] < UNDERWATER_HIDE_Y &&
        this.covered[a] && this.covered[b] && this.covered[c]
      ) {
        continue;
      }
      dst[n++] = a;
      dst[n++] = b;
      dst[n++] = c;
    }
    this.drawIndex.needsUpdate = true;
    this.geo.setDrawRange(0, n);
    this.drawnTriangles = n / 3;
  }

  /** Reescreve os vértices que dependem da célula (ci, cj) da janela: ela mesma e as 4 vizinhas. */
  private updateAround(ci: number, cj: number, write: boolean): void {
    const S = this.side;
    const n1 = this.n + 1;
    const touch = (i: number, j: number) => {
      // célula da janela (i, j) é o vértice (i - 1, j - 1) da malha, se estiver dentro dela
      const vi = i - 1;
      const vj = j - 1;
      if (vi < 0 || vj < 0 || vi >= n1 || vj >= n1) return;
      this.deriveCell(i, j);
      if (write) this.writeVertex(this.vAt[vj * n1 + vi], j * S + i);
    };
    touch(ci, cj);
    touch(ci - 1, cj);
    touch(ci + 1, cj);
    touch(ci, cj - 1);
    touch(ci, cj + 1);
    if (write) this.touched = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}

export class FarTerrain {
  public group: THREE.Group = new THREE.Group();

  // Nível 1: células de 4 m, meia-extensão 256 m (128x128 células)
  private level1 = new FarLevel(4.0, 512, 100.0);
  // Nível 2: células de 8 m, meia-extensão 448 m (112x112 células)
  private level2 = new FarLevel(8.0, 896, 250.0);

  constructor() {
    this.group.name = 'FarTerrainGroup';
    this.group.add(this.level1.mesh);
    this.group.add(this.level2.mesh);
  }

  public get materials(): THREE.Material[] {
    return [this.level1.material, this.level2.material];
  }

  /** Atributo por vértice (altura base, inclinação) do nível: só para testes. */
  public levelAttribute(level: 1 | 2): THREE.BufferAttribute {
    return (level === 1 ? this.level1 : this.level2).aFar;
  }

  /** Orçamento de CPU por quadro para calcular alturas novas, em ms (o mínimo de 8 células por chamada sempre roda). */
  public refineBudgetMs = 0.6;

  /** Triângulos desenhados nos dois níveis (os submersos ficam de fora). */
  public get drawnTriangles(): number {
    return this.level1.drawnTriangles + this.level2.drawnTriangles;
  }

  /** Células ainda com altura provisória, nos dois níveis. */
  public get pendingCells(): number {
    return this.level1.pendingCells + this.level2.pendingCells;
  }

  public update(focusX: number, focusZ: number): void {
    this.level1.shift(focusX, focusZ);
    this.level2.shift(focusX, focusZ);
    const deadline = performance.now() + this.refineBudgetMs;
    this.level1.refine(deadline); // o nível 1 (mais perto) tem prioridade
    this.level2.refine(deadline);
  }

  public rebase(dx: number, dz: number): void {
    this.level1.rebase(dx, dz);
    this.level2.rebase(dx, dz);
  }

  /** Termina todas as alturas pendentes de uma vez (testes e teleporte). */
  public flush(): void {
    this.level1.refine(Infinity);
    this.level2.refine(Infinity);
  }

  public dispose(): void {
    this.level1.dispose();
    this.level2.dispose();
    this.group.clear();
  }
}

/**
 * Detalhe fino do relevo (0,5 m) onde o jogador mexeu com a pá, a picareta ou a bomba.
 *
 * A malha do terreno tem um vértice a cada 2 m. Cada célula de 2 m que recebe um golpe passa a ser desenhada em 4×4
 * quadradinhos. A altura deles é a da célula grossa (os mesmos dois triângulos, com a mesma diagonal) mais o desvio
 * fino guardado aqui. Um vértice fino na borda de uma célula marca todas as células que o contêm, então uma célula
 * fina nunca encosta numa grossa com desvio diferente de zero na aresta: não abre fresta, e o custo só existe onde
 * houve escavação.
 */

/** Lado (m) do quadradinho fino e quantos cabem na célula de 2 m. */
export const FINE = 0.5;
export const SUB = 4;

import { COARSE_CELLS, FINE_CELLS, wrapCell } from '../../core/torus';

/** Chave de vértice fino (a, b), módulo `FINE_CELLS`: mundo em toro, as duas imagens de uma célula são a mesma chave. */
const key = (i: number, j: number): number => (wrapCell(i, FINE_CELLS) + 1e6) * 2e6 + (wrapCell(j, FINE_CELLS) + 1e6);
/** Chave de célula grossa (i, j) da grade de 2 m, módulo `COARSE_CELLS` (a mesma de `EK` em archipelago.ts). */
const ckey = (i: number, j: number): number => (wrapCell(i, COARSE_CELLS) + 1e6) * 2e6 + (wrapCell(j, COARSE_CELLS) + 1e6);

/**
 * Altura no ponto (u, v) ∈ [0,1]² de uma célula pelos dois triângulos da malha: `flip` = (i + j) & 1 escolhe a
 * diagonal (b–c com flip, a–d sem). a = (0,0), b = (1,0), c = (0,1), d = (1,1).
 */
export function cellInterp(u: number, v: number, flip: number, ha: number, hb: number, hc: number, hd: number): number {
  if (flip) {
    return u + v <= 1 ? ha + (hb - ha) * u + (hc - ha) * v : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }
  if (v >= u) return ha + (hc - ha) * v + (hd - hc) * u;
  return ha + (hb - ha) * u + (hd - hb) * v;
}

/** Células grossas (índice ao longo de um eixo) que contêm o vértice fino `a`: uma, ou duas se ele cai na aresta. */
function cellsOf(a: number): [number, number] {
  const c = Math.floor(a / SUB);
  return a % SUB === 0 ? [c - 1, c] : [c, c];
}

/** Desvios finos do relevo: [altura, terra exposta, queimado] por vértice da grade de 0,5 m. */
export class FineLayer {
  readonly edits = new Map<number, Float32Array>();
  /** Células grossas (chave da grade de 2 m) desenhadas em detalhe. */
  readonly cells = new Set<number>();

  get size(): number {
    return this.edits.size;
  }

  get(a: number, b: number): Float32Array | undefined {
    return this.edits.get(key(a, b));
  }

  /** Desvio do vértice fino (a, b), criado se não existe; marca as células que o contêm. */
  ensure(a: number, b: number): Float32Array {
    const k = key(a, b);
    let e = this.edits.get(k);
    if (!e) {
      e = new Float32Array(3);
      this.edits.set(k, e);
      this.mark(a, b);
    }
    return e;
  }

  private mark(a: number, b: number): void {
    const [i0, i1] = cellsOf(a);
    const [j0, j1] = cellsOf(b);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this.cells.add(ckey(i, j));
  }

  /** A célula grossa (i, j) tem detalhe fino. */
  hasCell(i: number, j: number): boolean {
    return this.cells.size > 0 && this.cells.has(ckey(i, j));
  }

  private dh(a: number, b: number): number {
    const e = this.edits.get(key(a, b));
    return e ? e[0] : 0;
  }

  /** Desvio fino de altura em (x, z) do mundo, interpolado nos triângulos finos (0 fora das células finas). */
  delta(x: number, z: number): number {
    if (this.cells.size === 0) return 0;
    const ci = Math.floor(x / 2);
    const cj = Math.floor(z / 2);
    if (!this.cells.has(ckey(ci, cj))) return 0;
    const gx = x / FINE;
    const gz = z / FINE;
    const a = Math.floor(gx);
    const b = Math.floor(gz);
    return cellInterp(gx - a, gz - b, (ci + cj) & 1, this.dh(a, b), this.dh(a + 1, b), this.dh(a, b + 1), this.dh(a + 1, b + 1));
  }

  clear(): void {
    this.edits.clear();
    this.cells.clear();
  }

  /** Para salvar: [chave, altura, terra, queimado]. */
  export(): number[][] {
    const out: number[][] = [];
    for (const [k, e] of this.edits) out.push([k, e[0], e[1], e[2]]);
    return out;
  }

  import(list: number[][]): void {
    this.clear();
    for (const [k, d, dirt, burn] of list) {
      const b = (k % 2e6) - 1e6;
      const a = Math.round((k - (b + 1e6)) / 2e6) - 1e6;
      this.ensure(a, b).set([d, dirt, burn]);
    }
  }
}

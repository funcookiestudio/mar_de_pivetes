export interface RodDef {
  n: string;
  N: number;
  L: number;
  b: number;
  w: number[];
  g: number;
  r: number;
  q: number;
  gm: number;
  f: number;
  bn: number;
  k: number;
  fl: number;
}

// ============================================================================
// AS 10 VARAS DE PESCA PROCEDURAIS
// ============================================================================
export const RODS: RodDef[] = [
  { n: 'Cana crua', N: 5, L: 0.36, b: 0.0165, w: [0xb59b5a, 0xa08a4c], g: 0, r: 0, q: 0, gm: 0, f: 4, bn: 0, k: 0, fl: 0 },
  { n: 'Vara de aveleira', N: 5, L: 0.34, b: 0.0185, w: [0x7b5a3a, 0x6b4c30], g: 1, r: 0, q: 0, gm: 0, f: 1, bn: 0, k: 0, fl: 0 },
  { n: 'Bambu das Índias', N: 6, L: 0.3, b: 0.0165, w: [0xc9b45e, 0xb89f4a], g: 1, r: 0, q: 2, gm: 0, f: 1, bn: 0, k: 0, fl: 0 },
  { n: 'Freixo emendado', N: 6, L: 0.3, b: 0.0175, w: [0x8a5a32, 0x9a6a3c], g: 2, r: 0, q: 3, gm: 0, f: 1, bn: 1, k: 0, fl: 1 },
  { n: 'Carretel de mão', N: 7, L: 0.26, b: 0.0175, w: [0x8a5a32, 0x74492a], g: 2, r: 1, q: 3, gm: 0, f: 1, bn: 1, k: 1, fl: 1 },
  { n: 'Molinete de madeira', N: 9, L: 0.2, b: 0.0185, w: [0x8a5a32, 0x74492a, 0x9a6a3c], g: 2, r: 2, q: 4, gm: 0, f: 1, bn: 1, k: 1, fl: 1 },
  { n: 'Vara do contramestre', N: 8, L: 0.24, b: 0.0185, w: [0x5a3a22, 0x4b2e18, 0x6a4528], g: 3, r: 3, q: 5, gm: 1, f: 2, bn: 1, k: 1, fl: 1 },
  { n: 'Vara de oficial', N: 9, L: 0.22, b: 0.019, w: [0x3b2a20, 0x2f2019, 0x4a3428], g: 3, r: 4, q: 5, gm: 2, f: 2, bn: 1, k: 1, fl: 1 },
  { n: 'Vara do imediato', N: 9, L: 0.22, b: 0.019, w: [0x211a17, 0x2a201b, 0x33261f], g: 3, r: 5, q: 5, gm: 2, f: 3, bn: 1, k: 1, fl: 1 },
  { n: 'Vara do capitão', N: 10, L: 0.2, b: 0.02, w: [0x5b1f17, 0x3a1612, 0x6b2a1f], g: 3, r: 5, q: 5, gm: 2, f: 3, bn: 1, k: 2, fl: 1 }
];

/**
 * Varas sem molinete (`r = 0`) têm linha fixa: a boia cai pouco além da ponta e o peixe não leva linha embora.
 * Distâncias horizontais a partir do ponto sob a ponta da vara (~2,2 m à frente da câmera em todas as varas).
 */
export const POLE = {
  /** Distância da câmera até o ponto sob a ponta da vara. */
  tip: 2.2,
  /** Quanto a boia cai além da ponta: lançamento fraco … forte. */
  reachMin: 1.5,
  reachMax: 3.0,
  /** Folga da linha: o peixe pode se afastar até a distância do lançamento + isto, e aí a linha estica. */
  slack: 0.8,
  /** O peixe cansado é erguido quando chega a esta distância do ponto sob a ponta. */
  land: 0.9,
  /** Sem peixe, a isca só sai da água bem sob a ponta, recolhida devagar: um toque curto apenas a aproxima. */
  emptyLand: 0.3,
  emptySpeed: 1.5,
};

export const CAP = [1.5, 4, 8, 15, 30, 60, 120, 250, 500, 1000];

// Tabela de pesca: [índice_espécie, peso_probabilidade, peso_min_kg, peso_max_kg, forca_luta]
export const FS: [number, number, number, number, number][] = [
  [6, 12, 0.3, 1.5, 0.6],   // Baiacu
  [7, 12, 0.05, 0.15, 0.5], // Peixe-palhaço
  [12, 12, 0.1, 0.4, 0.6],  // Cirurgião-azul
  [8, 12, 0.3, 1.5, 0.6],   // Peixe-anjo
  [10, 12, 0.3, 1.2, 0.7],  // Peixe-leão
  [11, 6, 2, 15, 1.3],      // Barracuda
  [14, 6, 3, 20, 1.4],      // Dourado
  [13, 6, 4, 40, 1.1],      // Garoupa
  [9, 6, 1, 10, 1.2],       // Moreia
  [0, 3, 60, 250, 1.5],     // Atum-azul
  [1, 3, 50, 300, 1.5],     // Peixe-espada
  [2, 1, 40, 150, 1.2],     // Tubarão-martelo
  [3, 1, 250, 1000, 1.4],   // Tubarão-branco
  [4, 1, 200, 900, 0.9],    // Raia-manta
  [5, 1, 100, 1000, 0.6]    // Peixe-lua
];

export const TIER: Record<number, number> = { 12: 0, 6: 1, 3: 2, 1: 3 };
export const fmtWeight = (w: number) => w < 1 ? (w * 1000).toFixed(0) + ' g' : w.toFixed(1) + ' kg';

/**
 * Para onde o jogador deve puxar na arrancada (x para a direita, y para baixo na tela).
 * `fd` -1: o peixe foge para a esquerda → puxar para a direita; 1: o contrário; 0: foge para longe → puxar para baixo.
 */
export function resistDirection(fd: number): [number, number] {
  if (fd === -1) return [1, 0];
  if (fd === 1) return [-1, 0];
  return [0, 1];
}

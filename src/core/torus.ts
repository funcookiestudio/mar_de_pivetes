/**
 * Mundo em toro: o mapa tem WORLD_SIZE metros de lado e dá a volta nos dois eixos.
 *
 * A simulação local não teleporta (a posição do navio continua contínua: 4096, 4097, 5000...). O que é periódico são as
 * CONSULTAS ao mundo: altura do terreno, chaves de edição, ilhas, colisores. Estas funções levam qualquer valor ao
 * quadro canônico [-W/2, W/2) ou medem a menor diferença entre duas posições.
 *
 * Sem dependências (o servidor importa daqui). Sem alocação; dentro do intervalo canônico o valor volta intacto (mesmos
 * bits), então com posições dentro de ±W/2 tudo se comporta como antes. W é potência de 2: subtrair múltiplos de W de um
 * double é exato.
 */

/** Lado do mundo (m): múltiplo do chunk (32 m), do terreno distante (8 m) e da célula (2 m). */
export const WORLD_SIZE = 8192;
export const HALF_WORLD = WORLD_SIZE / 2;

/** Quantas células de `cellSize` m cabem em volta do mundo (4096 grossas de 2 m; 16384 finas de 0,5 m). */
export const cellsPer = (cellSize: number): number => WORLD_SIZE / cellSize;
export const COARSE_CELLS = cellsPer(2);
export const FINE_CELLS = cellsPer(0.5);

/** Leva `v` para [-W/2, W/2). Dentro do intervalo devolve `v` sem tocar. */
export function wrap(v: number): number {
  return v >= -HALF_WORLD && v < HALF_WORLD ? v : v - WORLD_SIZE * Math.floor((v + HALF_WORLD) / WORLD_SIZE);
}

/** Diferença assinada mais curta `b - a` em [-W/2, W/2): para onde ir de `a` para chegar em `b` dando a volta se for mais perto. */
export function wrapDelta(a: number, b: number): number {
  const d = b - a;
  return d >= -HALF_WORLD && d < HALF_WORLD ? d : d - WORLD_SIZE * Math.floor((d + HALF_WORLD) / WORLD_SIZE);
}

/** A imagem de `v` (v + k·W) mais perto de `ref`; se `v` já está a menos de W/2 de `ref`, devolve `v` intacto. */
export function nearestImage(v: number, ref: number): number {
  const d = v - ref;
  return d >= -HALF_WORLD && d < HALF_WORLD ? v : v - WORLD_SIZE * Math.floor((d + HALF_WORLD) / WORLD_SIZE);
}

/** Índice de célula `i` módulo `n` células em volta do mundo, em [-n/2, n/2). `n` par. */
export function wrapCell(i: number, n: number): number {
  const h = n / 2;
  return i >= -h && i < h ? i : i - n * Math.floor((i + h) / n);
}

/** Menor número de onda (rad/m) que cabe um número inteiro de vezes no mundo: 2π/W. Toda senoide periódica usa múltiplos dele. */
export const BASE_WAVENUMBER = (2 * Math.PI) / WORLD_SIZE;

/** Leva uma frequência espacial (rad/m) ao múltiplo inteiro de 2π/W mais próximo: a senoide passa a ter período W (ou um divisor). */
export function snapWavenumber(freq: number): number {
  return Math.round(freq / BASE_WAVENUMBER) * BASE_WAVENUMBER;
}

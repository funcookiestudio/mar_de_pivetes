import { WORLD_SIZE } from './torus';

/**
 * Contas puras do rebase (sem three, sem estado): quando e quanto subtrair da posição local.
 *
 * A simulação local anda num quadro contínuo que cresce (4097, 5000, ...). Passando de `REBASE_LIMIT` o jogo
 * subtrai um múltiplo de W de TUDO que tem posição (ver `rebase.ts`): como o mundo é periódico em W, nada muda.
 */

/**
 * Passando daqui (m) de distância da origem do quadro local, o rebase dispara. 1,5·W = 12288 m: o float32 ainda tem
 * ~1 mm de passo nessa faixa (os shaders somam posições do mundo), e depois do rebase o foco fica em [-W/2, W/2].
 * Voltas inteiras dão a mesma posição canônica, então o limite não aparece para o jogador.
 */
export const REBASE_LIMIT = 1.5 * WORLD_SIZE;

/** Quantos W subtrair de uma coordenada para trazê-la de volta a [-W/2, W/2]; 0 se ainda está dentro do limite. */
export function rebaseK(v: number, limit = REBASE_LIMIT): number {
  return Math.abs(v) > limit ? Math.round(v / WORLD_SIZE) : 0;
}

/** O deslocamento (m) correspondente a `k` voltas. */
export const rebaseShift = (k: number): number => k * WORLD_SIZE;

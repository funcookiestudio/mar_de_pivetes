import { benchState } from '../../../bench/benchState';
import type { SceneSystem } from '../types';

/**
 * Benchmark (ver `bench/benchRun.ts`). Este arquivo é só a porta de entrada, pequena de propósito: o código da rodada
 * (contas, relatório, controle da câmera e do clima) só é baixado no primeiro pedido de benchmark, para não pesar no
 * jogo de quem nunca o usa. Sem rodada, não faz nada.
 */
let impl: SceneSystem | null = null;
let loading = false;

export const benchSystem: SceneSystem = {
  name: 'bench',
  update(rt, frame) {
    if (impl) return impl.update(rt, frame);
    if (benchState.request !== 'start' || loading) return;
    loading = true;
    void import('../../../bench/benchRun').then((m) => {
      impl = m.benchRunSystem;
      loading = false;
    });
  },
};

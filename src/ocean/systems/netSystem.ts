import { WIND } from '../../world/wind';
import { getNet } from '../../net/client';
import type { SceneSystem } from './types';

/** Diferença (s) a partir da qual o relógio daqui salta para o da sala; abaixo disso ele é puxado aos poucos. */
const SNAP = 0.75;

/**
 * Multiplayer: com a sala conectada, o relógio do mar daqui segue o dela. Ondas, vento e hora do dia saem do mesmo
 * tempo para todos. Sem conexão não faz nada. Roda antes de `seaClockSystem`, que então avança o `dt` do quadro.
 */
export const netSystem: SceneSystem = {
  name: 'net',
  update(rt, frame) {
    const sea = getNet()?.seaTime();
    if (sea == null) return;
    const k = Math.min(1, frame.dt * 2);
    const pull = (v: number) => {
      const d = sea - v;
      return Math.abs(d) > SNAP ? sea : v + d * k;
    };
    rt.uniforms.uT.value = pull(rt.uniforms.uT.value);
    WIND.t = pull(WIND.t);

    const dn = rt.dayNightCycle;
    if (dn.isPlaying && dn.dayDurationSec > 0) {
      // O dia começa às 6h no início do relógio da sala; a lua anda uma fase a cada 8 dias
      dn.setTime(6 + (sea * 24) / dn.dayDurationSec, rt.cameraWorldPos);
      dn.setMoonPhase(0.55 + sea / (dn.dayDurationSec * 8));
    }
  },
};

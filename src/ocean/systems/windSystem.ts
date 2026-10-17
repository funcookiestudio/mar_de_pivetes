import { shipState, windState } from '../../core/state';
import { updWind, WIND } from '../../world/wind';
import { sharedSeaTime } from '../../net/seaClock';
import type { SceneSystem } from './types';

/** Vento: atualiza rajadas no ponto do navio e publica o resultado do quadro. */
export const windSystem: SceneSystem = {
  name: 'wind',
  update(_rt, frame) {
    const { dt } = frame;
    // 1. Atualiza dinâmica física do vento e rajadas no ponto do navio
    const { vwx, vwz, wang } = updWind(dt, shipState.px, shipState.pz, sharedSeaTime());
    frame.vwx = vwx;
    frame.vwz = vwz;
    frame.wang = wang;
    windState.s = WIND.speed;
    windState.d = WIND.ang;
    windState.vx = vwx;
    windState.vz = vwz;
  },
};

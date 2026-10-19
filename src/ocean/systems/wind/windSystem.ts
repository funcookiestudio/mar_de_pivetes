import { shipState, windState, SEAS } from '../../../core/state';
import { updWind, WIND, WIND_CFG } from '../../../world/wind';
import { sharedSeaTime } from '../../../net/seaClock';
import { netClient } from '../../../net/net';
import { approachWeather, driftWeather, type WeatherState } from '../../../net/weather';
import type { NetClient } from '../../../net/client';
import { setRoomSea } from '../../sea/seaControl';
import { showOrderToast } from '../../../ui/radialOrders';
import type { SceneSystem } from '../types';

/** Clima aplicado (online): parte do que o jogo tem agora e se aproxima do que a sala decidiu. */
const applied: WeatherState = { speed: 8, dir: 0, gust: 0.5, wave: 1, chop: 0.7 };
/** Cliente de rede cujo clima já foi aplicado (a primeira vez de cada conexão copia direto, sem a virada lenta). */
let appliedFor: NetClient | null = null;
/** Índice do último clima avisado ao jogador. */
let toldWeather = -1;

/** Vento: aplica o clima da sala (online), atualiza rajadas no ponto do navio e publica o resultado do quadro. */
export const windSystem: SceneSystem = {
  name: 'wind',
  update(rt, frame) {
    const { dt } = frame;
    // 0. Online o vento e o mar são da sala: os ajustes locais não existem
    const c = netClient();
    const w = c?.status === 'online' ? c.weather : null;
    if (c && w) {
      const first = appliedFor !== c;
      if (first) {
        appliedFor = c;
        applied.speed = w.speed;
        applied.dir = w.dir;
        applied.gust = w.gust;
        applied.wave = w.wave;
        applied.chop = w.chop;
      } else approachWeather(applied, w, dt);
      if (toldWeather !== w.i) {
        if (toldWeather >= 0) showOrderToast(`Capitão: O tempo mudou: ${w.name}`);
        toldWeather = w.i;
      }
      // O tempo da sala com a variação lenta do relógio compartilhado: o vento e o mar nunca ficam parados
      const live = driftWeather(applied, sharedSeaTime() ?? SEAS.wt);
      WIND_CFG.auto = false;
      WIND_CFG.speed = Math.max(WIND_CFG.minSpeed, Math.min(WIND_CFG.maxSpeed, live.speed));
      const rad = (live.dir * Math.PI) / 180;
      WIND_CFG.dir = Math.atan2(Math.sin(rad), Math.cos(rad));
      WIND_CFG.gustiness = live.gust;
      setRoomSea({ amp: live.wave, chop: live.chop });
    } else {
      appliedFor = null;
      toldWeather = -1;
      setRoomSea(null); // fora da sala o mar volta ao que o jogador escolheu
    }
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

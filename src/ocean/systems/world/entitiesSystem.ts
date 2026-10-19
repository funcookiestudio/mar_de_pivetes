import { shipState } from '../../../core/state';
import { updGlow } from '../../../player/playerController';
import { fishManager } from '../../../world/fish';
import { updateWeatherFx } from '../../../world/weather';
import { debugProfiler, DEBUG_FLAGS } from '../../../core/debugProfiler';
import { fishingSystem } from '../../../world/fishing';
import { updWindFx } from '../../../world/windFx';
import type { SceneSystem } from '../types';

/** Entidades vivas: brilho de interação, peixes, clima e vara de pesca. */
export const entitiesSystem: SceneSystem = {
  name: 'entities',
  update(rt, frame) {
    const { dt } = frame;
    updGlow(dt, performance.now());

    // Atualiza cardumes e física de natação dos peixes (chave desligada: somem da cena em vez de ficarem parados)
    fishManager.container.visible = DEBUG_FLAGS.fish;
    if (DEBUG_FLAGS.fish) {
      const t0Fish = performance.now();
      fishManager.update(dt, performance.now(), shipState.px, shipState.pz);
      debugProfiler.recordTime('fish', performance.now() - t0Fish);
    }

    // Clima e ondulações
    if (DEBUG_FLAGS.weatherRipples || DEBUG_FLAGS.windFx) {
      const t0Weather = performance.now();
      if (DEBUG_FLAGS.weatherRipples) updateWeatherFx(dt);
      if (DEBUG_FLAGS.windFx) updWindFx(dt, rt.cameraWorldPos.x, rt.cameraWorldPos.z);
      debugProfiler.recordTime('weather', performance.now() - t0Weather);
    }

    // Atualiza mecânica e dinâmica física da vara de pesca
    // A pesca conta o tempo em segundos (som do lançamento, balanço da boia).
    fishingSystem.update(dt, performance.now() / 1000);
  },
};

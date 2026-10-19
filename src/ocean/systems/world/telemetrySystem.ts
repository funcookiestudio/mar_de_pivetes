import { shipModel } from '../../../ship/ship';
import { shipState, windState, cameraState, anchorState, playerState } from '../../../core/state';
import { WIND, pointOfSail } from '../../../world/wind';
import type { SceneSystem } from '../types';

/** Telemetria: relógio e navegação para a interface, a ~10 Hz. */
export const telemetrySystem: SceneSystem = {
  name: 'telemetry',
  update(rt, frame) {
    const { dt } = frame;
    // Atualiza telemetria de navegação e relógio em taxa estável (~10 Hz)
    rt.telemetryTimer += dt;
    if (rt.telemetryTimer >= 0.1) {
      rt.telemetryTimer = 0;
      if (rt.onTimeUpdate) {
        rt.onTimeUpdate(rt.dayNightCycle.hour, rt.dayNightCycle.getFormattedTime());
      }

      if (rt.onNavUpdate) {
        const sail = pointOfSail(shipState.hd, WIND.ang);
        let totalHoist = 0;
        for (const s of shipModel.sails) totalHoist += s.d;
        const avgHoist = shipModel.sails.length > 0 ? totalHoist / shipModel.sails.length : 0;
        const sailsPercent = Math.round(avgHoist * 100);

        rt.onNavUpdate({
          speedKnots: Math.max(0, shipState.v),
          headingDeg: Math.round(((shipState.hd * 180) / Math.PI + 360) % 360),
          windSpeed: windState.s,
          windDirDeg: Math.round(((windState.d * 180) / Math.PI + 360) % 360),
          beaufort: WIND.beaufort,
          pointOfSail: sail.name,
          anchorDown: anchorState.d > 0.05 || anchorState.t > 0.5,
          anchorSet: !!anchorState.set,
          playerMode: playerState.m,
          sailsPercent,
          isFpv: cameraState.fpv
        });
      }
    }
  },
};

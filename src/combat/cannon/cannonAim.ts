import { CANNON_CTRL, ELEV_MIN, ELEV_MAX, AZ_LIMIT, AZ_RATE, ELEV_RATE } from './cannonState';
import { cameraState, interactionState } from '../../core/state';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** azIn/elevIn em -1..1 (azIn>0 = proa, elevIn>0 = sobe); dAzDeg/dElevDeg em graus (arrasto). Devolve true se bateu no limite. */
export function adjustAim(dt: number, azIn: number, elevIn: number, dAzDeg = 0, dElevDeg = 0): boolean {
  const wantAz = CANNON_CTRL.azDeg + azIn * AZ_RATE * dt + dAzDeg;
  const wantEl = CANNON_CTRL.elevDeg + elevIn * ELEV_RATE * dt + dElevDeg;
  CANNON_CTRL.azDeg = clamp(wantAz, -AZ_LIMIT, AZ_LIMIT);
  CANNON_CTRL.elevDeg = clamp(wantEl, ELEV_MIN, ELEV_MAX);
  const moving = Math.abs(azIn) + Math.abs(elevIn) + Math.abs(dAzDeg) + Math.abs(dElevDeg) > 0.01;
  return moving && (Math.abs(CANNON_CTRL.azDeg - wantAz) > 1e-6 || Math.abs(CANNON_CTRL.elevDeg - wantEl) > 1e-6);
}

/** True quando o jogador está mirando: câmera livre com MIRA ligada, ou canhão agarrado em FPV. */
export function isAimActive(): boolean {
  return (!cameraState.fpv && CANNON_CTRL.active && CANNON_CTRL.aimMode) || (!!interactionState.grab && interactionState.grab.t === 'cannon');
}

/** Azimute de UI (positivo = proa) para o azimute do rig (o bordo -X é girado em π, então espelha). */
export function rigAzimuth(side: 1 | -1, azUiDeg: number): number {
  return side > 0 ? -azUiDeg : azUiDeg;
}

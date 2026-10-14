import { CANNON_CTRL } from '../combat/cannon/cannonState';
import { GAME, cameraState, interactionState } from '../core/state';
import { getShipCannons } from './cannonInput';

export interface CannonSideView {
  /** Largura da barra de recarga, em % com uma casa (ex.: "42.5"). */
  progress: string;
  stage: string;
  cooldown: boolean;
}

export interface CannonHudView {
  angles: string;
  showAim: boolean;
  aimOn: boolean;
  port: CannonSideView | null;
  star: CannonSideView | null;
}

function sideView(side: 1 | -1): CannonSideView {
  const st = getShipCannons()?.reload(side);
  if (!st) return { progress: '0.0', stage: '', cooldown: false };
  return {
    progress: Math.min(100, Math.max(0, st.progress * 100)).toFixed(1),
    stage: st.stage || '',
    cooldown: !st.ready,
  };
}

/** O que o HUD dos canhões deve mostrar agora; `null` quando ele deve ficar escondido. */
export function readCannonHud(): CannonHudView | null {
  const heldSide = interactionState.grab && interactionState.grab.t === 'cannon' ? (interactionState.grab.side as 1 | -1) : null;
  const playing = GAME.state === 'PLAY' && GAME.canControl;

  let show: boolean, showPort: boolean, showStar: boolean, showAim: boolean;
  if (cameraState.fpv) {
    show = playing && heldSide !== null;
    showPort = heldSide === 1;
    showStar = heldSide === -1;
    showAim = false;
  } else {
    show = playing && CANNON_CTRL.active;
    showPort = CANNON_CTRL.battery !== 'starboard';
    showStar = CANNON_CTRL.battery !== 'port';
    showAim = true;
  }
  if (!show) return null;

  const az = Math.round(CANNON_CTRL.azDeg);
  return {
    angles: `ELEV ${Math.round(CANNON_CTRL.elevDeg)}° · AZIM ${CANNON_CTRL.azDeg > 0 ? '+' : ''}${az}°`,
    showAim,
    aimOn: CANNON_CTRL.aimMode,
    port: showPort ? sideView(1) : null,
    star: showStar ? sideView(-1) : null,
  };
}

function sameSide(a: CannonSideView | null, b: CannonSideView | null): boolean {
  if (!a || !b) return a === b;
  return a.progress === b.progress && a.stage === b.stage && a.cooldown === b.cooldown;
}

export function sameCannonHud(a: CannonHudView | null, b: CannonHudView | null): boolean {
  if (!a || !b) return a === b;
  return a.angles === b.angles && a.showAim === b.showAim && a.aimOn === b.aimOn && sameSide(a.port, b.port) && sameSide(a.star, b.star);
}

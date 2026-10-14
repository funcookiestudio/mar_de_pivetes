import * as THREE from 'three';
import { CANNON_CTRL } from '../combat/cannon/cannonState';
import { GAME, cameraState, interactionState } from '../core/state';

export interface ShipCannonsController {
  fireSide(side: 1 | -1, shipVel: THREE.Vector3): boolean;
  reload(side: 1 | -1): { progress: number; stage: string; ready: boolean };
}

let getCannonsRef: (() => ShipCannonsController | undefined) | null = null;
let getShipVelRef: (() => THREE.Vector3) | null = null;
let isKeyBound = false;

export function setupCannonHud(
  getCannons: () => ShipCannonsController | undefined,
  getShipVel: () => THREE.Vector3
): void {
  getCannonsRef = getCannons;
  getShipVelRef = getShipVel;

  const btnPort = document.getElementById('cannon-fire-port');
  if (btnPort) {
    btnPort.onpointerdown = (e) => {
      e.stopPropagation();
      if (!GAME.canControl) return;
      getCannonsRef?.()?.fireSide(1, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
    };
  }

  const btnStar = document.getElementById('cannon-fire-star');
  if (btnStar) {
    btnStar.onpointerdown = (e) => {
      e.stopPropagation();
      if (!GAME.canControl) return;
      getCannonsRef?.()?.fireSide(-1, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
    };
  }

  const btnAim = document.getElementById('cannon-aim-toggle');
  if (btnAim) {
    btnAim.onpointerdown = (e) => {
      e.stopPropagation();
      if (!GAME.canControl) return;
      CANNON_CTRL.aimMode = !CANNON_CTRL.aimMode;
    };
  }

  if (!isKeyBound) {
    isKeyBound = true;
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (!GAME.canControl || GAME.state !== 'PLAY') return;

      if (e.code === 'KeyM') {
        if (!cameraState.fpv && CANNON_CTRL.active) {
          e.preventDefault();
          e.stopPropagation();
          CANNON_CTRL.aimMode = !CANNON_CTRL.aimMode;
        }
      } else if (e.code === 'KeyZ' || e.code === 'KeyX') {
        const side: 1 | -1 = e.code === 'KeyZ' ? 1 : -1;
        const held = interactionState.grab && interactionState.grab.t === 'cannon' ? interactionState.grab.side : null;
        const allowed = cameraState.fpv ? held === side : CANNON_CTRL.active && (side === 1 ? CANNON_CTRL.battery !== 'starboard' : CANNON_CTRL.battery !== 'port');
        if (!allowed) return;
        e.preventDefault(); e.stopPropagation();
        getCannonsRef?.()?.fireSide(side, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
      }
    });
  }
}

let cachedHud: HTMLElement | null = null;
let cachedAnglesEl: HTMLElement | null = null;
let cachedBtnAim: HTMLElement | null = null;
let cachedBtnPort: HTMLElement | null = null;
let cachedBtnStar: HTMLElement | null = null;
let cachedBarPort: HTMLElement | null = null;
let cachedStagePort: HTMLElement | null = null;
let cachedBarStar: HTMLElement | null = null;
let cachedStageStar: HTMLElement | null = null;

let lastAngles = '';
let lastPortDisplay = '';
let lastStarDisplay = '';
let lastAimDisplay = '';
let lastAimOn = false;
let lastPortCd = false;
let lastStarCd = false;
let lastPortWidth = '';
let lastPortStage = '';
let lastStarWidth = '';
let lastStarStage = '';
let lastHudOn = false;

export function updateCannonHud(): void {
  if (!cachedHud) cachedHud = document.getElementById('cannon-hud');
  if (!cachedHud) return;

  if (!CANNON_CTRL.active) CANNON_CTRL.aimMode = false;

  const heldSide: 1 | -1 | null = interactionState.grab && interactionState.grab.t === 'cannon' ? (interactionState.grab.side as 1 | -1) : null;
  const playing = GAME.state === 'PLAY' && GAME.canControl;
  let shouldShow: boolean, showPort: boolean, showStar: boolean, showAim: boolean;
  if (cameraState.fpv) {
    shouldShow = playing && heldSide !== null;
    showPort = heldSide === 1; showStar = heldSide === -1; showAim = false;
  } else {
    shouldShow = playing && CANNON_CTRL.active;
    showPort = CANNON_CTRL.battery !== 'starboard';
    showStar = CANNON_CTRL.battery !== 'port';
    showAim = true;
  }

  if (!shouldShow) {
    if (lastHudOn) {
      cachedHud.classList.remove('on');
      lastHudOn = false;
    }
    return;
  }

  if (!lastHudOn) {
    cachedHud.classList.add('on');
    lastHudOn = true;
  }

  if (!cachedAnglesEl) cachedAnglesEl = document.getElementById('cannon-angles');
  if (cachedAnglesEl) {
    const text = 'ELEV ' + Math.round(CANNON_CTRL.elevDeg) + '° · AZIM ' + (CANNON_CTRL.azDeg > 0 ? '+' : '') + Math.round(CANNON_CTRL.azDeg) + '°';
    if (text !== lastAngles) {
      cachedAnglesEl.textContent = text;
      lastAngles = text;
    }
  }

  if (!cachedBtnAim) cachedBtnAim = document.getElementById('cannon-aim-toggle');
  if (cachedBtnAim) {
    const disp = showAim ? '' : 'none';
    if (disp !== lastAimDisplay) {
      cachedBtnAim.style.display = disp;
      lastAimDisplay = disp;
    }
    if (CANNON_CTRL.aimMode !== lastAimOn) {
      cachedBtnAim.classList.toggle('on', CANNON_CTRL.aimMode);
      lastAimOn = CANNON_CTRL.aimMode;
    }
  }

  const cannons = getCannonsRef?.();

  if (!cachedBtnPort) cachedBtnPort = document.getElementById('cannon-fire-port');
  if (cachedBtnPort) {
    const disp = showPort ? '' : 'none';
    if (disp !== lastPortDisplay) {
      cachedBtnPort.style.display = disp;
      lastPortDisplay = disp;
    }

    if (showPort) {
      const st = cannons?.reload(1);
      if (st) {
        if (!cachedBarPort) cachedBarPort = cachedBtnPort.querySelector('.cn-bar u') as HTMLElement | null;
        if (cachedBarPort) {
          const w = `${Math.min(100, Math.max(0, st.progress * 100)).toFixed(1)}%`;
          if (w !== lastPortWidth) {
            cachedBarPort.style.width = w;
            lastPortWidth = w;
          }
        }
        if (!cachedStagePort) cachedStagePort = cachedBtnPort.querySelector('.cn-stage');
        if (cachedStagePort) {
          const sText = st.stage || '';
          if (sText !== lastPortStage) {
            cachedStagePort.textContent = sText;
            lastPortStage = sText;
          }
        }
        const cd = !st.ready;
        if (cd !== lastPortCd) {
          cachedBtnPort.classList.toggle('cd', cd);
          lastPortCd = cd;
        }
      }
    }
  }

  if (!cachedBtnStar) cachedBtnStar = document.getElementById('cannon-fire-star');
  if (cachedBtnStar) {
    const disp = showStar ? '' : 'none';
    if (disp !== lastStarDisplay) {
      cachedBtnStar.style.display = disp;
      lastStarDisplay = disp;
    }

    if (showStar) {
      const st = cannons?.reload(-1);
      if (st) {
        if (!cachedBarStar) cachedBarStar = cachedBtnStar.querySelector('.cn-bar u') as HTMLElement | null;
        if (cachedBarStar) {
          const w = `${Math.min(100, Math.max(0, st.progress * 100)).toFixed(1)}%`;
          if (w !== lastStarWidth) {
            cachedBarStar.style.width = w;
            lastStarWidth = w;
          }
        }
        if (!cachedStageStar) cachedStageStar = cachedBtnStar.querySelector('.cn-stage');
        if (cachedStageStar) {
          const sText = st.stage || '';
          if (sText !== lastStarStage) {
            cachedStageStar.textContent = sText;
            lastStarStage = sText;
          }
        }
        const cd = !st.ready;
        if (cd !== lastStarCd) {
          cachedBtnStar.classList.toggle('cd', cd);
          lastStarCd = cd;
        }
      }
    }
  }
}


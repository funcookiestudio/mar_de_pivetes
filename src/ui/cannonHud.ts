import * as THREE from 'three';
import { CANNON_CTRL } from '../combat/cannon/cannonState';
import { GAME, CAM, INT } from '../core/state';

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
        if (!CAM.fpv && CANNON_CTRL.active) {
          e.preventDefault();
          e.stopPropagation();
          CANNON_CTRL.aimMode = !CANNON_CTRL.aimMode;
        }
      } else if (e.code === 'KeyZ' || e.code === 'KeyX') {
        const side: 1 | -1 = e.code === 'KeyZ' ? 1 : -1;
        const held = INT.grab && INT.grab.t === 'cannon' ? INT.grab.side : null;
        const allowed = CAM.fpv ? held === side : CANNON_CTRL.active && (side === 1 ? CANNON_CTRL.battery !== 'starboard' : CANNON_CTRL.battery !== 'port');
        if (!allowed) return;
        e.preventDefault(); e.stopPropagation();
        getCannonsRef?.()?.fireSide(side, getShipVelRef ? getShipVelRef() : new THREE.Vector3());
      }
    });
  }
}

export function updateCannonHud(): void {
  const hud = document.getElementById('cannon-hud');
  if (!hud) return;

  if (!CANNON_CTRL.active) CANNON_CTRL.aimMode = false;

  const heldSide: 1 | -1 | null = INT.grab && INT.grab.t === 'cannon' ? (INT.grab.side as 1 | -1) : null;
  const playing = GAME.state === 'PLAY' && GAME.canControl;
  let shouldShow: boolean, showPort: boolean, showStar: boolean, showAim: boolean;
  if (CAM.fpv) {
    // FPV: só aparece o botão de fogo do canhão que está nas suas mãos
    shouldShow = playing && heldSide !== null;
    showPort = heldSide === 1; showStar = heldSide === -1; showAim = false;
  } else {
    // Câmera livre: botões do(s) bordo(s) escolhido(s) no radial
    shouldShow = playing && CANNON_CTRL.active;
    showPort = CANNON_CTRL.battery !== 'starboard';
    showStar = CANNON_CTRL.battery !== 'port';
    showAim = true;
  }

  if (!shouldShow) {
    hud.classList.remove('on');
    return;
  }

  hud.classList.add('on');

  const anglesEl = document.getElementById('cannon-angles');
  if (anglesEl) {
    anglesEl.textContent = 'ELEV ' + Math.round(CANNON_CTRL.elevDeg) + '° · AZIM ' + (CANNON_CTRL.azDeg > 0 ? '+' : '') + Math.round(CANNON_CTRL.azDeg) + '°';
  }

  const btnAim = document.getElementById('cannon-aim-toggle');
  if (btnAim) {
    btnAim.style.display = showAim ? '' : 'none';
    btnAim.classList.toggle('on', CANNON_CTRL.aimMode);
  }

  const cannons = getCannonsRef?.();

  // Botão BB (Bombordo, lado esquerdo da tela / navio, lado 1)
  const btnPort = document.getElementById('cannon-fire-port');
  if (btnPort) {
    btnPort.style.display = showPort ? '' : 'none';

    if (showPort) {
      const st = cannons?.reload(1);
      if (st) {
        const bar = btnPort.querySelector('.cn-bar u') as HTMLElement | null;
        if (bar) {
          bar.style.width = `${Math.min(100, Math.max(0, st.progress * 100)).toFixed(1)}%`;
        }
        const stage = btnPort.querySelector('.cn-stage');
        if (stage) {
          stage.textContent = st.stage || '';
        }
        btnPort.classList.toggle('cd', !st.ready);
      }
    }
  }

  // Botão EB (Estibordo, lado direito da tela / navio, lado -1)
  const btnStar = document.getElementById('cannon-fire-star');
  if (btnStar) {
    btnStar.style.display = showStar ? '' : 'none';

    if (showStar) {
      const st = cannons?.reload(-1);
      if (st) {
        const bar = btnStar.querySelector('.cn-bar u') as HTMLElement | null;
        if (bar) {
          bar.style.width = `${Math.min(100, Math.max(0, st.progress * 100)).toFixed(1)}%`;
        }
        const stage = btnStar.querySelector('.cn-stage');
        if (stage) {
          stage.textContent = st.stage || '';
        }
        btnStar.classList.toggle('cd', !st.ready);
      }
    }
  }
}

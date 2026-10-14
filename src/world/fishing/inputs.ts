import { cameraState, GAME } from '../../core/state';
import type { FishingSystem } from './FishingSystem';

export function setupInputs(sys: FishingSystem): void {
  const look = (e: MouseEvent | PointerEvent) => {
    if (document.pointerLockElement) {
      sys.mx = Math.max(-1, Math.min(1, sys.mx + (e.movementX || 0) * 0.005));
      sys.my = Math.max(-1, Math.min(1, sys.my + (e.movementY || 0) * 0.005));
    } else {
      sys.mx = (e.clientX / window.innerWidth) * 2 - 1;
      sys.my = (e.clientY / window.innerHeight) * 2 - 1;
    }
  };

  window.addEventListener('pointermove', look);

  if (sys.ui.btnAction) {
    const onActionDown = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      if (!sys.equipped || GAME.state !== 'PLAY' || !cameraState.fpv) return;

      if (sys.state === 'catch') {
        sys.collectFish();
        return;
      }
      if (sys.state === 'escape') {
        return;
      }
      sys.hold = sys.pressed = 1;
      if (sys.ui.btnAction) sys.ui.btnAction.classList.add('active');
    };

    const onActionUp = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      sys.hold = 0;
      if (sys.ui.btnAction) {
        sys.ui.btnAction.classList.remove('active');
      }
    };

    sys.ui.btnAction.addEventListener('pointerdown', onActionDown);
    sys.ui.btnAction.addEventListener('pointerup', onActionUp);
    sys.ui.btnAction.addEventListener('pointercancel', onActionUp);
    sys.ui.btnAction.addEventListener('pointerleave', onActionUp);
  }

  if (sys.ui.btnLeft) {
    const onLeftDown = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      sys.btnLeftHold = true;
      sys.mx = -1.0;
      if (sys.ui.btnLeft) sys.ui.btnLeft.classList.add('active');
    };
    const onLeftUp = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      sys.btnLeftHold = false;
      if (sys.ui.btnLeft) sys.ui.btnLeft.classList.remove('active');
    };
    sys.ui.btnLeft.addEventListener('pointerdown', onLeftDown);
    sys.ui.btnLeft.addEventListener('pointerup', onLeftUp);
    sys.ui.btnLeft.addEventListener('pointercancel', onLeftUp);
    sys.ui.btnLeft.addEventListener('pointerleave', onLeftUp);
  }

  if (sys.ui.btnRight) {
    const onRightDown = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      sys.btnRightHold = true;
      sys.mx = 1.0;
      if (sys.ui.btnRight) sys.ui.btnRight.classList.add('active');
    };
    const onRightUp = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      sys.btnRightHold = false;
      if (sys.ui.btnRight) sys.ui.btnRight.classList.remove('active');
    };
    sys.ui.btnRight.addEventListener('pointerdown', onRightDown);
    sys.ui.btnRight.addEventListener('pointerup', onRightUp);
    sys.ui.btnRight.addEventListener('pointercancel', onRightUp);
    sys.ui.btnRight.addEventListener('pointerleave', onRightUp);
  }

  window.addEventListener('pointerdown', e => {
    if (!sys.equipped || GAME.state !== 'PLAY' || !cameraState.fpv) return;
    if (e.pointerType !== 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target && (target.closest('#fishing-btn-action') || target.closest('.fishing-action-btn') || target.closest('#fishing-sel') || target.closest('#settings-modal') || target.closest('#controls-modal') || target.closest('#radial-orders-overlay') || target.closest('.modal-overlay'))) return;
    if (sys.state === 'catch') {
      sys.collectFish();
      return;
    }
    if (sys.state === 'escape') return;
    look(e);
    sys.hold = sys.pressed = 1;
  });

  window.addEventListener('pointerup', () => {
    sys.hold = 0;
  });
  window.addEventListener('pointercancel', () => {
    sys.hold = 0;
  });
  window.addEventListener('blur', () => {
    sys.hold = 0;
  });

  window.addEventListener('keydown', e => {
    if (GAME.state !== 'PLAY' || !cameraState.fpv) return;
    if ((e.target as HTMLElement).tagName === 'INPUT') return;

    if (e.code === 'KeyF') {
      e.preventDefault();
      sys.toggleFishing();
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      sys.equipRod(+e.key);
      return;
    }

    if (e.code === 'Space' && sys.equipped) {
      e.preventDefault();
      if (sys.state === 'catch') {
        sys.collectFish();
        return;
      }
      if (sys.state === 'escape') return;
      if (!e.repeat) sys.hold = sys.pressed = 1;
    }
  });

  window.addEventListener('keyup', e => {
    if (e.code === 'Space' && sys.equipped) {
      sys.hold = 0;
    }
  });
}

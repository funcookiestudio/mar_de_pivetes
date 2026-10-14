import { cameraState, GAME } from '../../core/state';
import { ListenerBag } from '../../core/listenerBag';
import type { FishingSystem } from './FishingSystem';

/** Liga os controles de pesca e devolve uma função que remove todos os listeners. */
export function setupInputs(sys: FishingSystem): () => void {
  const bag = new ListenerBag();
  const look = (e: MouseEvent | PointerEvent) => {
    if (document.pointerLockElement) {
      sys.mx = Math.max(-1, Math.min(1, sys.mx + (e.movementX || 0) * 0.005));
      sys.my = Math.max(-1, Math.min(1, sys.my + (e.movementY || 0) * 0.005));
    } else {
      sys.mx = (e.clientX / window.innerWidth) * 2 - 1;
      sys.my = (e.clientY / window.innerHeight) * 2 - 1;
    }
  };

  bag.on(window, 'pointermove', look);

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

    bag.on(sys.ui.btnAction, 'pointerdown', onActionDown);
    bag.on(sys.ui.btnAction, 'pointerup', onActionUp);
    bag.on(sys.ui.btnAction, 'pointercancel', onActionUp);
    bag.on(sys.ui.btnAction, 'pointerleave', onActionUp);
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
    bag.on(sys.ui.btnLeft, 'pointerdown', onLeftDown);
    bag.on(sys.ui.btnLeft, 'pointerup', onLeftUp);
    bag.on(sys.ui.btnLeft, 'pointercancel', onLeftUp);
    bag.on(sys.ui.btnLeft, 'pointerleave', onLeftUp);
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
    bag.on(sys.ui.btnRight, 'pointerdown', onRightDown);
    bag.on(sys.ui.btnRight, 'pointerup', onRightUp);
    bag.on(sys.ui.btnRight, 'pointercancel', onRightUp);
    bag.on(sys.ui.btnRight, 'pointerleave', onRightUp);
  }

  bag.on(window, 'pointerdown', e => {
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

  bag.on(window, 'pointerup', () => {
    sys.hold = 0;
  });
  bag.on(window, 'pointercancel', () => {
    sys.hold = 0;
  });
  bag.on(window, 'blur', () => {
    sys.hold = 0;
  });

  bag.on(window, 'keydown', e => {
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

  bag.on(window, 'keyup', e => {
    if (e.code === 'Space' && sys.equipped) {
      sys.hold = 0;
    }
  });

  return () => bag.dispose();
}

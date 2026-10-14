import { GAME } from '../../core/state';
import { radial } from './state';
import { registerRadialHelpers, showOrderToast } from './actions';
import { closeRadialMenu, openRadialMenu } from './menuView';
import { executeSelectedRadialAction, updateRadialSelectionByDirection } from './selection';

export function setupRadialMenu(helpers?: any): () => void {
  if (radial.activeRadialDispose) {
    radial.activeRadialDispose();
    radial.activeRadialDispose = null;
  }

  registerRadialHelpers(helpers);

  const triggerBtn = document.getElementById('btn-radial-orders');
  const triggerHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (radial.isOpen && radial.activeMenu === 'main') {
      closeRadialMenu();
    } else {
      openRadialMenu('main');
    }
  };
  if (triggerBtn) triggerBtn.addEventListener('click', triggerHandler);

  const invBtn = document.getElementById('btn-radial-inventory');
  const invHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (radial.isOpen && radial.activeMenu === 'inventory') {
      closeRadialMenu();
    } else {
      openRadialMenu('inventory');
    }
  };
  if (invBtn) invBtn.addEventListener('click', invHandler);

  const toastListener = ((e: CustomEvent) => {
    if (e && e.detail) showOrderToast(e.detail);
  }) as EventListener;
  window.addEventListener('spots-order-toast', toastListener);

  const keydownListener = (e: KeyboardEvent) => {
    if (e.code === 'KeyQ' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat && GAME.state === 'PLAY' && GAME.canControl) {
        if (!radial.isOpen) {
          radial.keySelectionStartTime = Date.now();
          openRadialMenu('main');
        } else {
          closeRadialMenu();
        }
      }
      return;
    }

    if (e.code === 'Tab' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat && GAME.state === 'PLAY' && GAME.canControl) {
        if (!radial.isOpen) {
          radial.keySelectionStartTime = Date.now();
          openRadialMenu('inventory');
        } else {
          closeRadialMenu();
        }
      }
      return;
    }

    if (!radial.isOpen) return;

    if (e.code === 'Escape') {
      e.stopPropagation();
      if (radial.activeMenu !== 'main') {
        openRadialMenu('main');
      } else {
        closeRadialMenu();
      }
      return;
    }

    let dx = 0, dy = 0;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') dy = -1;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') dy = 1;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') dx = -1;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') dx = 1;

    if (dx !== 0 || dy !== 0) {
      e.stopPropagation();
      updateRadialSelectionByDirection(dx, dy);
      return;
    }

    if (e.code === 'Enter' || e.code === 'Space') {
      e.stopPropagation();
      executeSelectedRadialAction();
    }
  };
  window.addEventListener('keydown', keydownListener);

  const keyupListener = (e: KeyboardEvent) => {
    if ((e.code === 'KeyQ' || e.code === 'Tab') && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      e.stopPropagation();
      if (radial.isOpen) {
        const elapsed = Date.now() - radial.keySelectionStartTime;
        if (elapsed > 250) {
          if (radial.activeMenu === 'main' || radial.activeMenu === 'inventory') {
            if (!executeSelectedRadialAction()) {
              closeRadialMenu();
            }
          }
        }
      }
    }
  };
  window.addEventListener('keyup', keyupListener);

  const dispose = () => {
    if (triggerBtn) triggerBtn.removeEventListener('click', triggerHandler);
    if (invBtn) invBtn.removeEventListener('click', invHandler);
    window.removeEventListener('spots-order-toast', toastListener);
    window.removeEventListener('keydown', keydownListener);
    window.removeEventListener('keyup', keyupListener);
  };

  radial.activeRadialDispose = dispose;
  return dispose;
}

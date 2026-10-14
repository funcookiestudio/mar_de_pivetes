import { GAME } from '../../core/state';
import { radial } from './state';
import { registerRadialHelpers, showOrderToast } from './actions';
import { TAU, getSubTabAngles, hasSubs, resolveStickSelection } from './geometry';
import { closeRadialMenu, openRadialMenu, renderRadialMenu } from './menuView';
import { MENUS } from './menus';
import { hideRightJoycon, showRightJoycon, updateNeedleVisual, updateRightJoyconKnob } from './needle';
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

  const hubTop = document.getElementById('radial-hub-top');
  const hubTopHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
    if (radial.activeMenu === 'main') {
      radial.activeMenu = 'submenus';
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      radial.selectedCenterActive = false;
      radial.selectedCenterHalf = null;
      renderRadialMenu();
    }
  };
  if (hubTop) hubTop.addEventListener('click', hubTopHandler);

  const hubBottom = document.getElementById('radial-hub-bottom');
  const hubBottomHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
    closeRadialMenu();
  };
  if (hubBottom) hubBottom.addEventListener('click', hubBottomHandler);

  const hubCenter = document.getElementById('radial-hub-center');
  const hubCenterHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
    const menu = MENUS[radial.activeMenu] || MENUS.main;
    if (menu.parent) {
      radial.activeMenu = menu.parent;
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      radial.discardConfirmIdx = -1;
      radial.selectedCenterActive = false;
      radial.selectedCenterHalf = null;
      renderRadialMenu();
    } else {
      closeRadialMenu();
    }
  };
  if (hubCenter) hubCenter.addEventListener('click', hubCenterHandler);

  const overlay = document.getElementById('radial-orders-overlay');
  const handlePointerAction = (clientX: number, clientY: number) => {
    const wheel = document.getElementById('radial-wheel');
    if (wheel) {
      const rect = wheel.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      updateRadialSelectionByDirection(clientX - centerX, clientY - centerY);
    }
  };

  const applyStickTouchSelection = () => {
    const menu = MENUS[radial.activeMenu] || MENUS.main;
    const items = typeof menu.items === 'function' ? menu.items() : menu.items;
    if (!items || !items.length) return;

    const res = resolveStickSelection(radial.rjoy.dx, radial.rjoy.dy, items, {
      index: radial.selectedIndex,
      sub: radial.selectedSubIndex,
      ring: radial.isSubRingActive
    });

    radial.isSubRingActive = res.ring;
    radial.selectedCenterActive = false;
    radial.selectedCenterHalf = null;

    if (res.index >= 0) {
      const activeItem = items[res.index];
      const step = TAU / items.length;
      if (res.sub >= 0 && hasSubs(activeItem)) {
        const subAngles = getSubTabAngles(res.index, items.length, activeItem);
        const subAng = subAngles[res.sub] ?? (res.index * step);
        const needleDeg = (subAng * 180) / Math.PI;
        updateNeedleVisual(needleDeg, 167, true);
      } else {
        const itemAng = res.index * step;
        const needleDeg = (itemAng * 180) / Math.PI;
        updateNeedleVisual(needleDeg, 124, true);
      }
    } else {
      updateNeedleVisual(0, 50, false);
    }

    if (res.index !== radial.selectedIndex || res.sub !== radial.selectedSubIndex) {
      radial.selectedIndex = res.index;
      radial.selectedSubIndex = res.sub;
      renderRadialMenu();
    }
  };

  const pointerDown = (e: PointerEvent) => {
    if (!radial.isOpen) return;
    radial.activePointerId = e.pointerId;
    try { overlay?.setPointerCapture(e.pointerId); } catch (_) {}
    showRightJoycon(e.clientX, e.clientY);
    if (e.pointerType === 'touch') {
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      radial.selectedCenterActive = false;
      radial.selectedCenterHalf = null;
      updateNeedleVisual(0, 50, false);
      renderRadialMenu();
    } else {
      handlePointerAction(e.clientX, e.clientY);
    }
  };

  const pointerMove = (e: PointerEvent) => {
    if (!radial.isOpen) return;
    if (e.pointerId === radial.activePointerId || (e.pointerType === 'mouse' && radial.activePointerId < 0)) {
      if (e.pointerType === 'touch') {
        if (radial.activePointerId >= 0) {
          updateRightJoyconKnob(e.clientX, e.clientY);
          applyStickTouchSelection();
        }
      } else {
        if (radial.activePointerId >= 0) {
          updateRightJoyconKnob(e.clientX, e.clientY);
        }
        handlePointerAction(e.clientX, e.clientY);
      }
    }
  };

  const pointerUp = (e: PointerEvent) => {
    if (!radial.isOpen) return;
    if (e.pointerId === radial.activePointerId) {
      try { overlay?.releasePointerCapture(e.pointerId); } catch (_) {}
      radial.activePointerId = -1;
      hideRightJoycon();
      radial.justExecutedOnRelease = Date.now();
      executeSelectedRadialAction();
    }
  };

  const pointerCancel = (e: PointerEvent) => {
    if (e.pointerId === radial.activePointerId) {
      try { overlay?.releasePointerCapture(e.pointerId); } catch (_) {}
      radial.activePointerId = -1;
      hideRightJoycon();
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      renderRadialMenu();
    }
  };

  const overlayClick = (e: MouseEvent) => {
    if (Date.now() - radial.justExecutedOnRelease < 400) {
      e.stopPropagation();
      return;
    }
    if (e.target === overlay) {
      closeRadialMenu();
    }
  };

  if (overlay) {
    overlay.addEventListener('pointerdown', pointerDown as EventListener);
    overlay.addEventListener('pointermove', pointerMove as EventListener);
    overlay.addEventListener('pointerup', pointerUp as EventListener);
    overlay.addEventListener('pointercancel', pointerCancel as EventListener);
    overlay.addEventListener('click', overlayClick as EventListener);
  }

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
    if (hubTop) hubTop.removeEventListener('click', hubTopHandler);
    if (hubBottom) hubBottom.removeEventListener('click', hubBottomHandler);
    if (hubCenter) hubCenter.removeEventListener('click', hubCenterHandler);
    if (overlay) {
      overlay.removeEventListener('pointerdown', pointerDown as EventListener);
      overlay.removeEventListener('pointermove', pointerMove as EventListener);
      overlay.removeEventListener('pointerup', pointerUp as EventListener);
      overlay.removeEventListener('pointercancel', pointerCancel as EventListener);
      overlay.removeEventListener('click', overlayClick as EventListener);
    }
    window.removeEventListener('spots-order-toast', toastListener);
    window.removeEventListener('keydown', keydownListener);
    window.removeEventListener('keyup', keyupListener);
  };

  radial.activeRadialDispose = dispose;
  return dispose;
}

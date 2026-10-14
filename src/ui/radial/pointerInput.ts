import { radial } from './state';
import { resolveStickSelection } from './geometry';
import { hideRightJoycon, showRightJoycon, updateRightJoyconKnob } from './joystick';
import { closeRadialMenu, renderRadialMenu } from './menuView';
import { MENUS } from './menus';
import { executeSelectedRadialAction, updateRadialSelectionByDirection } from './selection';

/** O mínimo que estes tratadores leem de um evento de ponteiro (serve ao evento nativo e ao do React). */
export interface RadialPointerEvent {
  pointerId: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  currentTarget: { setPointerCapture(id: number): void; releasePointerCapture(id: number): void };
}

export interface RadialClickEvent {
  target: unknown;
  currentTarget: unknown;
  stopPropagation(): void;
}

/** Seleciona pelo ângulo e pela distância do ponteiro em relação ao centro da roda. */
function selectFromPointer(clientX: number, clientY: number): void {
  const wheel = document.getElementById('radial-wheel');
  if (!wheel) return;
  const rect = wheel.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  updateRadialSelectionByDirection(clientX - centerX, clientY - centerY);
}

/** Seleciona pelo deslocamento do joystick virtual (toque). */
function selectFromStick(): void {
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

  if (res.index !== radial.selectedIndex || res.sub !== radial.selectedSubIndex) {
    radial.selectedIndex = res.index;
    radial.selectedSubIndex = res.sub;
    renderRadialMenu();
  }
}

export function radialPointerDown(e: RadialPointerEvent): void {
  if (!radial.isOpen) return;
  radial.activePointerId = e.pointerId;
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
  showRightJoycon(e.clientX, e.clientY);
  if (e.pointerType === 'touch') {
    radial.selectedIndex = -1;
    radial.selectedSubIndex = -1;
    radial.isSubRingActive = false;
    radial.selectedCenterActive = false;
    radial.selectedCenterHalf = null;
    renderRadialMenu();
  } else {
    selectFromPointer(e.clientX, e.clientY);
  }
}

export function radialPointerMove(e: RadialPointerEvent): void {
  if (!radial.isOpen) return;
  if (e.pointerId === radial.activePointerId || (e.pointerType === 'mouse' && radial.activePointerId < 0)) {
    if (e.pointerType === 'touch') {
      if (radial.activePointerId >= 0) {
        updateRightJoyconKnob(e.clientX, e.clientY);
        selectFromStick();
      }
    } else {
      if (radial.activePointerId >= 0) {
        updateRightJoyconKnob(e.clientX, e.clientY);
      }
      selectFromPointer(e.clientX, e.clientY);
    }
  }
}

export function radialPointerUp(e: RadialPointerEvent): void {
  if (!radial.isOpen) return;
  if (e.pointerId === radial.activePointerId) {
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
    radial.activePointerId = -1;
    hideRightJoycon();
    radial.justExecutedOnRelease = Date.now();
    executeSelectedRadialAction();
  }
}

export function radialPointerCancel(e: RadialPointerEvent): void {
  if (e.pointerId === radial.activePointerId) {
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
    radial.activePointerId = -1;
    hideRightJoycon();
    radial.selectedIndex = -1;
    radial.selectedSubIndex = -1;
    radial.isSubRingActive = false;
    renderRadialMenu();
  }
}

/** Clique no fundo do overlay (fora da roda) fecha o menu; logo depois de executar ao soltar, o clique é engolido. */
export function radialOverlayClick(e: RadialClickEvent): void {
  if (Date.now() - radial.justExecutedOnRelease < 400) {
    e.stopPropagation();
    return;
  }
  if (e.target === e.currentTarget) {
    closeRadialMenu();
  }
}

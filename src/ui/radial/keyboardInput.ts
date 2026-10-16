import { cameraState, GAME, playerState } from '../../core/state';
import { radial } from './state';
import { closeRadialMenu, openRadialMenu, toggleRadialMenu } from './menuView';
import { executeSelectedRadialAction, updateRadialSelectionByDirection } from './selection';

/** O mínimo que estes tratadores leem de um evento de teclado (serve ao evento nativo). */
export interface RadialKeyEvent {
  code: string;
  repeat: boolean;
  target: EventTarget | null;
  preventDefault(): void;
  stopPropagation(): void;
}

const tagOf = (e: RadialKeyEvent) => (e.target as HTMLElement | null)?.tagName;
const canAct = () => GAME.state === 'PLAY' && GAME.canControl;

/** Q abre o menu de ordens e Tab o inventário (segurar escolhe ao soltar); Esc volta ou fecha; WASD/setas e Enter escolhem. */
export function radialKeyDown(e: RadialKeyEvent): void {
  if ((e.code === 'KeyQ' || e.code === 'Tab') && tagOf(e) !== 'INPUT') {
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat && canAct()) {
      if (!radial.isOpen) {
        radial.keySelectionStartTime = Date.now();
        openRadialMenu(e.code === 'KeyQ' ? 'main' : 'inventory');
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
}

/** Soltar Q/Tab depois de mais de 250 ms executa a seleção (ou fecha, se não havia nenhuma). */
export function radialKeyUp(e: RadialKeyEvent): void {
  if ((e.code === 'KeyQ' || e.code === 'Tab') && tagOf(e) !== 'INPUT') {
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
}

/** C abre ou fecha o menu dos canhões (nadando em 1ª pessoa, C é mergulhar). */
export function cannonKeyDown(e: RadialKeyEvent): void {
  if (e.code !== 'KeyC') return;
  if (cameraState.fpv && playerState.m === 'swim') return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }
  if (!e.repeat && canAct()) {
    e.preventDefault();
    e.stopPropagation();
    toggleRadialMenu('cannons');
  }
}

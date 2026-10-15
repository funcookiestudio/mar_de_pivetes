import { cameraState, GAME } from '../../core/state';
import { ListenerBag } from '../../core/listenerBag';
import type { FishingSystem } from './FishingSystem';

/** Liga os controles de pesca e devolve uma função que remove todos os listeners. */
export function setupInputs(sys: FishingSystem): () => void {
  const bag = new ListenerBag();
  const look = (e: MouseEvent | PointerEvent) => {
    // No toque, a mira e a resistência da vara vêm só dos botões ◀ ▶: arrastar o analógico da câmera (ou qualquer
    // outro dedo) não pode mexer na vara.
    if ('pointerType' in e && e.pointerType !== 'mouse') return;
    if (document.pointerLockElement) {
      sys.mx = Math.max(-1, Math.min(1, sys.mx + (e.movementX || 0) * 0.005));
      sys.my = Math.max(-1, Math.min(1, sys.my + (e.movementY || 0) * 0.005));
    } else {
      sys.mx = (e.clientX / window.innerWidth) * 2 - 1;
      sys.my = (e.clientY / window.innerHeight) * 2 - 1;
    }
  };

  bag.on(window, 'pointermove', look);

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

  // Só o mouse segura pela janela; no toque quem segura e solta é o próprio botão de ação. Antes, levantar
  // qualquer dedo (por exemplo o do analógico) soltava o recolher que o outro dedo estava segurando.
  const release = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') sys.hold = 0;
  };
  bag.on(window, 'pointerup', release);
  bag.on(window, 'pointercancel', release);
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

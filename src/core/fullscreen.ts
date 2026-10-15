/**
 * Fullscreen controller to force fullscreen mode on any touch interaction.
 */

export function isFullscreen(): boolean {
  const doc = document as any;
  return Boolean(
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement
  );
}

/**
 * Trava a tela em paisagem (o jogo só é jogável assim). O Chrome do Android só aceita o bloqueio em tela cheia;
 * onde não houver suporte ou a trava for recusada, o aviso "Gire o aparelho" (RotateNotice) cobre o retrato.
 */
export function lockLandscape(): void {
  const orientation = (screen as any).orientation;
  if (!orientation || typeof orientation.lock !== 'function') return;
  try {
    const res = orientation.lock('landscape');
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch {
    // Sem suporte ou fora de tela cheia: o aviso de rotação cobre.
  }
}

let lastFullscreenAttempt = 0;
let hasAttemptedOrDeclined = false;

export function forceFullscreen(): Promise<void> | void {
  if (isFullscreen() || hasAttemptedOrDeclined) return;

  const now = Date.now();
  if (now - lastFullscreenAttempt < 5000) return; // Cooldown de 5 segundos
  lastFullscreenAttempt = now;

  const docEl = document.documentElement as any;
  const requestFn =
    docEl.requestFullscreen ||
    docEl.webkitRequestFullscreen ||
    docEl.webkitRequestFullScreen ||
    docEl.mozRequestFullScreen ||
    docEl.msRequestFullscreen;

  if (typeof requestFn === 'function') {
    try {
      const res = requestFn.call(docEl);
      if (res && typeof res.then === 'function') res.then(lockLandscape, () => {});
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          // Bloqueado por política de iframe ou rejeitado pelo usuário; evita insistir para não piscar a tela
          hasAttemptedOrDeclined = true;
        });
      }
      return res;
    } catch {
      hasAttemptedOrDeclined = true;
    }
  }
}

/**
 * Registra ouvinte seguro no primeiro toque móvel para tela cheia sem disparos repetitivos.
 */
export function initForceFullscreenOnTouch(): () => void {
  // Apenas em dispositivos de toque
  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  if (!isTouchDevice) {
    return () => {};
  }

  const handleInteraction = () => {
    if (!isFullscreen() && !hasAttemptedOrDeclined) {
      forceFullscreen();
    }
    lockLandscape();
  };

  const opts: AddEventListenerOptions = { capture: false, passive: true };
  window.addEventListener('touchend', handleInteraction, opts);

  return () => {
    window.removeEventListener('touchend', handleInteraction, opts);
  };
}

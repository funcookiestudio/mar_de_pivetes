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

export function forceFullscreen(): Promise<void> | void {
  if (isFullscreen()) return;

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
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          // Fallback or silently catch if blocked by browser policy/sandboxed iframe
        });
      }
      return res;
    } catch {
      // Ignore synchronous errors
    }
  }
}

/**
 * Attaches capturing touch listeners on window and document
 * to enforce fullscreen on any touch event anywhere on the screen.
 */
export function initForceFullscreenOnTouch(): () => void {
  const handleInteraction = (e: Event) => {
    forceFullscreen();
  };

  const opts: AddEventListenerOptions = { capture: true, passive: true };

  const events = ['touchstart', 'touchend', 'pointerdown', 'click'];
  
  events.forEach(eventName => {
    window.addEventListener(eventName, handleInteraction, opts);
    document.addEventListener(eventName, handleInteraction, opts);
  });

  return () => {
    events.forEach(eventName => {
      window.removeEventListener(eventName, handleInteraction, opts);
      document.removeEventListener(eventName, handleInteraction, opts);
    });
  };
}

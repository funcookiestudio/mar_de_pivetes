import { useEffect } from 'react';
import { cannonKeyDown, radialKeyDown, radialKeyUp } from '../ui/radial/keyboardInput';

/** Liga os atalhos do menu radial (Q, Tab, C, Esc, WASD/setas, Enter/Espaço) enquanto o componente está montado. */
export function useRadialKeyboard(): void {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      radialKeyDown(e);
      cannonKeyDown(e);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', radialKeyUp);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', radialKeyUp);
    };
  }, []);
}

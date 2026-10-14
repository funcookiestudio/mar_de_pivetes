import { useEffect, useState } from 'react';

/**
 * Lê o estado do jogo a cada quadro e só redesenha quando a leitura muda segundo `same`.
 * `read` devolve `null` quando a interface deve ficar escondida.
 */
export function useFrameSnapshot<T>(read: () => T | null, same: (a: T | null, b: T | null) => boolean): T | null {
  const [view, setView] = useState<T | null>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const next = read();
      setView((prev) => (same(prev, next) ? prev : next));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [read, same]);
  return view;
}

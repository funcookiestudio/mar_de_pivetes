import type { FishingSystem } from './FishingSystem';

export interface FishingHudView {
  /** Brigando com o peixe: aparecem as duas barras. */
  fight: boolean;
  /** Arrancada do peixe: deslocamento da faixa a partir do centro, em %. */
  pull: { left: number; width: number };
  /** Tensão da linha: largura da barra em % e cor; `hot` acima de 80% (a cor já avisa, não há número). */
  tension: { width: number; color: string; hot: boolean };
  /** `alert`: destaque vermelho (mordida, ou peixe arrancando com o botão segurado). */
  action: { icon: string; label: string; bite: boolean; alert: boolean; held: boolean };
  left: { visible: boolean; pulse: boolean; held: boolean };
  right: { visible: boolean; pulse: boolean; held: boolean };
}

const STAGES: Record<string, { icon: string; label: string }> = {
  charge: { icon: '⚡', label: 'FORÇA' },
  wait: { icon: '🌊', label: 'AGUARDE' },
  approach: { icon: '👀', label: 'ATENTO' },
  bite_pause: { icon: '👀', label: 'ATENTO' },
  bite: { icon: '❗', label: 'FISGAR!' },
  suspicious: { icon: '?', label: 'DESCONFIADO' },
  escape: { icon: '💨', label: 'FUGIU' },
  reel: { icon: '🔄', label: 'RECOLHER' },
  catch: { icon: '⭐', label: 'COLETAR' },
  default: { icon: '🎣', label: 'LANÇAR' },
};

const RUN_STAGE = { icon: '✋', label: 'SOLTE!' };

const isTouch = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;

/** O que o HUD da pesca deve mostrar agora; `null` quando a vara não está equipada. */
export function readFishingHud(sys: FishingSystem): FishingHudView | null {
  if (!sys.equipped) return null;

  const fight = !!(sys.state === 'reel' && sys.fish);
  const running = fight && sys.fish.ph === 2;
  const fd = running ? sys.fish.fd || 0 : 0;

  let pull = { left: 50, width: 0 };
  if (running && fd !== 0) {
    const half = Math.min(1, Math.abs(fd) * 0.9 + 0.1) * 50;
    pull = fd < 0 ? { left: 50 - half, width: half } : { left: 50, width: half };
  }

  const hot = sys.tension > 0.8;
  // Na arrancada, segurar não recolhe (só estica a linha): o botão pede para soltar.
  const stage = running ? RUN_STAGE : STAGES[sys.state] || STAGES.default;
  const touch = isTouch();
  const showLeft = touch && running && fd === 1;
  const showRight = touch && running && fd === -1;

  return {
    fight,
    pull,
    tension: {
      width: sys.tension * 100,
      color: hot ? '#e0553a' : 'linear-gradient(#ffd86e 0 50%, #e0a02a 50%)',
      hot,
    },
    action: { ...stage, bite: sys.state === 'bite', alert: sys.state === 'bite' || (running && !!sys.hold), held: sys.btnActionHold },
    left: { visible: showLeft, pulse: showLeft && !sys.btnLeftHold, held: sys.btnLeftHold },
    right: { visible: showRight, pulse: showRight && !sys.btnRightHold, held: sys.btnRightHold },
  };
}

export function sameFishingHud(a: FishingHudView | null, b: FishingHudView | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.fight === b.fight &&
    a.pull.left === b.pull.left &&
    a.pull.width === b.pull.width &&
    a.tension.width === b.tension.width &&
    a.tension.color === b.tension.color &&
    a.tension.hot === b.tension.hot &&
    a.action.icon === b.action.icon &&
    a.action.label === b.action.label &&
    a.action.bite === b.action.bite &&
    a.action.alert === b.action.alert &&
    a.action.held === b.action.held &&
    a.left.visible === b.left.visible &&
    a.left.pulse === b.left.pulse &&
    a.left.held === b.left.held &&
    a.right.visible === b.right.visible &&
    a.right.pulse === b.right.pulse &&
    a.right.held === b.right.held
  );
}

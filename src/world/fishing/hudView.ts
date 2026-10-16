import type { FishingSystem } from './FishingSystem';
import { clamp } from '../../core/math';
import { resistDirection } from './rods';

export interface FishingHudView {
  /** Brigando com o peixe: aparecem as duas barras. */
  fight: boolean;
  /** Tensão da linha: largura da barra em % e cor; `hot` acima de 80% (a cor já avisa, não há número). */
  tension: { width: number; color: string; hot: boolean };
  /** `alert`: destaque vermelho (mordida, ou peixe arrancando com o botão segurado). */
  action: { icon: string; label: string; bite: boolean; alert: boolean; held: boolean };
  stick: FightStickView;
}

/**
 * Analógico da briga (substitui os botões ◀ ▶). Vetores em unidades do raio, x para a direita e y para baixo.
 * `knob`: onde o botão central aparece = puxão do peixe + o que o jogador faz; `need`: para onde puxar.
 */
export interface FightStickView {
  visible: boolean;
  /** Toque: a metade esquerda da tela vira a área do analógico (no computador é só indicador; o mouse puxa). */
  interactive: boolean;
  running: boolean;
  knobX: number;
  knobY: number;
  needX: number;
  needY: number;
  /** Resistindo bem (a borda fica verde). */
  ok: boolean;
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
  const [needX, needY] = running ? resistDirection(sys.fish.fd || 0) : [0, 0];
  // Na arrancada o peixe arrasta o botão para o lado da fuga, mais forte com o peixe descansado.
  const force = running ? 0.45 + 0.5 * clamp(sys.fish.sta ?? 1, 0, 1) : 0;
  const q = (v: number) => Math.round(clamp(v, -1, 1) * 20) / 20;

  const hot = sys.tension > 0.8;
  // Na arrancada, segurar não recolhe (só estica a linha): o botão pede para soltar.
  const stage = running ? RUN_STAGE : STAGES[sys.state] || STAGES.default;
  const touch = isTouch();

  return {
    fight,
    tension: {
      width: sys.tension * 100,
      color: hot ? '#e0553a' : 'linear-gradient(#ffd86e 0 50%, #e0a02a 50%)',
      hot,
    },
    action: { ...stage, bite: sys.state === 'bite', alert: sys.state === 'bite' || (running && !!sys.hold), held: sys.btnActionHold },
    stick: {
      visible: fight,
      interactive: fight && touch,
      running,
      knobX: q(-needX * force + sys.mx),
      knobY: q(-needY * force + sys.my),
      needX,
      needY,
      ok: running && sys.counterControl > 0.25,
    },
  };
}

export function sameFishingHud(a: FishingHudView | null, b: FishingHudView | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.fight === b.fight &&
    a.tension.width === b.tension.width &&
    a.tension.color === b.tension.color &&
    a.tension.hot === b.tension.hot &&
    a.action.icon === b.action.icon &&
    a.action.label === b.action.label &&
    a.action.bite === b.action.bite &&
    a.action.alert === b.action.alert &&
    a.action.held === b.action.held &&
    a.stick.visible === b.stick.visible &&
    a.stick.interactive === b.stick.interactive &&
    a.stick.running === b.stick.running &&
    a.stick.knobX === b.stick.knobX &&
    a.stick.knobY === b.stick.knobY &&
    a.stick.needX === b.stick.needX &&
    a.stick.needY === b.stick.needY &&
    a.stick.ok === b.stick.ok
  );
}

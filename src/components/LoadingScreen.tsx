import { useEffect, useMemo, useState } from 'react';
import type { LoadingState } from '../ocean/warmupProgress';
import { tipAt, tipsFor } from '../ui/loadingTips';

/** Tempo (ms) de cada dica na tela. */
const TIP_MS = 6000;

function isTouchScreen(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/** Timão que gira devagar (só SVG e CSS: nada para baixar). */
function HelmWheel() {
  const spokes = Array.from({ length: 8 }, (_, i) => i * 45);
  return (
    <svg className="ls-wheel" viewBox="-50 -50 100 100" aria-hidden="true">
      {spokes.map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <rect x="-3" y="-47" width="6" height="16" rx="3" fill="#8f5830" stroke="#231009" strokeWidth="2.5" />
          <rect x="-2" y="-32" width="4" height="22" fill="#b2703c" stroke="#231009" strokeWidth="2" />
        </g>
      ))}
      <circle r="27" fill="none" stroke="#231009" strokeWidth="11" />
      <circle r="27" fill="none" stroke="#b2703c" strokeWidth="6" />
      <circle r="11" fill="#ffc247" stroke="#231009" strokeWidth="3" />
      <circle r="4" fill="#e09a1c" stroke="#231009" strokeWidth="2" />
    </svg>
  );
}

/** Duas faixas de onda; o desenho se repete na metade, então andar meia largura fecha o ciclo. */
function Waves() {
  const wave = (y: number, amp: number) => {
    let d = `M0 ${y}`;
    for (let x = 0; x < 1600; x += 100) d += ` q25 ${-amp} 50 0 t50 0`;
    return `${d} V120 H0 Z`;
  };
  return (
    <svg className="ls-waves" viewBox="0 0 1600 120" preserveAspectRatio="none" aria-hidden="true">
      <path d={wave(30, 22)} />
      <path d={wave(62, 16)} />
    </svg>
  );
}

/**
 * Tela de carregamento: título, timão, barra com o progresso medido da pré-compilação (`warmupProgress.ts`) e dicas
 * de jogo que se revezam. Também volta depois de trocar o renderizador (antialiasing).
 */
export function LoadingScreen({ state }: { state: LoadingState }) {
  const tips = useMemo(() => tipsFor(isTouchScreen()), []);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * tips.length));
  useEffect(() => {
    const id = setInterval(() => setTip((t) => t + 1), TIP_MS);
    return () => clearInterval(id);
  }, []);
  const pct = Math.round(Math.min(1, Math.max(0, state.frac)) * 100);

  return (
    <div id="loading-screen" data-loading data-stage={state.stage}>
      <Waves />
      <div className="ls-box">
        <div className="ls-head">
          <HelmWheel />
          <h1 className="ls-title">Mar de Pivetes</h1>
        </div>
        <div
          className="ls-bar"
          role="progressbar"
          aria-label="Carregando"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <u style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <div className="ls-status" aria-live="polite">
          <span>{state.label}</span>
          <span>
            {state.detail ? `${state.detail} · ` : ''}
            {pct}%
          </span>
        </div>
        <div className="pn ls-tip">
          <b>Dica</b>
          <p key={tip}>{tipAt(tips, tip)}</p>
        </div>
      </div>
    </div>
  );
}

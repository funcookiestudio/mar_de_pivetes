import { useEffect, useRef, useState } from 'react';
import { canJoinFaction, cleanPlayerName, DEFAULT_NAMES, FACTION_LABEL, PLAYER_NAME_MAX, type Faction, type FactionCounts } from '../net/faction';

export interface StartScreenProps {
  name: string;
  faction: Faction | null;
  /** Jogadores de cada lado agora (null enquanto não se sabe). */
  counts: FactionCounts | null;
  /** Lado que a sala acabou de recusar (cheio), ou null. */
  fullSide: Faction | null;
  /** A sala recusou por versão ou tamanho de mundo diferentes: mensagem clara (ou null). */
  error?: string | null;
  connecting: boolean;
  /** Conectando há tempo demais: oferece jogar sem conexão. */
  slow: boolean;
  onSail: (name: string, faction: Faction) => void;
  onOffline: () => void;
}

const SUB: Record<Faction, string> = { pirata: 'Nasce no píer do posto pirata', marinha: 'Nasce no cais do forte da Marinha' };

function PirateFlag() {
  return (
    <svg viewBox="0 0 72 52" className="ss-flag" aria-hidden="true">
      <rect x="6" y="4" width="62" height="42" rx="2" fill="#17171b" stroke="#231009" strokeWidth="3" />
      <rect x="2" y="2" width="4" height="50" fill="#8f5830" stroke="#231009" strokeWidth="1.5" />
      <g stroke="#f1ece0" strokeWidth="4.5" strokeLinecap="round">
        <line x1="24" y1="17" x2="50" y2="39" />
        <line x1="50" y1="17" x2="24" y2="39" />
      </g>
      <circle cx="37" cy="22" r="9" fill="#f1ece0" />
      <rect x="32" y="28" width="10" height="6" rx="1.5" fill="#f1ece0" />
      <circle cx="33.5" cy="22" r="2.4" fill="#17171b" />
      <circle cx="40.5" cy="22" r="2.4" fill="#17171b" />
    </svg>
  );
}

function NavyFlag() {
  return (
    <svg viewBox="0 0 72 52" className="ss-flag" aria-hidden="true">
      <rect x="6" y="4" width="62" height="42" rx="2" fill="#1f3f8f" stroke="#231009" strokeWidth="3" />
      <rect x="2" y="2" width="4" height="50" fill="#8f5830" stroke="#231009" strokeWidth="1.5" />
      <rect x="6" y="21" width="62" height="8" fill="#f4f4f0" />
      <rect x="33" y="4" width="8" height="42" fill="#f4f4f0" />
      <circle cx="37" cy="25" r="8" fill="#ffc247" stroke="#231009" strokeWidth="2" />
      <path d="M37 19.5v11M33.5 22h7M32.5 27.5q4.5 4 9 0" fill="none" stroke="#231009" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Tela de início do multiplayer (só quando há servidor): nome, lado (Pirata ou Marinha) e "Zarpar". A conexão só abre
 * depois de zarpar; antes, os cartões mostram quantos há em cada lado (pergunta leve, sem entrar na sala).
 */
export function StartScreen(p: StartScreenProps) {
  const [name, setName] = useState(p.name);
  const [faction, setFaction] = useState<Faction | null>(p.faction);
  const root = useRef<HTMLDivElement>(null);

  // Teclas digitadas aqui não chegam ao jogo (WASD no campo do nome não anda com o personagem)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener('keydown', stop);
    el.addEventListener('keyup', stop);
    return () => {
      el.removeEventListener('keydown', stop);
      el.removeEventListener('keyup', stop);
    };
  }, []);

  const len = [...name.replace(/\s+/gu, ' ').trim()].length;
  const sideFull = (f: Faction) => (p.counts ? !canJoinFaction(p.counts, f) : false);
  const blocked = !faction || p.connecting || sideFull(faction);
  const sail = () => {
    if (!faction || blocked) return;
    p.onSail(cleanPlayerName(name, faction), faction);
  };

  return (
    <div id="start-screen" ref={root} data-start-screen>
      <form
        className="ss-box"
        onSubmit={(e) => {
          e.preventDefault();
          sail();
        }}
      >
        <h1 className="ss-title">Mar de Pivetes</h1>
        <label className="ss-name">
          <span>Seu nome</span>
          <input
            value={name}
            maxLength={PLAYER_NAME_MAX}
            placeholder={DEFAULT_NAMES[faction ?? 'pirata']}
            onChange={(e) => setName(e.target.value)}
            autoComplete="nickname"
            spellCheck={false}
            enterKeyHint="go"
          />
          <small aria-live="polite">
            {len}/{PLAYER_NAME_MAX}
          </small>
        </label>
        <div className="ss-cards" role="radiogroup" aria-label="Escolha o lado">
          {(['pirata', 'marinha'] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={faction === f}
              className={`ss-card ss-${f}${faction === f ? ' on' : ''}${sideFull(f) ? ' full' : ''}`}
              onClick={() => setFaction(f)}
            >
              {f === 'pirata' ? <PirateFlag /> : <NavyFlag />}
              <b>{FACTION_LABEL[f]}</b>
              <em>{SUB[f]}</em>
              <span className="ss-count">{p.counts ? `${p.counts[f]} no mar${sideFull(f) ? ' · cheio' : ''}` : ' '}</span>
            </button>
          ))}
        </div>
        <p className="ss-msg" role="alert">
          {p.error ? p.error : (faction && (p.fullSide === faction || sideFull(faction))) ? 'Lado cheio — escolha o outro ou aguarde' : !faction ? 'Escolha um lado' : ' '}
        </p>
        <div className="ss-actions">
          <button type="submit" className="ss-sail" disabled={blocked}>
            {p.connecting ? 'Conectando…' : 'Zarpar'}
          </button>
          {p.slow && (
            <button type="button" className="ss-offline" onClick={p.onOffline}>
              Jogar sozinho
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

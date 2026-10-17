import React, { useEffect, useState } from 'react';
import { resetTuning, setTuning, subscribeTuning, TUNE_DEFS, TUNING, tuningChanges } from '../core/tuning';

const GROUPS = Array.from(new Set(TUNE_DEFS.map((d) => d.group)));

const css: Record<string, React.CSSProperties> = {
  panel: { position: 'fixed', top: 8, right: 8, bottom: 8, width: 'min(340px, calc(100vw - 16px))', zIndex: 9999, background: 'rgba(12,16,24,0.92)', color: '#e8eef6', font: '12px/1.3 system-ui, sans-serif', borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', display: 'flex', flexDirection: 'column', pointerEvents: 'auto' },
  head: { display: 'flex', gap: 6, alignItems: 'center', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.12)' },
  body: { overflowY: 'auto', padding: '4px 10px 10px', flex: 1 },
  group: { margin: '12px 0 4px', fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', fontSize: 11, color: '#9fc4ff' },
  row: { display: 'grid', gridTemplateColumns: '1fr 70px', gap: '2px 8px', alignItems: 'center', marginBottom: 6 },
  btn: { background: 'rgba(255,255,255,0.12)', color: 'inherit', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 6, padding: '4px 8px', cursor: 'pointer', font: 'inherit' },
  num: { width: '100%', background: 'rgba(0,0,0,0.4)', color: 'inherit', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 4, padding: '2px 4px', font: 'inherit' },
  out: { width: '100%', height: 70, background: 'rgba(0,0,0,0.45)', color: '#bfe3c2', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 6, font: '11px ui-monospace, monospace', padding: 6, resize: 'none' },
};

/** Painel de debug (F4): sliders de velocidade, pulo, balanço e brilho do mar; "Copiar" leva só o que mudou. */
export const TuningPanel: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => subscribeTuning(() => force((n) => n + 1)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F4') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Abre com o mouse livre: o jogo prende o ponteiro na primeira pessoa
  useEffect(() => {
    if (open && document.pointerLockElement) document.exitPointerLock();
  }, [open]);

  const changes = JSON.stringify(tuningChanges(), null, 1);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(changes);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // sem permissão: o texto abaixo pode ser selecionado e copiado à mão
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title="Painel de ajustes (F4)" style={{ position: 'fixed', left: 8, bottom: 'max(8px, var(--sa-bottom, 0px))', zIndex: 9998, ...css.btn, opacity: 0.55, padding: '2px 8px' }}>
        Ajustes F4
      </button>
    );
  }

  // Teclas digitadas no painel não podem mover o jogador (setas, WASD) nem disparar atalhos
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div style={css.panel} onKeyDown={stop} onKeyUp={stop} onPointerDown={stop} data-testid="tuning-panel">
      <div style={css.head}>
        <strong style={{ flex: 1 }}>Ajustes (F4)</strong>
        <button type="button" style={css.btn} onClick={copy}>{copied ? 'Copiado!' : 'Copiar'}</button>
        <button type="button" style={css.btn} onClick={resetTuning}>Padrão</button>
        <button type="button" style={css.btn} onClick={() => setOpen(false)}>Fechar</button>
      </div>
      <div style={css.body}>
        {GROUPS.map((g) => (
          <div key={g}>
            <div style={css.group}>{g}</div>
            {TUNE_DEFS.filter((d) => d.group === g).map((d) => {
              const v = TUNING[d.key];
              const changed = Math.abs(v - d.def) > 1e-9;
              return (
                <div key={d.key} style={css.row}>
                  <label htmlFor={`tune-${d.key}`} style={{ color: changed ? '#ffd27a' : undefined }}>
                    {d.label} <span style={{ opacity: 0.55 }}>{d.unit} · padrão {d.def}</span>
                  </label>
                  <input id={`tune-${d.key}-n`} type="number" style={css.num} min={d.min} max={d.max} step={d.step} value={+v.toFixed(4)} onChange={(e) => setTuning(d.key, +e.target.value)} />
                  <input id={`tune-${d.key}`} type="range" style={{ gridColumn: '1 / -1' }} min={d.min} max={d.max} step={d.step} value={v} onChange={(e) => setTuning(d.key, +e.target.value)} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div style={{ padding: '0 10px 10px' }}>
        <div style={{ opacity: 0.6, margin: '6px 0 3px' }}>O que você mudou (cole na conversa):</div>
        <textarea readOnly style={css.out} value={changes} onFocus={(e) => e.currentTarget.select()} />
      </div>
    </div>
  );
};

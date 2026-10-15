/**
 * Aviso para girar o aparelho: o jogo só é jogável em paisagem. Aparece só em telas de toque em retrato
 * (regra `#rotate-notice` em index.css), cobrindo o jogo; some sozinho ao girar.
 */
export function RotateNotice() {
  return (
    <div id="rotate-notice" role="alert">
      <div className="rn-phone" aria-hidden="true" />
      <p>Gire o aparelho</p>
      <small>Mar de Pivetes é jogado na horizontal</small>
    </div>
  );
}

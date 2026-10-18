/**
 * Dicas da tela de carregamento, tiradas dos controles do jogo. `touch` é o texto para tela de toque, quando muda.
 */
export interface LoadingTip {
  pc: string;
  /** Texto na tela de toque; `null` esconde a dica lá (atalho só de teclado). */
  touch?: string | null;
}

export const LOADING_TIPS: readonly LoadingTip[] = [
  { pc: 'V alterna entre o convés (1ª pessoa) e a câmera do navio.', touch: null },
  { pc: 'Na câmera do navio, Espaço baixa ou iça a âncora.', touch: 'Baixe ou ice a âncora pelas ordens do capitão.' },
  { pc: 'Q abre as ordens do capitão: âncora, velas e lanternas.', touch: 'O botão das ordens do capitão manda na âncora, nas velas e nas lanternas.' },
  { pc: 'Tab abre o inventário, com as ferramentas e as varas de pesca.', touch: 'O botão da mochila abre o inventário, com as ferramentas e as varas de pesca.' },
  { pc: 'C abre o menu dos canhões; Z dispara a bombordo e X a boreste.', touch: 'Os botões de canhão disparam a bombordo e a boreste.' },
  { pc: 'M liga a mira dos canhões na câmera do navio: veja onde a bala cai antes de atirar.', touch: null },
  { pc: 'Vento de través ou de alheta enche mais as velas que vento de proa.' },
  { pc: 'Velas a meio pano deixam o navio mais fácil de manobrar perto das ilhas.' },
  { pc: 'Pule do navio e nade até a praia; na água funda, C mergulha.', touch: 'Pule do navio e nade até a praia; na água funda dá para mergulhar.' },
  { pc: 'Shift corre em terra e nada mais rápido.', touch: 'Empurre o analógico até o fim para correr.' },
  { pc: 'Com a pá, R troca entre cavar e aterrar.', touch: 'Com a pá, o botão ao lado troca entre cavar e aterrar.' },
  { pc: 'A picareta quebra a pedra onde a pá não entra.' },
  { pc: 'A bomba abre crateras no terreno: cuidado com o próprio navio.' },
  { pc: 'F pega a vara de pesca no convés; Espaço lança e recolhe.', touch: 'Pegue a vara de pesca no inventário e toque para lançar e recolher.' },
  { pc: 'Cada peixe novo vai para o Bestiário.' },
  { pc: 'Ancorado e com madeira no porão, dá para consertar o casco.' },
  { pc: 'Encostado nas escadas do costado, E sobe a bordo.', touch: 'Encostado nas escadas do costado, toque em Interagir para subir.' },
  { pc: 'Online: nadando ao lado do navio de outro jogador, E sobe a bordo como tripulante.', touch: 'Online: nadando ao lado do navio de outro jogador, Interagir sobe a bordo como tripulante.' },
  { pc: 'Furtividade, nas ordens do capitão, apaga todas as lanternas do navio de uma vez.' }
];

/** Textos das dicas para o tipo de tela. */
export function tipsFor(touch: boolean): string[] {
  const out: string[] = [];
  for (const t of LOADING_TIPS) {
    if (!touch) out.push(t.pc);
    else if (t.touch !== null) out.push(t.touch ?? t.pc);
  }
  return out;
}

/** Dica `i` da lista (dá a volta nos dois sentidos). */
export function tipAt(tips: readonly string[], i: number): string {
  const n = tips.length;
  return n === 0 ? '' : tips[((Math.floor(i) % n) + n) % n];
}

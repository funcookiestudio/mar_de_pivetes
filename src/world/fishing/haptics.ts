/**
 * Vibração da pesca (celular). O navegador só liga/desliga o motor, sem intensidade: a "força" vem da duração de cada
 * pulso e do intervalo entre eles. Eventos tocam um padrão na hora; a briga e o recolher tocam pulsos repetidos.
 * Onde não há `navigator.vibrate` (computador, iPhone, prévia dentro de um iframe de outro site) nada acontece.
 */
export type VibePattern = number | readonly number[];

/** Padrões dos momentos da pesca, em ms (vibra, pausa, vibra...). */
export const VIBE = {
  /** Boia cai na água. */
  land: 18,
  /** Mordiscada: dois toquinhos, como a boia afundando aos trancos. */
  nibble: [22, 45, 22],
  /** Fisgou: tranco firme. */
  hook: 80,
  /** Começo de uma arrancada do peixe. */
  run: [55, 30, 25],
  /** Peixe saltou e caiu de volta na água. */
  jump: 45,
  /** Peixe escapou assustado. */
  escape: [35, 50, 35],
  /** Linha arrebentou. */
  snap: [150, 60, 150],
  /** Peixe erguido para fora d'água. */
  catch: [40, 40, 40, 40, 90],
  /** Peixe guardado na mochila. */
  collect: 25,
} as const;

const total = (p: VibePattern) => (Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p) / 1000;

export interface ReelFeel {
  /** O peixe está arrancando. */
  running: boolean;
  /** Jogador segurando o botão de recolher. */
  holding: boolean;
  /** Há peixe no anzol (sem peixe, só os cliques do recolher). */
  hooked: boolean;
  /** Força do peixe agora (0–1): cansado puxa menos. */
  force: number;
  /** Tensão da linha (0–1). */
  tension: number;
}

/** Agenda os pulsos para não atropelar um padrão de evento que ainda está tocando. */
export class FishingHaptics {
  private busyUntil = -Infinity;
  private nextPulse = -Infinity;

  constructor(private readonly out: (p: VibePattern) => void) {}

  /** Toca um padrão de evento agora. */
  event(p: VibePattern, now: number): void {
    this.out(p);
    this.busyUntil = now + total(p);
    this.nextPulse = this.busyUntil + 0.05;
  }

  /**
   * Pulsos contínuos da briga e do recolher, chamados a cada quadro:
   * - arrancada: pulsos fortes e rápidos, mais com o peixe descansado; segurando ali (o certo é soltar) ficam mais longos;
   * - linha quase arrebentando: zumbido rápido de alerta;
   * - recolhendo com peixe: cliques do recolher, mais espaçados com peixe pesado/tensão alta;
   * - recolhendo sem peixe: cliques leves.
   */
  reel(now: number, s: ReelFeel): void {
    if (now < this.nextPulse) return;
    let pulse = 0;
    let gap = 0;
    if (s.hooked && s.holding && s.tension > 0.88) {
      pulse = 40;
      gap = 0.09;
    } else if (s.hooked && s.running) {
      pulse = Math.round(16 + 26 * s.force + (s.holding ? 18 : 0));
      gap = 0.36 - 0.2 * s.force;
    } else if (s.holding) {
      pulse = s.hooked ? 10 : 6;
      gap = s.hooked ? 0.16 + 0.12 * s.tension : 0.22;
    }
    if (!pulse) return;
    this.out(pulse);
    this.nextPulse = now + pulse / 1000 + gap;
  }

  /** Esquece o agendamento (equipar/guardar a vara). */
  reset(): void {
    this.busyUntil = this.nextPulse = -Infinity;
  }

  get busy(): number {
    return this.busyUntil;
  }
}

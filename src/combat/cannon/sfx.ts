/**
 * sfx.ts — Efeitos sonoros sintéticos procedurais com Web Audio API.
 *
 * Gera ruídos sintetizados em tempo real sem arquivos de áudio externos:
 *  - 'boom': explosão de disparo com sub-grave ressonante e ruído filtrado.
 *  - 'hit': impacto de madeira estilhaçando / terra.
 *  - 'splash': ruído de água e borrifo suave.
 */

export type CannonSoundKind = 'boom' | 'hit' | 'splash';

let audioCtx: AudioContext | null = null;
let isMuted = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtxConstructor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtxConstructor) {
      audioCtx = new AudioCtxConstructor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Ativa ou desativa os efeitos sonoros dos canhões.
 */
export function setMuteCannonSFX(muted: boolean): void {
  isMuted = muted;
}

/**
 * Retorna o estado atual de silenciamento.
 */
export function isCannonSFXMuted(): boolean {
  return isMuted;
}

/**
 * Toca um efeito sonoro sintetizado em tempo real.
 * @param kind Tipo do efeito ('boom' | 'hit' | 'splash')
 * @param level Nível do canhão para modular o timbre grave da explosão
 */
export function playCannonSound(kind: CannonSoundKind, level = 0): void {
  if (isMuted) return;

  try {
    const ac = getAudioContext();
    if (!ac) return;

    const t = ac.currentTime;
    const sr = ac.sampleRate;
    const isBoom = kind === 'boom';
    const dur = isBoom ? 1.4 : 0.45;
    const sampleCount = Math.floor(sr * dur);
    const buf = ac.createBuffer(1, sampleCount, sr);
    const d = buf.getChannelData(0);
    const decayPower = isBoom ? 2.5 : 4;

    for (let i = 0; i < sampleCount; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, decayPower);
    }

    const source = ac.createBufferSource();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();

    source.buffer = buf;
    filter.type = 'lowpass';

    if (kind === 'boom') {
      filter.frequency.value = Math.max(100, 700 - (level || 0) * 100);
      gain.gain.value = 0.5 + (level || 0) * 0.12;
    } else if (kind === 'hit') {
      filter.frequency.value = 500;
      gain.gain.value = 0.3;
    } else {
      // splash
      filter.frequency.value = 1500;
      gain.gain.value = 0.3;
    }

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    source.start(t);

    // Adiciona oscilador senoidal sub-grave para o tiro de canhão
    if (isBoom) {
      const osc = ac.createOscillator();
      const oscGain = ac.createGain();
      const startFreq = Math.max(40, 110 - (level || 0) * 12);

      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.4);

      oscGain.gain.setValueAtTime(0.6, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

      osc.connect(oscGain);
      oscGain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    }
  } catch {
    // Silencia qualquer restrição de áudio do navegador
  }
}

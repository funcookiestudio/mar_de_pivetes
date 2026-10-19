import { DEBUG_FLAGS, trackAudioVoiceStart, trackAudioVoiceEnd } from '../../core/debugProfiler';

/**
 * sfx.ts — Efeitos sonoros sintéticos procedurais com Web Audio API.
 */

export type CannonSoundKind = 'boom' | 'hit' | 'splash';

let audioCtx: AudioContext | null = null;
let isMuted = false;
const noiseBufferMap = new Map<string, AudioBuffer>();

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

export function setMuteCannonSFX(muted: boolean): void {
  isMuted = muted;
}

export function isCannonSFXMuted(): boolean {
  return isMuted;
}

function getCachedNoiseBuffer(ac: AudioContext, kind: string, dur: number, decay: number): AudioBuffer {
  const key = `${kind}_${dur}_${decay}`;
  let buf = noiseBufferMap.get(key);
  if (!buf) {
    const sampleCount = Math.floor(ac.sampleRate * dur);
    buf = ac.createBuffer(1, sampleCount, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, decay);
    }
    noiseBufferMap.set(key, buf);
  }
  return buf;
}

export function playCannonSound(kind: CannonSoundKind, level = 0): void {
  if (isMuted || !DEBUG_FLAGS.audio) return;

  try {
    const ac = getAudioContext();
    if (!ac) return;

    const t = ac.currentTime;
    const isBoom = kind === 'boom';
    const dur = isBoom ? 1.4 : 0.45;
    const decayPower = isBoom ? 2.5 : 4;
    const buf = getCachedNoiseBuffer(ac, kind, dur, decayPower);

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
      filter.frequency.value = 1500;
      gain.gain.value = 0.3;
    }

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);

    trackAudioVoiceStart();
    source.onended = () => {
      try { source.disconnect(); filter.disconnect(); gain.disconnect(); } catch (_) {}
      trackAudioVoiceEnd();
    };

    source.start(t);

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

      trackAudioVoiceStart();
      osc.onended = () => {
        try { osc.disconnect(); oscGain.disconnect(); } catch (_) {}
        trackAudioVoiceEnd();
      };

      osc.start(t);
      osc.stop(t + 0.5);
    }
  } catch {
    // Silencia qualquer restrição de áudio do navegador
  }
}

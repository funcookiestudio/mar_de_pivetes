import { DEBUG_FLAGS, trackAudioVoiceStart, trackAudioVoiceEnd } from './debugProfiler';
import { playFootstep, type StepOptions, type StepSurface } from './footsteps';

/**
 * Módulo de áudio procedural e sintetizado para sons marítimos, carretel e pesca.
 */
class AudioManager {
  private ctx: AudioContext | null = null;
  private reelOsc: OscillatorNode | null = null;
  private reelGain: GainNode | null = null;
  private isReeling = false;
  private noiseBuffers = new Map<string, AudioBuffer>();

  // New ambient state
  private ambientEnabled = false;
  private ambientVolume = 0.5;
  private windOsc: OscillatorNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private oceanNoise: AudioBufferSourceNode | null = null;
  private oceanGain: GainNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;

  private initCtx(): AudioContext | null {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setAmbientVolume(vol: number): void {
    this.ambientVolume = Math.max(0, Math.min(1, vol));
    this.applyAmbientGain();
  }

  /** Vento e mar de fundo no volume escolhido, ou mudos com a chave "Áudio" do painel de FPS desligada. */
  public applyAmbientGain(): void {
    const k = DEBUG_FLAGS.audio ? this.ambientVolume : 0;
    if (this.windGain) this.windGain.gain.setTargetAtTime(k * 0.1, this.ctx?.currentTime || 0, 0.1);
    if (this.oceanGain) this.oceanGain.gain.setTargetAtTime(k * 0.15, this.ctx?.currentTime || 0, 0.1);
  }

  public toggleAmbient(enabled: boolean): void {
    this.ambientEnabled = enabled;
    if (enabled) {
      this.startAmbient();
    } else {
      this.stopAmbient();
    }
  }

  private startAmbient(): void {
    const ctx = this.initCtx();
    if (!ctx) return;
    
    // Wind (Filtered Oscillator)
    this.windOsc = ctx.createOscillator();
    this.windOsc.type = 'triangle';
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windGain = ctx.createGain();
    this.windGain.gain.setValueAtTime((DEBUG_FLAGS.audio ? this.ambientVolume : 0) * 0.1, ctx.currentTime);
    
    this.windOsc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(ctx.destination);
    this.windOsc.start();

    // Ocean (Filtered Noise)
    const buffer = this.getNoiseBuffer(ctx, 'ocean', 2, 1);
    this.oceanNoise = ctx.createBufferSource();
    this.oceanNoise.buffer = buffer;
    this.oceanNoise.loop = true;
    this.oceanFilter = ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanGain = ctx.createGain();
    this.oceanGain.gain.setValueAtTime((DEBUG_FLAGS.audio ? this.ambientVolume : 0) * 0.15, ctx.currentTime);
    
    this.oceanNoise.connect(this.oceanFilter);
    this.oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(ctx.destination);
    this.oceanNoise.start();
  }

  public updateAmbient(windSpeed: number, oceanIntensity: number): void {
    if (!this.ambientEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    
    // Update Wind
    if (this.windOsc && this.windFilter) {
      this.windOsc.frequency.setTargetAtTime(100 + windSpeed * 20, now, 0.2);
      this.windFilter.frequency.setTargetAtTime(200 + windSpeed * 50, now, 0.2);
      this.windFilter.Q.setTargetAtTime(1 + windSpeed * 0.5, now, 0.2);
    }
    
    // Update Ocean
    if (this.oceanFilter) {
      this.oceanFilter.frequency.setTargetAtTime(100 + oceanIntensity * 100, now, 0.2);
    }
  }

  private stopAmbient(): void {
    if (this.windOsc) { this.windOsc.stop(); this.windOsc.disconnect(); this.windOsc = null; }
    if (this.windGain) { this.windGain.disconnect(); this.windGain = null; }
    if (this.windFilter) { this.windFilter.disconnect(); this.windFilter = null; }
    if (this.oceanNoise) { this.oceanNoise.stop(); this.oceanNoise.disconnect(); this.oceanNoise = null; }
    if (this.oceanGain) { this.oceanGain.disconnect(); this.oceanGain = null; }
    if (this.oceanFilter) { this.oceanFilter.disconnect(); this.oceanFilter = null; }
  }

  private getNoiseBuffer(ctx: AudioContext, type: string, dur: number, decay: number): AudioBuffer {
    const key = `${type}_${dur}_${decay}`;
    let buf = this.noiseBuffers.get(key);
    if (!buf) {
      const sampleCount = Math.floor(ctx.sampleRate * dur);
      buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-decay * (i / sampleCount));
      }
      this.noiseBuffers.set(key, buf);
    }
    return buf;
  }

  public play(name: string, params: Record<string, any> = {}): void {
    if (!DEBUG_FLAGS.audio) return;
    const ctx = this.initCtx();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (name) {
      case 'plop':
      case 'bite': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.13);
        break;
      }

      case 'splash':
      case 'peixe_agua': {
        const k = params.k || 1.0;
        const dur = Math.min(0.6, 0.25 * k);
        const buffer = this.getNoiseBuffer(ctx, 'splash', dur, 4);

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(800 * k, now);
        filter.frequency.exponentialRampToValueAtTime(250, now + dur);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.4 * Math.min(1.5, k), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        noise.onended = () => {
          try { noise.disconnect(); filter.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        noise.start(now);
        break;
      }

      case 'linha_assobio':
      case 'cast_whistle': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(900, now);
        osc.frequency.exponentialRampToValueAtTime(350, now + 0.4);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.42);
        break;
      }

      case 'peixe_convez':
      case 'catch': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.setValueAtTime(390, now + 0.08);
        osc.frequency.setValueAtTime(520, now + 0.16);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.36);
        break;
      }

      case 'carretel_freada':
      case 'snap': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.18);
        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.2);
        break;
      }

      case 'click': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(800, now);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.04);
        break;
      }

      case 'dig':
      case 'fill': {
        const dur = 0.14;
        const buffer = this.getNoiseBuffer(ctx, 'dig', dur, 6);

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(450, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        noise.onended = () => {
          try { noise.disconnect(); filter.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        noise.start(now);
        break;
      }

      case 'boom': {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(95, now);
        osc.frequency.exponentialRampToValueAtTime(25, now + 0.45);
        oscGain.gain.setValueAtTime(0.5, now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(oscGain);
        oscGain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); oscGain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.52);

        const dur = 0.55;
        const buffer = this.getNoiseBuffer(ctx, 'boom', dur, 3);

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(320, now);
        filter.frequency.exponentialRampToValueAtTime(80, now + dur);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        noise.onended = () => {
          try { noise.disconnect(); filter.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        noise.start(now);
        break;
      }

      case 'anchor_drop': {
        for (let i = 0; i < 4; i++) {
          const tOffset = i * 0.08;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(140 + Math.random() * 40, now + tOffset);
          osc.frequency.exponentialRampToValueAtTime(50, now + tOffset + 0.07);
          gain.gain.setValueAtTime(0.28, now + tOffset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + tOffset + 0.07);
          osc.connect(gain);
          gain.connect(ctx.destination);

          trackAudioVoiceStart();
          osc.onended = () => {
            try { osc.disconnect(); gain.disconnect(); } catch (_) {}
            trackAudioVoiceEnd();
          };

          osc.start(now + tOffset);
          osc.stop(now + tOffset + 0.08);
        }

        const dur = 0.45;
        const buffer = this.getNoiseBuffer(ctx, 'anchor_drop', dur, 2);

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(650, now);
        filter.Q.setValueAtTime(3.0, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        noise.onended = () => {
          try { noise.disconnect(); filter.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        noise.start(now);
        break;
      }

      case 'anchor_raise': {
        for (let i = 0; i < 3; i++) {
          const tOffset = i * 0.12;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(380, now + tOffset);
          osc.frequency.exponentialRampToValueAtTime(120, now + tOffset + 0.04);
          gain.gain.setValueAtTime(0.22, now + tOffset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + tOffset + 0.05);
          osc.connect(gain);
          gain.connect(ctx.destination);

          trackAudioVoiceStart();
          osc.onended = () => {
            try { osc.disconnect(); gain.disconnect(); } catch (_) {}
            trackAudioVoiceEnd();
          };

          osc.start(now + tOffset);
          osc.stop(now + tOffset + 0.06);
        }
        break;
      }

      case 'anchor_set': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(80, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.connect(gain);
        gain.connect(ctx.destination);

        trackAudioVoiceStart();
        osc.onended = () => {
          try { osc.disconnect(); gain.disconnect(); } catch (_) {}
          trackAudioVoiceEnd();
        };

        osc.start(now);
        osc.stop(now + 0.4);
        break;
      }
    }
  }

  /** Passo (ou aterrissagem) numa superfície: areia, grama, terra, pedra, água ou madeira. */
  public footstep(surface: StepSurface, opts: StepOptions = {}): void {
    if (!DEBUG_FLAGS.audio) return;
    const ctx = this.initCtx();
    if (ctx) playFootstep(ctx, surface, opts);
  }

  public reelStart(initialCps = 30): void {
    if (!DEBUG_FLAGS.audio) return;
    const ctx = this.initCtx();
    if (!ctx) return;
    if (this.isReeling) return;

    this.isReeling = true;
    this.reelOsc = ctx.createOscillator();
    this.reelGain = ctx.createGain();

    this.reelOsc.type = 'sawtooth';
    this.reelOsc.frequency.setValueAtTime(Math.max(40, initialCps * 6), ctx.currentTime);
    this.reelGain.gain.setValueAtTime(0.06, ctx.currentTime);

    this.reelOsc.connect(this.reelGain);
    this.reelGain.connect(ctx.destination);
    trackAudioVoiceStart();
    this.reelOsc.start();
  }

  public reelSpeed(cps: number): void {
    if (!this.reelOsc || !this.ctx || !this.isReeling) return;
    if (cps <= 0) {
      if (this.reelGain) this.reelGain.gain.setValueAtTime(0, this.ctx.currentTime);
      return;
    }
    const freq = Math.max(40, cps * 7);
    this.reelOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.05);
    if (this.reelGain) {
      this.reelGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 0.05);
    }
  }

  public reelStop(immediate = false): void {
    if (!this.isReeling) return;
    this.isReeling = false;

    if (this.reelOsc && this.reelGain && this.ctx) {
      const now = this.ctx.currentTime;
      if (immediate) {
        this.reelGain.gain.setValueAtTime(0, now);
        try { this.reelOsc.stop(); } catch (_) {}
      } else {
        this.reelGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        try { this.reelOsc.stop(now + 0.12); } catch (_) {}
      }
      try { this.reelOsc.disconnect(); this.reelGain.disconnect(); } catch (_) {}
      trackAudioVoiceEnd();
    }
    this.reelOsc = null;
    this.reelGain = null;
  }

  /** Para o carretel e fecha o AudioContext. Pode ser chamado mais de uma vez. */
  public dispose(): void {
    this.reelStop(false);
    this.noiseBuffers.clear();
    const ctx = this.ctx;
    this.ctx = null;
    ctx?.close().catch(() => {});
  }
}

/** Instância atual (ligação viva do ES; troca depois de `recreateAudio()`). */
export let Audio = new AudioManager();

/** Fecha o contexto de áudio atual e cria um gerenciador novo. */
export function recreateAudio(): AudioManager {
  Audio.dispose();
  Audio = new AudioManager();
  return Audio;
}

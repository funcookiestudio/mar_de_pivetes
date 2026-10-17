import { trackAudioVoiceEnd, trackAudioVoiceStart } from './debugProfiler';
import { renderFootstep, STEP_SURFACES, STEP_VARIANTS, type StepSurface } from './footstepSynth';
import { GROUND } from '../world/islands/palette';
import type { Soil } from '../world/terrain/tools/toolRules';

export { STEP_SURFACES, type StepSurface };

/** O que se sabe do chão sob os pés, para escolher o som do passo. */
export interface GroundInfo {
  /** Altura do terreno (m, mar em 0). */
  h: number;
  soil: Soil;
  /** Código `GROUND` da ilha desenhada (0 = relevo procedural). */
  ground: number;
  /** Terra exposta por escavação (0..1). */
  dirt: number;
  /** Pisando em construção (píer, assoalho) acima do terreno. */
  onStructure: boolean;
}

/** Abaixo disto o pé já pisa na água (m acima do nível do mar). */
export const WADE_HEIGHT = 0.15;
/** Até esta profundidade (m) o passo ainda é "chape" de água rasa; mais fundo, o som cai de tom. */
const WADE_DEEP = 0.55;

const SAND_GROUNDS = new Set<number>([GROUND.sand, GROUND.wetSand, GROUND.goldSand, GROUND.goldSandDark]);
const DIRT_GROUNDS = new Set<number>([GROUND.village, GROUND.path, GROUND.swamp, GROUND.ash, GROUND.pit]);

/** Superfície pisada, pela mesma regra das cores do relevo. */
export function stepSurface(g: GroundInfo): StepSurface {
  if (g.onStructure) return 'wood';
  if (g.h < WADE_HEIGHT) return 'water';
  if (g.soil === 'rock' || g.soil === 'lava') return 'stone';
  if (g.ground) {
    if (SAND_GROUNDS.has(g.ground)) return 'sand';
    return DIRT_GROUNDS.has(g.ground) ? 'dirt' : 'grass';
  }
  if (g.dirt > 0.3) return 'dirt';
  return g.h < 1.5 ? 'sand' : 'grass';
}

/** Velocidade (m/s) de caminhada normal, referência da passada. */
const WALK_SPEED = 2.75;

/** Comprimento do passo (m) à velocidade dada: quanto mais rápido, mais longo. */
export function strideLength(speed: number): number {
  return 0.6 + 0.12 * Math.min(Math.max(speed, 0), 6);
}

/** Conta a distância andada e avisa quando um pé toca o chão. */
export class StrideTracker {
  private walked = 0;
  private left = true;

  /** Soma `dist` metros andados; devolve `'L'`/`'R'` (o pé) se deu um passo agora, ou null. */
  advance(dist: number, speed: number): 'L' | 'R' | null {
    this.walked += dist;
    if (this.walked < strideLength(speed)) return null;
    this.walked = 0;
    this.left = !this.left;
    return this.left ? 'L' : 'R';
  }

  /** Parou: o primeiro passo ao recomeçar sai depois de meia passada, não na hora. */
  reset(): void {
    this.walked = strideLength(WALK_SPEED) * 0.5;
  }
}

/** Volume base por superfície (as receitas são normalizadas, então isto equilibra o quanto cada uma soa). */
const BASE_GAIN: Record<StepSurface, number> = {
  sand: 0.34,
  grass: 0.3,
  dirt: 0.5,
  stone: 0.46,
  water: 0.42,
  wood: 0.5,
};

const bufferCache = new WeakMap<AudioContext, Map<StepSurface, AudioBuffer[]>>();
const lastVariant = new Map<StepSurface, number>();

/** As versões de uma superfície, renderizadas na primeira vez que ela é pisada. */
function stepBuffers(ctx: AudioContext, surface: StepSurface): AudioBuffer[] {
  let perCtx = bufferCache.get(ctx);
  if (!perCtx) bufferCache.set(ctx, (perCtx = new Map()));
  let list = perCtx.get(surface);
  if (!list) {
    list = [];
    for (let v = 0; v < STEP_VARIANTS; v++) {
      const samples = renderFootstep(surface, v, ctx.sampleRate);
      const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buf.copyToChannel(samples, 0);
      list.push(buf);
    }
    perCtx.set(surface, list);
  }
  return list;
}

export interface StepOptions {
  /** 0..1: de passo manso a corrida (ou aterrissagem forte). */
  intensity?: number;
  /** Que pé pisou: o som desloca um pouco para o lado dele. */
  foot?: 'L' | 'R';
  /** Quão fundo (m) está a água, nas superfícies `water`. */
  depth?: number;
}

/** Toca um passo na superfície dada. Escolhe uma versão diferente da anterior e varia tom e volume. */
export function playFootstep(ctx: AudioContext, surface: StepSurface, opts: StepOptions = {}): void {
  const buffers = stepBuffers(ctx, surface);
  let v = Math.floor(Math.random() * buffers.length);
  if (v === lastVariant.get(surface)) v = (v + 1) % buffers.length;
  lastVariant.set(surface, v);

  const intensity = Math.min(Math.max(opts.intensity ?? 0.5, 0), 1);
  const deep = surface === 'water' ? Math.min(Math.max((opts.depth ?? 0) / WADE_DEEP, 0), 1) : 0;

  const src = ctx.createBufferSource();
  src.buffer = buffers[v];
  src.playbackRate.value = (1 + (Math.random() - 0.5) * 0.14) * (1 - deep * 0.18) * (1 + intensity * 0.04);

  const gain = ctx.createGain();
  gain.gain.value = BASE_GAIN[surface] * (0.55 + 0.6 * intensity) * (0.9 + Math.random() * 0.2) * (1 + deep * 0.25);

  const nodes: AudioNode[] = [src, gain];
  src.connect(gain);
  if (opts.foot && typeof ctx.createStereoPanner === 'function') {
    const pan = ctx.createStereoPanner();
    pan.pan.value = opts.foot === 'L' ? -0.12 : 0.12;
    gain.connect(pan);
    pan.connect(ctx.destination);
    nodes.push(pan);
  } else {
    gain.connect(ctx.destination);
  }

  trackAudioVoiceStart();
  src.onended = () => {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {
        /* já desconectado */
      }
    }
    trackAudioVoiceEnd();
  };
  src.start();
}

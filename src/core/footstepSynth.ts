import { addGrains, addNoiseBand, addPing, addThump, finish, makeRng, type Rng } from './footstepDsp';

/**
 * footstepSynth.ts — Receitas dos passos, uma por superfície. Cada receita monta o som em camadas (ruído filtrado, baque
 * grave, grãos, estalos) com sons macios e arredondados, para combinar com o visual low poly. A `variant` muda a
 * semente e as frequências, então os passos seguidos não soam como cópia um do outro.
 */

export const STEP_SURFACES = ['sand', 'grass', 'dirt', 'stone', 'water', 'wood'] as const;
export type StepSurface = (typeof STEP_SURFACES)[number];

/** Quantas versões diferentes de cada superfície são renderizadas. */
export const STEP_VARIANTS = 4;

type Recipe = (buf: Float32Array, sr: number, rng: Rng, v: number) => void;

/** Variação de ±`spread` (fração) em torno de 1. */
const wob = (rng: Rng, spread: number): number => 1 + (rng() * 2 - 1) * spread;

const RECIPES: Record<StepSurface, { dur: number; make: Recipe }> = {
  // Areia: "shhk" abafado e granulado, com grãos que escorregam e quase nenhum baque
  sand: {
    dur: 0.32,
    make(buf, sr, rng) {
      addNoiseBand(buf, sr, rng, {
        mode: 'bp',
        fc0: 2600 * wob(rng, 0.1),
        fc1: 1300,
        sweep: 0.07,
        q: 0.8,
        atk: 0.014,
        dec: 0.075,
        amp: 1,
      });
      addNoiseBand(buf, sr, rng, { mode: 'lp', fc0: 700, q: 0.7, atk: 0.01, dec: 0.05, amp: 0.45 });
      addGrains(buf, sr, rng, {
        count: 14,
        from: 0.015,
        to: 0.22,
        fc: 3800,
        q: 1.4,
        len: 0.0035,
        amp: 0.55,
        skew: 1.6,
      });
      addThump(buf, sr, { f0: 90, f1: 55, dec: 0.045, amp: 0.22 });
    },
  },
  // Grama: "fsh" de folhas e hastes pisadas, sobre um baque surdo de terra macia
  grass: {
    dur: 0.3,
    make(buf, sr, rng) {
      addNoiseBand(buf, sr, rng, {
        mode: 'bp',
        fc0: 3000 * wob(rng, 0.12),
        fc1: 2200,
        sweep: 0.1,
        q: 0.55,
        atk: 0.026,
        dec: 0.085,
        amp: 1,
      });
      addNoiseBand(buf, sr, rng, { mode: 'hp', fc0: 5200, q: 0.7, atk: 0.02, dec: 0.05, amp: 0.25 });
      addGrains(buf, sr, rng, { count: 7, from: 0.02, to: 0.2, fc: 5200, q: 2, len: 0.004, amp: 0.4, skew: 1.2 });
      addThump(buf, sr, { f0: 110 * wob(rng, 0.08), f1: 62, dec: 0.055, amp: 0.55 });
    },
  },
  // Terra batida: "tump" seco e grave, com um pouco de cascalho miúdo
  dirt: {
    dur: 0.24,
    make(buf, sr, rng) {
      addNoiseBand(buf, sr, rng, {
        mode: 'lp',
        fc0: 1500 * wob(rng, 0.1),
        fc1: 480,
        sweep: 0.035,
        q: 0.9,
        atk: 0.003,
        dec: 0.055,
        amp: 1,
      });
      addNoiseBand(buf, sr, rng, { mode: 'bp', fc0: 1000 * wob(rng, 0.1), q: 1.2, atk: 0.002, dec: 0.03, amp: 0.5 });
      addThump(buf, sr, { f0: 110 * wob(rng, 0.08), f1: 58, dec: 0.07, amp: 0.4 });
      addGrains(buf, sr, rng, { count: 5, from: 0.01, to: 0.11, fc: 2200, q: 1.6, len: 0.004, amp: 0.35 });
    },
  },
  // Pedra: "tok" claro e curto com leve tinido, mais brilhante que os outros
  stone: {
    dur: 0.26,
    make(buf, sr, rng) {
      addNoiseBand(buf, sr, rng, { mode: 'bp', fc0: 2900 * wob(rng, 0.12), q: 1.6, atk: 0.0006, dec: 0.014, amp: 0.9 });
      addNoiseBand(buf, sr, rng, { mode: 'bp', fc0: 950 * wob(rng, 0.1), q: 2, atk: 0.001, dec: 0.04, amp: 0.45 });
      addPing(buf, sr, { freq: 1500 * wob(rng, 0.12), dec: 0.05, amp: 0.13 });
      addPing(buf, sr, { freq: 2480 * wob(rng, 0.12), dec: 0.03, amp: 0.07 });
      addThump(buf, sr, { f0: 130, f1: 85, dec: 0.035, amp: 0.32 });
      addGrains(buf, sr, rng, { count: 3, from: 0.012, to: 0.09, fc: 4300, q: 2, len: 0.003, amp: 0.25 });
    },
  },
  // Água rasa: chape borbulhante, com pingos que sobem de tom e um "sloosh" grave por baixo
  water: {
    dur: 0.5,
    make(buf, sr, rng) {
      addNoiseBand(buf, sr, rng, {
        mode: 'bp',
        fc0: 550,
        fc1: 1700 * wob(rng, 0.1),
        sweep: 0.06,
        q: 1.1,
        atk: 0.012,
        dec: 0.1,
        amp: 1,
      });
      addNoiseBand(buf, sr, rng, { mode: 'lp', fc0: 420, q: 0.7, atk: 0.03, dec: 0.15, amp: 0.55 });
      const drops = 3 + Math.floor(rng() * 4);
      for (let i = 0; i < drops; i++) {
        addPing(buf, sr, {
          at: 0.02 + rng() * 0.28,
          freq: (650 + rng() * 950) * wob(rng, 0.05),
          glide: 1.5 + rng() * 0.6,
          dec: 0.018 + rng() * 0.02,
          amp: 0.16 + rng() * 0.22,
        });
      }
      addThump(buf, sr, { f0: 120, f1: 70, dec: 0.06, amp: 0.2 });
    },
  },
  // Madeira (píer e tábuas): "toc" oco com a ressonância da tábua
  wood: {
    dur: 0.28,
    make(buf, sr, rng) {
      addPing(buf, sr, { freq: 260 * wob(rng, 0.1), glide: 0.75, dec: 0.06, amp: 0.7 });
      addPing(buf, sr, { freq: 540 * wob(rng, 0.1), glide: 0.85, dec: 0.045, amp: 0.55 });
      addPing(buf, sr, { freq: 930 * wob(rng, 0.1), dec: 0.03, amp: 0.3 });
      addNoiseBand(buf, sr, rng, { mode: 'bp', fc0: 1500 * wob(rng, 0.1), q: 2, atk: 0.0008, dec: 0.016, amp: 0.8 });
      addThump(buf, sr, { f0: 110, f1: 70, dec: 0.04, amp: 0.25 });
    },
  },
};

/** Renderiza a versão `variant` de um passo na superfície dada: amostras mono entre −1 e 1, pico em 0,9. */
export function renderFootstep(surface: StepSurface, variant: number, sr = 44100): Float32Array<ArrayBuffer> {
  const { dur, make } = RECIPES[surface];
  const buf = new Float32Array(Math.ceil(dur * sr));
  const seed = STEP_SURFACES.indexOf(surface) * 7919 + variant * 104729 + 17;
  const rng = makeRng(seed);
  make(buf, sr, rng, variant);
  return finish(buf, sr);
}

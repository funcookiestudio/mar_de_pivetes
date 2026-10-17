/**
 * footstepDsp.ts — Blocos de síntese sonora (ruído filtrado, batidas, grãos, estalos) usados para pré-renderizar os
 * passos. Tudo é determinístico: a mesma semente gera sempre as mesmas amostras.
 */

export type Rng = () => number;

/** Gerador mulberry32: rápido, com boa distribuição e semente de 32 bits. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Filtro de variável de estado (TPT): aceita a frequência de corte mudando a cada amostra. */
export class Svf {
  lp = 0;
  bp = 0;
  hp = 0;
  private s1 = 0;
  private s2 = 0;
  constructor(private readonly sr: number) {}

  /** `bp` sai com ganho 1 no pico, qualquer que seja o Q. */
  process(x: number, fc: number, q: number): void {
    const g = Math.tan((Math.PI * Math.min(fc, this.sr * 0.45)) / this.sr);
    const k = 1 / q;
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = x - this.s2;
    const v1 = a1 * this.s1 + a2 * v3;
    const v2 = this.s2 + a2 * this.s1 + a3 * v3;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.lp = v2;
    this.bp = k * v1;
    this.hp = x - k * v1 - v2;
  }
}

export type BandMode = 'lp' | 'bp' | 'hp';

/** Envelope de ataque suave e queda exponencial, no tempo `t` (s) desde o início do som. */
export function attackDecay(t: number, atk: number, dec: number): number {
  return t < 0 ? 0 : (1 - Math.exp(-t / atk)) * Math.exp(-t / dec);
}

export interface NoiseBand {
  /** Início (s) dentro do buffer. */
  at?: number;
  mode: BandMode;
  /** Corte no início e no fim do deslizamento (Hz). */
  fc0: number;
  fc1?: number;
  /** Constante de tempo (s) do deslizamento de fc0 até fc1. */
  sweep?: number;
  q: number;
  atk: number;
  dec: number;
  amp: number;
}

/** Soma ruído branco filtrado, com envelope, no buffer. */
export function addNoiseBand(buf: Float32Array, sr: number, rng: Rng, p: NoiseBand): void {
  const f = new Svf(sr);
  const from = Math.floor((p.at ?? 0) * sr);
  const fc1 = p.fc1 ?? p.fc0;
  const span = Math.min(buf.length - from, Math.floor(p.dec * 6 * sr));
  for (let i = 0; i < span; i++) {
    const t = i / sr;
    const fc = fc1 + (p.fc0 - fc1) * Math.exp(-t / (p.sweep ?? 0.05));
    f.process(rng() * 2 - 1, fc, p.q);
    buf[from + i] += f[p.mode] * attackDecay(t, p.atk, p.dec) * p.amp;
  }
}

export interface Thump {
  at?: number;
  /** Frequência inicial e final (Hz) do deslizamento do "baque". */
  f0: number;
  f1: number;
  dec: number;
  amp: number;
}

/** Soma um baque grave: seno que desce de f0 a f1 enquanto some. */
export function addThump(buf: Float32Array, sr: number, p: Thump): void {
  const from = Math.floor((p.at ?? 0) * sr);
  const span = Math.min(buf.length - from, Math.floor(p.dec * 6 * sr));
  let phase = 0;
  for (let i = 0; i < span; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (p.f1 + (p.f0 - p.f1) * Math.exp(-t / (p.dec * 0.5)))) / sr;
    buf[from + i] += Math.sin(phase) * attackDecay(t, 0.002, p.dec) * p.amp;
  }
}

export interface Ping {
  at?: number;
  freq: number;
  /** Quanto a frequência sobe (>1) ou desce (<1) ao longo do estalo. */
  glide?: number;
  dec: number;
  amp: number;
}

/** Soma um seno amortecido (estalo de madeira, pedra tinindo, pingo d'água). */
export function addPing(buf: Float32Array, sr: number, p: Ping): void {
  const from = Math.floor((p.at ?? 0) * sr);
  const span = Math.min(buf.length - from, Math.floor(p.dec * 6 * sr));
  let phase = 0;
  for (let i = 0; i < span; i++) {
    const t = i / sr;
    const glide = p.glide ?? 1;
    phase += (2 * Math.PI * p.freq * (1 + (glide - 1) * (1 - Math.exp(-t / (p.dec * 0.6))))) / sr;
    buf[from + i] += Math.sin(phase) * attackDecay(t, 0.0008, p.dec) * p.amp;
  }
}

export interface Grains {
  count: number;
  from: number;
  to: number;
  fc: number;
  q: number;
  /** Duração (s) de cada grão. */
  len: number;
  amp: number;
  /** >1 concentra os grãos no começo da janela e os deixa mais fracos no fim. */
  skew?: number;
}

/** Soma grãos curtíssimos de ruído (areia que desliza, folhas, cascalho). */
export function addGrains(buf: Float32Array, sr: number, rng: Rng, p: Grains): void {
  for (let n = 0; n < p.count; n++) {
    const u = Math.pow(rng(), p.skew ?? 1);
    const start = Math.floor((p.from + (p.to - p.from) * u) * sr);
    const size = Math.floor(p.len * sr * (0.6 + rng() * 0.8));
    const fc = p.fc * (0.75 + rng() * 0.5);
    const level = p.amp * (0.35 + rng() * 0.65) * (1 - u * 0.5);
    const f = new Svf(sr);
    for (let i = 0; i < size && start + i < buf.length; i++) {
      f.process(rng() * 2 - 1, fc, p.q);
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      buf[start + i] += f.bp * hann * level;
    }
  }
}

/** Fecha o buffer: tira o clique do fim, limita o pico e normaliza para `peak`. */
export function finish(buf: Float32Array<ArrayBuffer>, sr: number, peak = 0.9): Float32Array<ArrayBuffer> {
  const fade = Math.floor(0.012 * sr);
  for (let i = 0; i < fade; i++) buf[buf.length - 1 - i] *= i / fade;
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
  const k = max > 0 ? peak / max : 0;
  for (let i = 0; i < buf.length; i++) buf[i] *= k;
  return buf;
}

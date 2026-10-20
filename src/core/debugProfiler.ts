import * as THREE from 'three';
import { markPerf } from '../debug/perfMetrics';

/**
 * `?debug=1` no endereço: além das medições do modo avançado, instala a contagem de rAF/timers/listeners (que precisa
 * valer desde o início do jogo) e expõe `window.oceanScene`.
 */
/** Intervalo entre linhas do log, em segundos. */
export const LOG_EVERY_SEC = 10;

export const IS_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

/** Modo avançado do monitor de desempenho (botão de FPS → Avançado). Começa ligado só com `?debug=1`. */
let advanced = IS_DEBUG;

export function isAdvancedDebug(): boolean {
  return advanced;
}

// Flags de ativação rápida (chaves liga/desliga)
export const DEBUG_FLAGS = {
  lensFlare: true,
  /** Peixes do mar (os que nadam na superfície): desligado, somem da cena e param de nadar. */
  fish: true,
  weatherRipples: true,
  /** Sons: efeitos, passos, canhões e o vento e mar de fundo. */
  audio: true,
  // Isolamento de custo de desenho (botões "Avançado" do painel de FPS): desligam uma parte da cena para ver quanto o FPS muda.
  ocean: true,
  farTerrain: true,
  nearTerrain: true,
  ship: true,
  shadows: true,
  wetSand: true,
  /** Luzes pontuais (lanternas, fogueira...): desligadas, saem do shader de todos os materiais. */
  lights: true,
  /** Materiais com luz física (PBR); desligado, trocados por materiais de luz simples (Lambert), para medir o custo. */
  pbr: true,
  /** Domo do céu inteiro (e o passe das nuvens, que só serve a ele). */
  sky: true,
  /** Construções das ilhas desenhadas: posto, píer, fortes, casas (sem vegetação, pessoas e efeitos). */
  islands: true,
  /** Vegetação e enfeites de perto das ilhas (árvores, arbustos, capim, conchas...). */
  vegetation: true,
  /** Corais, algas, pedras e cardumes do fundo do mar (só aparecem em 1ª pessoa perto da água). */
  seabed: true,
  /** Pessoas e animais das ilhas (soldados da Marinha, urubus da Caveira). */
  fauna: true,
  /** Navios dos outros jogadores (a chave `ship` fica só com o navio do jogador). */
  remoteShips: true,
  /** Fogueiras das ilhas (a fumaça e as faíscas dos canhões, os respingos e o vento têm chaves próprias). */
  effects: true,
  /** Altura das ondas: desligada o mar fica liso (GPU e física, o mesmo que o vento fazer a onda ir a zero). */
  waves: true,
  /** Riscos de vento que correm pelo ar e as ondulações escuras das rajadas. */
  windFx: true,
  /** Partículas da areia: terra, lascas e onda de choque ao cavar, explodir ou construir. */
  terrainFx: true,
  /** Partículas do barco: fumaça, faíscas, lascas e respingos dos canhões e dos acertos. */
  shipFx: true,
  // Partes do shader do mar (ver ocean/shaders/oceanFx.ts): cada uma desligada pula só o trecho dela
  /** Espuma das cristas das ondas e a composição de espuma (cor, brilho). */
  oceanFoam: true,
  /** Casco na água: espuma de contato e esteira do navio. */
  oceanWake: true,
  /** Praia e arrebentação em águas rasas. */
  oceanShore: true,
  /** Espuma do jogador nadando. */
  oceanSwimFoam: true,
  /** Cor do raso (turquesa) e a leitura do mapa de altura do terreno. */
  oceanShallow: true,
  /** Brilho de luz dentro da onda (subsurface). */
  oceanSss: true,
  /** Sombra falsa das nuvens sobre o mar. */
  oceanCloud: true,
  /** Reflexo do céu na água. */
  oceanRefl: true,
  /** Brilho especular do Sol e da Lua. */
  oceanSpec: true,
  /** Tom da água por altura da onda (azul mais escuro nos vales e mais claro nas cristas, as manchas largas do mar). */
  oceanTint: true,
  /** Luz do Sol na inclinação da onda (clareia a face voltada ao Sol e escurece a oposta: as faixas largas do mar). */
  oceanDiffuse: true,
  /** Espalhamento da cor: a crista vira verde-azulada translúcida, mais forte olhando contra o Sol. */
  oceanScatter: true,
  /** Névoa do mar mais clara e quente na direção do Sol. */
  oceanSunFog: true,
};

export type DebugToggle = keyof typeof DEBUG_FLAGS;

/** Liga ou desliga uma parte do jogo para isolar o custo dela. */
export function setDebugFlag(key: DebugToggle, value: boolean): void {
  if (DEBUG_FLAGS[key] === value) return;
  DEBUG_FLAGS[key] = value;
  // Deixa o momento da troca nos dois relatórios (CSV de 15 s e log de 10 s): sem isso não dá para saber, depois, com
  // quais chaves ligadas cada linha foi medida.
  const label = `${key}=${value ? 'ON' : 'OFF'}`;
  markPerf(label);
  debugProfiler.noteEvent(label);
}

/** Liga ou desliga todas as chaves de uma vez (uma marca só no relatório). */
export function setAllDebugFlags(value: boolean): void {
  let changed = false;
  for (const k of Object.keys(DEBUG_FLAGS) as DebugToggle[]) {
    if (DEBUG_FLAGS[k] !== value) {
      DEBUG_FLAGS[k] = value;
      changed = true;
    }
  }
  if (!changed) return;
  const label = `todas=${value ? 'ON' : 'OFF'}`;
  markPerf(label);
  debugProfiler.noteEvent(label);
}

/** Chaves desligadas no momento, para o log (ex.: `OFF[ocean,farTerrain]`, ou `todas ON`). */
export function describeDebugFlags(): string {
  const off = (Object.keys(DEBUG_FLAGS) as DebugToggle[]).filter((k) => !DEBUG_FLAGS[k]);
  return off.length ? `OFF[${off.join(',')}]` : 'todas ON';
}

// Contadores de vozes de áudio
export let audioVoicesStarted = 0;
export let audioVoicesEnded = 0;

export function trackAudioVoiceStart(): void {
  audioVoicesStarted++;
}

export function trackAudioVoiceEnd(): void {
  audioVoicesEnded++;
}

// Contadores globais interceptados
let activeRafCount = 0;
let activeTimersCount = 0;
let activeWindowListenersCount = 0;

// Interceptação de rAF, timers e listeners de window imediatamente no import se debug ativo
if (IS_DEBUG && typeof window !== 'undefined') {
  // 1. requestAnimationFrame / cancelAnimationFrame
  const origRaf = window.requestAnimationFrame.bind(window);
  const origCaf = window.cancelAnimationFrame.bind(window);
  const rafMap = new Set<number>();

  window.requestAnimationFrame = function (cb: FrameRequestCallback): number {
    let id = 0;
    id = origRaf((time) => {
      rafMap.delete(id);
      activeRafCount = rafMap.size;
      cb(time);
    });
    rafMap.add(id);
    activeRafCount = rafMap.size;
    return id;
  };

  window.cancelAnimationFrame = function (id: number): void {
    if (rafMap.has(id)) {
      rafMap.delete(id);
      activeRafCount = rafMap.size;
    }
    origCaf(id);
  };

  // 2. setTimeout / clearTimeout
  const origSetTimeout = window.setTimeout.bind(window);
  const origClearTimeout = window.clearTimeout.bind(window);
  const timerSet = new Set<number>();

  window.setTimeout = function (handler: TimerHandler, timeout?: number, ...args: any[]): number {
    let id = 0;
    id = origSetTimeout((...hArgs: any[]) => {
      timerSet.delete(id);
      activeTimersCount = timerSet.size;
      if (typeof handler === 'function') handler(...hArgs);
      else new Function(handler)();
    }, timeout, ...args);
    timerSet.add(id);
    activeTimersCount = timerSet.size;
    return id;
  } as typeof window.setTimeout;

  window.clearTimeout = function (id?: number): void {
    if (id !== undefined && timerSet.has(id)) {
      timerSet.delete(id);
      activeTimersCount = timerSet.size;
    }
    origClearTimeout(id as any);
  } as typeof window.clearTimeout;

  // 3. window.addEventListener / window.removeEventListener
  const origAddEventListener = window.addEventListener.bind(window);
  const origRemoveEventListener = window.removeEventListener.bind(window);
  const windowListenersMap = new Map<string, Set<EventListenerOrEventListenerObject>>();

  window.addEventListener = function (type: string, listener: any, options?: any): void {
    let set = windowListenersMap.get(type);
    if (!set) {
      set = new Set();
      windowListenersMap.set(type, set);
    }
    if (!set.has(listener)) {
      set.add(listener);
      activeWindowListenersCount++;
    }
    return origAddEventListener(type, listener, options);
  };

  window.removeEventListener = function (type: string, listener: any, options?: any): void {
    const set = windowListenersMap.get(type);
    if (set && set.has(listener)) {
      set.delete(listener);
      activeWindowListenersCount = Math.max(0, activeWindowListenersCount - 1);
    }
    return origRemoveEventListener(type, listener, options);
  };
}

export interface SystemTimeRecord {
  current: number;
  max: number;
  sum: number;
  count: number;
  avg: number;
}

export interface ExtraCounters {
  ripples: number;
  splashes: number;
  sparks: number;
  balas: number;
  fumaca: number;
  peixes: number;
  particulas: number;
  edits: number;
}

export type SystemName = 'lensFlare' | 'fish' | 'weather' | 'terrain' | 'render';

export interface DebugSnapshot {
  fps: number;
  avgFps: number;
  minFps: number;
  times: Record<SystemName, { current: number; max: number }>;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  meshes: number;
  groups: number;
  lights: number;
  others: number;
  extras: ExtraCounters;
  domNodes: number;
  heap: string;
  audio: { started: number; ended: number; active: number };
  raf: number;
  timers: number;
  listeners: number;
  /** `true` só com `?debug=1`: sem isso, rAF/timers/listeners não são contados. */
  instrumented: boolean;
  logLines: number;
  lastLine: string;
}

let snapshot: DebugSnapshot | null = null;
const listeners = new Set<() => void>();

/** Última medição (1 Hz); `null` até o primeiro segundo do modo avançado. */
export function getDebugSnapshot(): DebugSnapshot | null {
  return snapshot;
}

/** Liga ou desliga o modo avançado em tempo de execução (não precisa de `?debug=1`). */
export function setAdvancedDebug(on: boolean): void {
  if (advanced === on) return;
  advanced = on;
  debugProfiler.resetClock();
  listeners.forEach((fn) => fn());
}

export function subscribeDebug(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

class DebugProfiler {
  public systemTimes: Record<SystemName, SystemTimeRecord> = {
    lensFlare: { current: 0, max: 0, sum: 0, count: 0, avg: 0 },
    fish: { current: 0, max: 0, sum: 0, count: 0, avg: 0 },
    weather: { current: 0, max: 0, sum: 0, count: 0, avg: 0 },
    terrain: { current: 0, max: 0, sum: 0, count: 0, avg: 0 },
    render: { current: 0, max: 0, sum: 0, count: 0, avg: 0 }
  };

  private frameCount = 0;
  private lastTime = 0;
  private oneSecTimer = 0;
  private thirtySecTimer = 0;

  private currentFps = 0;
  private minFps = 999;
  private avgFps = 0;
  private totalFramesSampled = 0;
  private totalTimeSampled = 0;

  // Buffer circular: 1 linha a cada 10 s, 120 linhas (20 minutos)
  private circularBuffer: string[] = [];
  private readonly MAX_LOG_LINES = 120;

  public recordTime(system: SystemName, ms: number): void {
    const rec = this.systemTimes[system];
    rec.current = ms;
    if (ms > rec.max) rec.max = ms;
    rec.sum += ms;
    rec.count++;
    rec.avg = rec.avg === 0 ? ms : rec.avg * 0.9 + ms * 0.1;
  }

  /** Descarta o relógio de quadros: ao ligar o modo avançado, a primeira medição não pode pegar o tempo parado. */
  public resetClock(): void {
    this.lastTime = 0;
    this.frameCount = 0;
    this.oneSecTimer = 0;
  }

  public tickFrame(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    getExtras: () => ExtraCounters
  ): void {
    if (!advanced) return;

    const now = performance.now();
    if (this.lastTime === 0) {
      this.lastTime = now;
      return;
    }

    const dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    this.frameCount++;
    this.oneSecTimer += dt;
    this.thirtySecTimer += dt;

    if (dt > 0) {
      const instantFps = 1 / dt;
      if (instantFps < this.minFps && this.totalFramesSampled > 30) {
        this.minFps = Math.round(instantFps);
      }
    }

    // Atualização a 1 Hz (DOM e cena traverse APENAS aqui)
    if (this.oneSecTimer >= 1.0) {
      this.currentFps = Math.round(this.frameCount / this.oneSecTimer);
      this.totalFramesSampled += this.frameCount;
      this.totalTimeSampled += this.oneSecTimer;
      this.avgFps = Math.round(this.totalFramesSampled / this.totalTimeSampled);

      // Calcula médias dos sistemas e reseta acumuladores
      (Object.keys(this.systemTimes) as Array<keyof typeof this.systemTimes>).forEach((k) => {
        const rec = this.systemTimes[k];
        rec.avg = rec.count > 0 ? rec.sum / rec.count : rec.current;
        rec.sum = 0;
        rec.count = 0;
      });

      this.publishSnapshot(renderer, scene, getExtras);
      this.frameCount = 0;
      this.oneSecTimer = 0;
    }

    // Gravação no buffer circular a cada LOG_EVERY_SEC segundos
    if (this.thirtySecTimer >= LOG_EVERY_SEC) {
      this.thirtySecTimer = 0;
      this.recordCircularSnapshot(renderer, getExtras);
    }
  }

  private recordCircularSnapshot(renderer: THREE.WebGLRenderer, getExtras: () => ExtraCounters): void {
    const elapsedSec = Math.round(this.totalTimeSampled);
    const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const ss = String(elapsedSec % 60).padStart(2, '0');
    const extras = getExtras();
    const info = renderer.info;
    const mem = (performance as any).memory
      ? `${Math.round((performance as any).memory.usedJSHeapSize / 1048576)}MB`
      : 'N/A';

    const line = `[${mm}:${ss}] FPS:${this.currentFps}(avg:${this.avgFps},min:${this.minFps}) Heap:${mem} Calls:${info.render.calls} Tris:${info.render.triangles} Geos:${info.memory.geometries} Texs:${info.memory.textures} DOM:${document.querySelectorAll('*').length} Aud:${audioVoicesStarted}/${audioVoicesEnded} ms[LF:${this.systemTimes.lensFlare.avg.toFixed(1)},Fk:${this.systemTimes.fish.avg.toFixed(1)},Cl:${this.systemTimes.weather.avg.toFixed(1)},Tr:${this.systemTimes.terrain.avg.toFixed(1)},Rd:${this.systemTimes.render.avg.toFixed(1)}] Extra[Rip:${extras.ripples},Spl:${extras.splashes},Spk:${extras.sparks},Bal:${extras.balas},Fum:${extras.fumaca},Pxi:${extras.peixes},Ptc:${extras.particulas},Ed:${extras.edits}] Flags[${describeDebugFlags()}]`;

    this.circularBuffer.push(line);
    if (this.circularBuffer.length > this.MAX_LOG_LINES) {
      this.circularBuffer.shift();
    }
  }

  private publishSnapshot(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    getExtras: () => ExtraCounters
  ): void {
    // Traverse da cena só aqui, a 1 Hz
    let meshes = 0;
    let groups = 0;
    let lights = 0;
    let others = 0;
    scene.traverse((obj) => {
      if ((obj as any).isMesh) meshes++;
      else if ((obj as any).isLight) lights++;
      else if ((obj as any).isGroup) groups++;
      else others++;
    });

    const info = renderer.info;
    const mem = (performance as any).memory;
    const times = {} as DebugSnapshot['times'];
    (Object.keys(this.systemTimes) as SystemName[]).forEach((k) => {
      times[k] = { current: this.systemTimes[k].current, max: this.systemTimes[k].max };
    });

    snapshot = {
      fps: this.currentFps,
      avgFps: this.avgFps,
      minFps: this.minFps,
      times,
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      meshes,
      groups,
      lights,
      others,
      extras: getExtras(),
      domNodes: document.querySelectorAll('*').length,
      heap: mem ? `${Math.round(mem.usedJSHeapSize / 1048576)} MB` : 'N/A',
      audio: { started: audioVoicesStarted, ended: audioVoicesEnded, active: Math.max(0, audioVoicesStarted - audioVoicesEnded) },
      raf: activeRafCount,
      timers: activeTimersCount,
      listeners: activeWindowListenersCount,
      instrumented: IS_DEBUG,
      logLines: this.circularBuffer.length,
      lastLine: this.circularBuffer.length ? this.circularBuffer[this.circularBuffer.length - 1] : '',
    };
    listeners.forEach((fn) => fn());
  }

  /** Anota um evento (troca de chave) no log, com o tempo de jogo. */
  public noteEvent(text: string): void {
    const elapsedSec = Math.round(this.totalTimeSampled);
    const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const ss = String(elapsedSec % 60).padStart(2, '0');
    this.circularBuffer.push(`[${mm}:${ss}] >> ${text}`);
    if (this.circularBuffer.length > this.MAX_LOG_LINES) this.circularBuffer.shift();
    listeners.forEach((fn) => fn());
  }

  /** Buffer circular (uma linha a cada 10 s), pronto para copiar. */
  public getLog(): string {
    return this.circularBuffer.join('\n');
  }
}

export const debugProfiler = new DebugProfiler();

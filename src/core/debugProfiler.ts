import * as THREE from 'three';

export const IS_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

// Flags de ativação rápida (chaves liga/desliga)
export const DEBUG_FLAGS = {
  lensFlare: true,
  fish: true,
  weatherRipples: true,
  audio: true,
  pixelRatio: 1.0
};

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

class DebugProfiler {
  public systemTimes: Record<'lensFlare' | 'fish' | 'weather' | 'terrain' | 'render', SystemTimeRecord> = {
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

  // Buffer circular de 60 linhas (30 minutos a 1 linha a cada 30s)
  private circularBuffer: string[] = [];
  private readonly MAX_LOG_LINES = 60;

  // Elementos do Overlay DOM
  private containerEl: HTMLElement | null = null;
  private statsContentEl: HTMLElement | null = null;
  private copyFallbackTextarea: HTMLTextAreaElement | null = null;
  private isCollapsed = false;

  constructor() {
    if (IS_DEBUG && typeof window !== 'undefined') {
      window.addEventListener('DOMContentLoaded', () => this.initUI());
      if (document.body) {
        this.initUI();
      }
    }
  }

  public recordTime(system: 'lensFlare' | 'fish' | 'weather' | 'terrain' | 'render', ms: number): void {
    const rec = this.systemTimes[system];
    rec.current = ms;
    if (ms > rec.max) rec.max = ms;
    rec.sum += ms;
    rec.count++;
    rec.avg = rec.avg === 0 ? ms : rec.avg * 0.9 + ms * 0.1;
  }

  public tickFrame(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    getExtras: () => ExtraCounters,
    onPixelRatioChange?: (ratio: number) => void
  ): void {
    if (!IS_DEBUG) return;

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

      this.updateUI1Hz(renderer, scene, getExtras, onPixelRatioChange);
      this.frameCount = 0;
      this.oneSecTimer = 0;
    }

    // Gravação no buffer circular a cada 30 segundos
    if (this.thirtySecTimer >= 30.0) {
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

    const line = `[${mm}:${ss}] FPS:${this.currentFps}(avg:${this.avgFps},min:${this.minFps}) Heap:${mem} Calls:${info.render.calls} Tris:${info.render.triangles} Geos:${info.memory.geometries} Texs:${info.memory.textures} DOM:${document.querySelectorAll('*').length} Aud:${audioVoicesStarted}/${audioVoicesEnded} ms[LF:${this.systemTimes.lensFlare.avg.toFixed(1)},Fk:${this.systemTimes.fish.avg.toFixed(1)},Cl:${this.systemTimes.weather.avg.toFixed(1)},Tr:${this.systemTimes.terrain.avg.toFixed(1)},Rd:${this.systemTimes.render.avg.toFixed(1)}] Extra[Rip:${extras.ripples},Spl:${extras.splashes},Spk:${extras.sparks},Bal:${extras.balas},Fum:${extras.fumaca},Pxi:${extras.peixes},Ptc:${extras.particulas},Ed:${extras.edits}]`;

    this.circularBuffer.push(line);
    if (this.circularBuffer.length > this.MAX_LOG_LINES) {
      this.circularBuffer.shift();
    }
  }

  private updateUI1Hz(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    getExtras: () => ExtraCounters,
    onPixelRatioChange?: (ratio: number) => void
  ): void {
    if (!this.statsContentEl) return;

    // Traverse da cena só aqui a 1 Hz
    let meshCount = 0;
    let groupCount = 0;
    let lightCount = 0;
    let otherCount = 0;

    scene.traverse((obj) => {
      if ((obj as any).isMesh) meshCount++;
      else if ((obj as any).isLight) lightCount++;
      else if ((obj as any).isGroup) groupCount++;
      else otherCount++;
    });

    const info = renderer.info;
    const extras = getExtras();
    const domNodes = document.querySelectorAll('*').length;
    const heapJs = (performance as any).memory
      ? `${Math.round((performance as any).memory.usedJSHeapSize / 1048576)} MB`
      : 'N/A';

    const activeAudioVoices = Math.max(0, audioVoicesStarted - audioVoicesEnded);

    const html = `
      <div style="margin-bottom:6px; border-bottom:1px solid #334; padding-bottom:4px; font-weight:bold; color:#ffc247; display:flex; justify-content:space-between;">
        <span>FPS: <span style="color:#7fe3f0">${this.currentFps}</span> (Média: ${this.avgFps} | Mín: ${this.minFps})</span>
      </div>

      <div style="margin-bottom:6px;">
        <div style="color:#a8c0ff; font-weight:bold;">Tempo por Sistema (ms - Atual / Máx):</div>
        <div>· LensFlare: <b>${this.systemTimes.lensFlare.current.toFixed(2)}</b> ms (máx: ${this.systemTimes.lensFlare.max.toFixed(2)})</div>
        <div>· Peixes: <b>${this.systemTimes.fish.current.toFixed(2)}</b> ms (máx: ${this.systemTimes.fish.max.toFixed(2)})</div>
        <div>· Clima/Ondulações: <b>${this.systemTimes.weather.current.toFixed(2)}</b> ms (máx: ${this.systemTimes.weather.max.toFixed(2)})</div>
        <div>· Terreno: <b>${this.systemTimes.terrain.current.toFixed(2)}</b> ms (máx: ${this.systemTimes.terrain.max.toFixed(2)})</div>
        <div>· Render: <b>${this.systemTimes.render.current.toFixed(2)}</b> ms (máx: ${this.systemTimes.render.max.toFixed(2)})</div>
      </div>

      <div style="margin-bottom:6px;">
        <div style="color:#a8c0ff; font-weight:bold;">WebGL Renderer:</div>
        <div>· Draw Calls: <b>${info.render.calls}</b> | Triângulos: <b>${info.render.triangles.toLocaleString()}</b></div>
        <div>· Geometrias: <b>${info.memory.geometries}</b> | Texturas: <b>${info.memory.textures}</b></div>
        <div>· Programas Shader: <b>${info.programs?.length ?? 0}</b></div>
      </div>

      <div style="margin-bottom:6px;">
        <div style="color:#a8c0ff; font-weight:bold;">Cena & Luzes (1 Hz):</div>
        <div>· Malhas: <b>${meshCount}</b> | Grupos: <b>${groupCount}</b> | Luzes: <b>${lightCount}</b></div>
        <div>· Outros nós 3D: <b>${otherCount}</b></div>
      </div>

      <div style="margin-bottom:6px;">
        <div style="color:#a8c0ff; font-weight:bold;">Entidades & Partículas:</div>
        <div>· Ripples: <b>${extras.ripples}</b> | Splashes: <b>${extras.splashes}</b></div>
        <div>· Faíscas: <b>${extras.sparks}</b> | Balas: <b>${extras.balas}</b> | Fumaça: <b>${extras.fumaca}</b></div>
        <div>· Peixes: <b>${extras.peixes}</b> | Partículas chão: <b>${extras.particulas}</b></div>
        <div>· Archipelago Edits: <b>${extras.edits}</b></div>
      </div>

      <div style="margin-bottom:6px;">
        <div style="color:#a8c0ff; font-weight:bold;">DOM & Memória & Eventos:</div>
        <div>· Nós DOM: <b>${domNodes}</b> | Heap JS: <b>${heapJs}</b></div>
        <div>· Áudio: <b>${audioVoicesStarted}</b> iniciadas / <b>${audioVoicesEnded}</b> terminadas (ativas: <b style="color:${activeAudioVoices > 4 ? '#ff5555' : '#7fe3f0'}">${activeAudioVoices}</b>)</div>
        <div>· rAF ativos: <b>${activeRafCount}</b> | Timers ativos: <b>${activeTimersCount}</b></div>
        <div>· Listeners Window ativos: <b>${activeWindowListenersCount}</b></div>
      </div>

      <div style="margin-top:6px; padding-top:4px; border-top:1px solid #334;">
        <div style="font-weight:bold; color:#ffc247; margin-bottom:2px;">Buffer Circular (${this.circularBuffer.length}/60 linhas):</div>
        <div style="font-size:9px; color:#889; max-height:48px; overflow-y:auto; word-break:break-all;">
          ${this.circularBuffer.length ? this.circularBuffer[this.circularBuffer.length - 1] : 'Gravando a cada 30 segundos...'}
        </div>
      </div>
    `;

    this.statsContentEl.innerHTML = html;
  }

  private initUI(): void {
    if (this.containerEl) return;

    this.containerEl = document.createElement('div');
    this.containerEl.id = 'ai-debug-profiler-panel';
    Object.assign(this.containerEl.style, {
      position: 'fixed',
      top: '6px',
      left: '6px',
      zIndex: '999999',
      width: '320px',
      maxWidth: '92vw',
      maxHeight: '88vh',
      backgroundColor: 'rgba(10, 16, 28, 0.92)',
      color: '#e2e8f0',
      border: '1px solid #3b82f6',
      borderRadius: '6px',
      padding: '8px',
      fontFamily: 'monospace, monospace',
      fontSize: '10.5px',
      lineHeight: '1.35',
      boxShadow: '0 4px 18px rgba(0,0,0,0.85)',
      overflowY: 'auto',
      pointerEvents: 'auto',
      userSelect: 'text'
    });

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.marginBottom = '6px';
    header.style.borderBottom = '1px solid #384252';
    header.style.paddingBottom = '4px';

    const title = document.createElement('span');
    title.innerHTML = '⚙️ <b>PROFILER DEBUG (?debug=1)</b>';
    title.style.color = '#60a5fa';

    const btnCollapse = document.createElement('button');
    btnCollapse.textContent = 'Minimizar';
    Object.assign(btnCollapse.style, {
      padding: '2px 6px',
      fontSize: '9.5px',
      backgroundColor: '#1e293b',
      color: '#cbd5e1',
      border: '1px solid #475569',
      borderRadius: '3px',
      cursor: 'pointer'
    });
    btnCollapse.onclick = () => {
      this.isCollapsed = !this.isCollapsed;
      if (this.statsContentEl) this.statsContentEl.style.display = this.isCollapsed ? 'none' : 'block';
      if (controlsArea) controlsArea.style.display = this.isCollapsed ? 'none' : 'block';
      btnCollapse.textContent = this.isCollapsed ? 'Expandir' : 'Minimizar';
    };

    header.appendChild(title);
    header.appendChild(btnCollapse);
    this.containerEl.appendChild(header);

    // Controles: Chaves Liga/Desliga
    const controlsArea = document.createElement('div');
    controlsArea.style.marginBottom = '8px';
    controlsArea.style.paddingBottom = '6px';
    controlsArea.style.borderBottom = '1px solid #384252';

    const btnStyle = (active: boolean) => ({
      padding: '2px 5px',
      margin: '1px 2px',
      fontSize: '9px',
      backgroundColor: active ? '#15803d' : '#334155',
      color: '#fff',
      border: '1px solid ' + (active ? '#22c55e' : '#64748b'),
      borderRadius: '3px',
      cursor: 'pointer'
    });

    const createToggle = (label: string, getVal: () => boolean, setVal: (v: boolean) => void) => {
      const b = document.createElement('button');
      b.textContent = `${label}: ${getVal() ? 'ON' : 'OFF'}`;
      Object.assign(b.style, btnStyle(getVal()));
      b.onclick = () => {
        setVal(!getVal());
        b.textContent = `${label}: ${getVal() ? 'ON' : 'OFF'}`;
        Object.assign(b.style, btnStyle(getVal()));
      };
      return b;
    };

    const flareBtn = createToggle('Flare', () => DEBUG_FLAGS.lensFlare, (v) => { DEBUG_FLAGS.lensFlare = v; });
    const fishBtn = createToggle('Peixes', () => DEBUG_FLAGS.fish, (v) => { DEBUG_FLAGS.fish = v; });
    const weatherBtn = createToggle('Clima', () => DEBUG_FLAGS.weatherRipples, (v) => { DEBUG_FLAGS.weatherRipples = v; });
    const audioBtn = createToggle('Áudio', () => DEBUG_FLAGS.audio, (v) => { DEBUG_FLAGS.audio = v; });

    const togglesRow = document.createElement('div');
    togglesRow.style.display = 'flex';
    togglesRow.style.flexWrap = 'wrap';
    togglesRow.style.marginBottom = '4px';
    togglesRow.appendChild(flareBtn);
    togglesRow.appendChild(fishBtn);
    togglesRow.appendChild(weatherBtn);
    togglesRow.appendChild(audioBtn);
    controlsArea.appendChild(togglesRow);

    // PixelRatio buttons (1x, 0.75x, 0.5x)
    const prRow = document.createElement('div');
    prRow.style.display = 'flex';
    prRow.style.alignItems = 'center';
    prRow.style.gap = '4px';
    prRow.style.marginTop = '2px';
    const prLabel = document.createElement('span');
    prLabel.textContent = 'PixelRatio:';
    prLabel.style.color = '#94a3b8';
    prRow.appendChild(prLabel);

    [1.0, 0.75, 0.5].forEach((ratio) => {
      const prBtn = document.createElement('button');
      prBtn.textContent = `${ratio}×`;
      Object.assign(prBtn.style, btnStyle(DEBUG_FLAGS.pixelRatio === ratio));
      prBtn.onclick = () => {
        DEBUG_FLAGS.pixelRatio = ratio;
        const allPr = prRow.querySelectorAll('button');
        allPr.forEach((b, idx) => {
          const r = [1.0, 0.75, 0.5][idx];
          Object.assign((b as HTMLElement).style, btnStyle(DEBUG_FLAGS.pixelRatio === r));
        });
        const win = window as any;
        if (win.oceanScene && win.oceanScene.renderer) {
          win.oceanScene.renderer.setPixelRatio(ratio);
        }
      };
      prRow.appendChild(prBtn);
    });
    controlsArea.appendChild(prRow);

    // Botão de Copiar Log Circular
    const copyRow = document.createElement('div');
    copyRow.style.marginTop = '6px';
    const btnCopy = document.createElement('button');
    btnCopy.textContent = '📋 Copiar Buffer 30s (Log)';
    Object.assign(btnCopy.style, {
      width: '100%',
      padding: '3px 6px',
      fontSize: '10px',
      fontWeight: 'bold',
      backgroundColor: '#0284c7',
      color: '#fff',
      border: 'none',
      borderRadius: '3px',
      cursor: 'pointer'
    });

    btnCopy.onclick = () => {
      const text = this.circularBuffer.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          btnCopy.textContent = '✅ Copiado com sucesso!';
          setTimeout(() => { btnCopy.textContent = '📋 Copiar Buffer 30s (Log)'; }, 2000);
        }).catch(() => {
          this.showFallbackTextarea(text);
        });
      } else {
        this.showFallbackTextarea(text);
      }
    };
    copyRow.appendChild(btnCopy);
    controlsArea.appendChild(copyRow);

    this.containerEl.appendChild(controlsArea);

    this.statsContentEl = document.createElement('div');
    this.containerEl.appendChild(this.statsContentEl);

    document.body.appendChild(this.containerEl);
  }

  private showFallbackTextarea(text: string): void {
    if (!this.copyFallbackTextarea) {
      this.copyFallbackTextarea = document.createElement('textarea');
      Object.assign(this.copyFallbackTextarea.style, {
        position: 'fixed',
        bottom: '8px',
        left: '8px',
        width: '320px',
        height: '140px',
        zIndex: '1000000',
        backgroundColor: '#111827',
        color: '#f3f4f6',
        fontSize: '9px',
        fontFamily: 'monospace',
        border: '1px solid #60a5fa',
        borderRadius: '4px',
        padding: '6px'
      });
      document.body.appendChild(this.copyFallbackTextarea);
    }
    this.copyFallbackTextarea.value = text;
    this.copyFallbackTextarea.select();
  }
}

export const debugProfiler = new DebugProfiler();

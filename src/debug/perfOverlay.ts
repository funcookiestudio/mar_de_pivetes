import * as THREE from 'three';

export interface PerfOverlayOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  getExtra: () => Record<string, number>;
}

interface FrameRecord {
  t: number;
  dtMs: number;
}

const CSV_HEADER = 't,fps,pior_int,pior_total,hitch33,upd_ms,ren_ms,calls,tris,geos,orfas,texs,objs,pr,chunks,edits,parts,balls,hm,ch_add,ch_del,mods';
const MAX_CSV_LINES = 80;

let activeOpts: PerfOverlayOptions | null = null;
let fpsBtnEl: HTMLButtonElement | null = null;
let panelEl: HTMLDivElement | null = null;
let textContainerEl: HTMLDivElement | null = null;
let copyBtnEl: HTMLButtonElement | null = null;
let markBtnEl: HTMLButtonElement | null = null;
let clearBtnEl: HTMLButtonElement | null = null;
let modalEl: HTMLDivElement | null = null;
let isVisible = false;

let totalTime = 0;
let timer025 = 0;
let timer05 = 0;
let timer1s = 0;
let timer2s = 0;
let timer15s = 0;

let frameCount025 = 0;
let currentFpsInt = 60;

let frameCount05 = 0;
let dtSum05 = 0;
let currentAvgMs = 16.6;

// Métricas de quadros e hitches
let worstIntervalMs = 0;
let worstTotalMs = 0;
let hitch33Count = 0;

// Tempos de CPU
let tBegin = 0;
let tBeforeRender = 0;
let accUpdMs = 0;
let accRenMs = 0;
let countCpuFrames = 0;

// Geometrias órfãs e contagem de cena
let sceneObjectCount = 0;
let orphanGeosCount = 0;

// Contadores de atividade
const activityCounts: Record<string, number> = {
  hm: 0,
  ch_add: 0,
  ch_del: 0,
  mods: 0
};

const recentFrames: FrameRecord[] = [];
let csvLines: string[] = [CSV_HEADER];

let listenersAttached = false;

export function perfCount(nome: string, n = 1): void {
  activityCounts[nome] = (activityCounts[nome] || 0) + n;
}

export function perfBeginFrame(): void {
  tBegin = performance.now();
}

export function perfBeforeRender(): void {
  tBeforeRender = performance.now();
}

function formatNumber(num: number): string {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
  return num.toString();
}

function updateSceneObjectCount(): void {
  if (!activeOpts?.scene) return;
  let count = 0;
  activeOpts.scene.traverse(() => {
    count++;
  });
  sceneObjectCount = count;
}

function updateButtonPosition(): void {
  if (!fpsBtnEl) return;
  const tel = document.getElementById('tel');
  if (tel) {
    const rect = tel.getBoundingClientRect();
    let left = rect.right + 8;
    let top = rect.top;
    if (left + 44 > window.innerWidth - 8) {
      top = rect.bottom + 6;
      left = rect.right - 44;
    }
    fpsBtnEl.style.left = `${Math.round(left)}px`;
    fpsBtnEl.style.top = `${Math.round(top)}px`;
    fpsBtnEl.style.bottom = 'auto';
    fpsBtnEl.style.right = 'auto';
  } else {
    const acts = document.getElementById('acts');
    if (acts) {
      const rect = acts.getBoundingClientRect();
      let left = rect.right + 8;
      let top = rect.top;
      if (left + 44 > window.innerWidth - 8) {
        top = rect.bottom + 6;
        left = rect.right - 44;
      }
      fpsBtnEl.style.left = `${Math.round(left)}px`;
      fpsBtnEl.style.top = `${Math.round(top)}px`;
    } else {
      fpsBtnEl.style.left = 'max(8px, env(safe-area-inset-left, 8px))';
      fpsBtnEl.style.top = 'max(8px, env(safe-area-inset-top, 8px))';
    }
    fpsBtnEl.style.bottom = 'auto';
    fpsBtnEl.style.right = 'auto';
  }
  updatePanelPosition();
}

function updatePanelPosition(): void {
  if (!panelEl || !fpsBtnEl) return;
  const btnRect = fpsBtnEl.getBoundingClientRect();
  let top = btnRect.bottom + 6;
  let left = btnRect.left;
  if (left + 280 > window.innerWidth - 8) {
    left = Math.max(8, window.innerWidth - 288);
  }
  if (top + 360 > window.innerHeight - 8) {
    top = Math.max(8, window.innerHeight - 368);
  }
  panelEl.style.left = `${Math.round(left)}px`;
  panelEl.style.top = `${Math.round(top)}px`;
  panelEl.style.bottom = 'auto';
}

function toggleVisibility(): void {
  isVisible = !isVisible;
  if (panelEl) {
    panelEl.style.display = isVisible ? 'block' : 'none';
  }
  if (isVisible) {
    updateButtonPosition();
    updateSceneObjectCount();
    renderOverlayDOM();
  }
}

function recordHistory(): void {
  if (!activeOpts) return;

  const extras = activeOpts.getExtra ? activeOpts.getExtra() : {};
  const chunks = extras.chunks ?? 0;
  const edits = extras.edits ?? 0;
  const parts = extras.parts ?? (extras as Record<string, number>).tParticles ?? 0;
  const balls = extras.balls ?? 0;

  // Analisa objetos e geometrias órfãs
  const geoCounts = new Map<string, number>();
  const parentCounts = new Map<string, number>();
  const uniqueGeos = new Set<THREE.BufferGeometry>();

  activeOpts.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      uniqueGeos.add(mesh.geometry);
      const geoType = mesh.geometry.type || 'BufferGeometry';
      const key = `${obj.type}:${geoType}`;
      geoCounts.set(key, (geoCounts.get(key) || 0) + 1);
    } else {
      const key = `${obj.type}:none`;
      geoCounts.set(key, (geoCounts.get(key) || 0) + 1);
    }

    if (obj.parent) {
      const p = obj.parent;
      const parentLabel = p.name ? `${p.type}(${p.name})` : p.type;
      parentCounts.set(parentLabel, (parentCounts.get(parentLabel) || 0) + 1);
    }
  });

  const totalGeos = activeOpts.renderer.info.memory.geometries ?? 0;
  orphanGeosCount = Math.max(0, totalGeos - uniqueGeos.size);

  const t = Math.round(totalTime * 10) / 10;
  const fps = currentFpsInt;
  const pior_int = worstIntervalMs.toFixed(1);
  const pior_total = worstTotalMs.toFixed(1);
  const hitch33 = hitch33Count;
  const upd_ms = (countCpuFrames > 0 ? accUpdMs / countCpuFrames : 0).toFixed(1);
  const ren_ms = (countCpuFrames > 0 ? accRenMs / countCpuFrames : 0).toFixed(1);
  const calls = activeOpts.renderer.info.render.calls;
  const tris = activeOpts.renderer.info.render.triangles;
  const geos = totalGeos;
  const orfas = orphanGeosCount;
  const texs = activeOpts.renderer.info.memory.textures;
  const objs = sceneObjectCount;
  const pr = Number(activeOpts.renderer.getPixelRatio().toFixed(2));

  const hm = activityCounts.hm || 0;
  const ch_add = activityCounts.ch_add || 0;
  const ch_del = activityCounts.ch_del || 0;
  const mods = activityCounts.mods || 0;

  const row = `${t},${fps},${pior_int},${pior_total},${hitch33},${upd_ms},${ren_ms},${calls},${tris},${geos},${orfas},${texs},${objs},${pr},${chunks},${edits},${parts},${balls},${hm},${ch_add},${ch_del},${mods}`;
  csvLines.push(row);

  // Top 8 grupos por tipo:geometria
  const sortedGeos = Array.from(geoCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');

  // Top 8 pais com mais de 30 filhos
  const sortedParents = Array.from(parentCounts.entries())
    .filter(([_, count]) => count > 30)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `pai ${k}=${v}`)
    .join(', ');

  const topLine = sortedParents.length > 0
    ? `#top ${sortedGeos} | ${sortedParents}`
    : `#top ${sortedGeos} | pai (nenhum >30)`;

  csvLines.push(topLine);

  while (csvLines.length > MAX_CSV_LINES) {
    csvLines.splice(1, 1);
  }

  // Reinicia contadores de intervalo
  worstIntervalMs = 0;
  hitch33Count = 0;
  accUpdMs = 0;
  accRenMs = 0;
  countCpuFrames = 0;
  activityCounts.hm = 0;
  activityCounts.ch_add = 0;
  activityCounts.ch_del = 0;
  activityCounts.mods = 0;

  if (isVisible) {
    renderOverlayDOM();
  }
}

function showFallbackModal(text: string): void {
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'perf-overlay-fallback-modal';
    modalEl.style.position = 'fixed';
    modalEl.style.inset = '0';
    modalEl.style.zIndex = '100000';
    modalEl.style.backgroundColor = 'rgba(0, 0, 0, 0.9)';
    modalEl.style.backdropFilter = 'blur(6px)';
    modalEl.style.display = 'flex';
    modalEl.style.flexDirection = 'column';
    modalEl.style.padding = '16px';
    modalEl.style.boxSizing = 'border-box';

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.marginBottom = '10px';

    const title = document.createElement('span');
    title.textContent = 'Relatório de Performance (CSV)';
    title.style.color = '#38bdf8';
    title.style.fontFamily = 'monospace';
    title.style.fontWeight = 'bold';
    title.style.fontSize = '14px';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Fechar';
    closeBtn.style.padding = '6px 14px';
    closeBtn.style.backgroundColor = '#ef4444';
    closeBtn.style.color = '#ffffff';
    closeBtn.style.border = 'none';
    closeBtn.style.borderRadius = '4px';
    closeBtn.style.fontSize = '12px';
    closeBtn.style.fontWeight = 'bold';
    closeBtn.style.cursor = 'pointer';
    closeBtn.onclick = () => {
      if (modalEl) modalEl.style.display = 'none';
    };

    header.appendChild(title);
    header.appendChild(closeBtn);
    modalEl.appendChild(header);

    const hint = document.createElement('div');
    hint.textContent = 'Texto já selecionado. Segure o dedo sobre a área para copiar:';
    hint.style.color = '#94a3b8';
    hint.style.fontSize = '11px';
    hint.style.fontFamily = 'sans-serif';
    hint.style.marginBottom = '8px';
    modalEl.appendChild(hint);

    const textarea = document.createElement('textarea');
    textarea.id = 'perf-overlay-modal-textarea';
    textarea.readOnly = true;
    textarea.style.flex = '1';
    textarea.style.width = '100%';
    textarea.style.backgroundColor = '#0f172a';
    textarea.style.color = '#e2e8f0';
    textarea.style.fontFamily = 'ui-monospace, monospace';
    textarea.style.fontSize = '11px';
    textarea.style.lineHeight = '1.4';
    textarea.style.padding = '10px';
    textarea.style.borderRadius = '6px';
    textarea.style.border = '1px solid #334155';
    textarea.style.boxSizing = 'border-box';
    textarea.style.resize = 'none';
    modalEl.appendChild(textarea);

    document.body.appendChild(modalEl);
  }

  modalEl.style.display = 'flex';
  const textarea = modalEl.querySelector('#perf-overlay-modal-textarea') as HTMLTextAreaElement | null;
  if (textarea) {
    textarea.value = text;
    setTimeout(() => {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, 99999);
    }, 40);
  }
}

function copyReport(): void {
  const text = csvLines.join('\n');
  const onDone = (ok: boolean) => {
    if (ok) {
      if (copyBtnEl) {
        copyBtnEl.textContent = '✓ Copiado!';
        setTimeout(() => {
          if (copyBtnEl) copyBtnEl.textContent = 'Copiar';
        }, 1500);
      }
    } else {
      showFallbackModal(text);
    }
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => onDone(true)).catch(() => {
      onDone(false);
    });
  } else {
    onDone(false);
  }
}

function markMilestone(): void {
  const mark = `# marca em t=${Math.round(totalTime)} s`;
  csvLines.push(mark);
  while (csvLines.length > MAX_CSV_LINES) {
    csvLines.splice(1, 1);
  }
  if (markBtnEl) {
    markBtnEl.textContent = '✓ Marcado!';
    setTimeout(() => {
      if (markBtnEl) markBtnEl.textContent = 'Marcar';
    }, 1000);
  }
  if (isVisible) {
    renderOverlayDOM();
  }
}

function clearCsv(): void {
  csvLines = [CSV_HEADER];
  worstIntervalMs = 0;
  worstTotalMs = 0;
  hitch33Count = 0;
  accUpdMs = 0;
  accRenMs = 0;
  countCpuFrames = 0;
  activityCounts.hm = 0;
  activityCounts.ch_add = 0;
  activityCounts.ch_del = 0;
  activityCounts.mods = 0;

  if (clearBtnEl) {
    clearBtnEl.textContent = '✓ Zerado!';
    setTimeout(() => {
      if (clearBtnEl) clearBtnEl.textContent = 'Zerar';
    }, 1000);
  }
  if (isVisible) {
    renderOverlayDOM();
  }
}

function renderOverlayDOM(): void {
  if (!activeOpts || !textContainerEl) return;

  const pixelRatio = activeOpts.renderer.getPixelRatio().toFixed(2);
  const info = activeOpts.renderer.info;
  const programsCount = info.programs ? info.programs.length : 0;
  const extras = activeOpts.getExtra ? activeOpts.getExtra() : {};

  const avgUpd = countCpuFrames > 0 ? (accUpdMs / countCpuFrames).toFixed(1) : '0.0';
  const avgRen = countCpuFrames > 0 ? (accRenMs / countCpuFrames).toFixed(1) : '0.0';

  let extraLines = '';
  for (const [k, v] of Object.entries(extras)) {
    extraLines += `<div style="display:flex; justify-content:space-between; gap:12px;"><span>${k}:</span><span style="color:#93c5fd;">${v}</span></div>`;
  }

  textContainerEl.innerHTML = `
    <div style="font-weight:700; color:#38bdf8; margin-bottom:4px; border-bottom:1px solid rgba(255,255,255,0.15); padding-bottom:2px; display:flex; justify-content:space-between;">
      <span>PERF OVERLAY</span>
      <span style="font-size:10px; color:#94a3b8;">CSV ${csvLines.length}/${MAX_CSV_LINES}</span>
    </div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>FPS:</span><span style="font-weight:700; color:${currentFpsInt >= 55 ? '#4ade80' : currentFpsInt >= 35 ? '#facc15' : '#f87171'}">${currentFpsInt}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Tempo médio:</span><span>${currentAvgMs.toFixed(1)} ms</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Pior 15s:</span><span style="color:${worstIntervalMs > 33.3 ? '#f87171' : '#facc15'}">${worstIntervalMs.toFixed(1)} ms</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Pior total:</span><span style="color:${worstTotalMs > 33.3 ? '#f87171' : '#facc15'}">${worstTotalMs.toFixed(1)} ms</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Hitches (>33ms):</span><span>${hitch33Count}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>CPU upd / ren:</span><span>${avgUpd} ms / ${avgRen} ms</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Draw calls:</span><span>${info.render.calls}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Triângulos:</span><span>${formatNumber(info.render.triangles)}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Geometrias:</span><span>${info.memory.geometries} (órfãs: ${orphanGeosCount})</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Texturas:</span><span>${info.memory.textures}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Programs:</span><span>${programsCount}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Objetos cena:</span><span>${sceneObjectCount}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>PixelRatio:</span><span>${pixelRatio}</span></div>
    <div style="display:flex; justify-content:space-between; gap:12px;"><span>Ativ: hm/ch+/ch-/mod:</span><span>${activityCounts.hm} / ${activityCounts.ch_add} / ${activityCounts.ch_del} / ${activityCounts.mods}</span></div>
    ${extraLines ? `<div style="margin-top:4px; padding-top:4px; border-top:1px dashed rgba(255,255,255,0.15);">${extraLines}</div>` : ''}
  `;
}

function initDOM(): void {
  if (fpsBtnEl && fpsBtnEl.parentNode) {
    fpsBtnEl.parentNode.removeChild(fpsBtnEl);
  }
  if (panelEl && panelEl.parentNode) {
    panelEl.parentNode.removeChild(panelEl);
  }

  // 1. Botão de FPS 44x44 px fixo no topo
  fpsBtnEl = document.createElement('button');
  fpsBtnEl.id = 'perf-overlay-fps-btn';
  fpsBtnEl.textContent = '60';
  fpsBtnEl.setAttribute('aria-label', 'Monitor de FPS');
  fpsBtnEl.style.position = 'fixed';
  fpsBtnEl.style.width = '44px';
  fpsBtnEl.style.height = '44px';
  fpsBtnEl.style.opacity = '0.8';
  fpsBtnEl.style.zIndex = '60';
  fpsBtnEl.style.pointerEvents = 'auto';
  fpsBtnEl.style.display = 'flex';
  fpsBtnEl.style.alignItems = 'center';
  fpsBtnEl.style.justifyContent = 'center';
  fpsBtnEl.style.fontSize = '15px';
  fpsBtnEl.style.fontWeight = 'bold';
  fpsBtnEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  fpsBtnEl.style.backgroundColor = 'rgba(15, 23, 42, 0.85)';
  fpsBtnEl.style.color = '#4ade80';
  fpsBtnEl.style.border = '1px solid rgba(255, 255, 255, 0.25)';
  fpsBtnEl.style.borderRadius = '8px';
  fpsBtnEl.style.boxShadow = '0 4px 12px rgba(0,0,0,0.4)';
  fpsBtnEl.style.cursor = 'pointer';
  fpsBtnEl.style.userSelect = 'none';
  fpsBtnEl.style.touchAction = 'manipulation';
  fpsBtnEl.style.transition = 'opacity 0.2s ease, transform 0.1s ease';

  fpsBtnEl.onclick = (e) => {
    e.stopPropagation();
    toggleVisibility();
  };

  document.body.appendChild(fpsBtnEl);
  updateButtonPosition();

  // 2. Painel fixo com pointer-events: none
  panelEl = document.createElement('div');
  panelEl.id = 'debug-perf-overlay';
  panelEl.style.position = 'fixed';
  panelEl.style.zIndex = '60';
  panelEl.style.pointerEvents = 'none';
  panelEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
  panelEl.style.fontSize = '11px';
  panelEl.style.lineHeight = '1.35';
  panelEl.style.backgroundColor = 'rgba(15, 23, 42, 0.9)';
  panelEl.style.color = '#f1f5f9';
  panelEl.style.padding = '8px 10px';
  panelEl.style.borderRadius = '6px';
  panelEl.style.border = '1px solid rgba(255, 255, 255, 0.18)';
  panelEl.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.5)';
  panelEl.style.backdropFilter = 'blur(6px)';
  panelEl.style.minWidth = '230px';
  panelEl.style.maxWidth = '310px';
  panelEl.style.userSelect = 'none';
  panelEl.style.display = isVisible ? 'block' : 'none';

  textContainerEl = document.createElement('div');
  textContainerEl.style.pointerEvents = 'none';
  panelEl.appendChild(textContainerEl);

  // 3. Container de botões com pointer-events: auto
  const btnContainer = document.createElement('div');
  btnContainer.style.marginTop = '8px';
  btnContainer.style.paddingTop = '6px';
  btnContainer.style.borderTop = '1px solid rgba(255, 255, 255, 0.15)';
  btnContainer.style.display = 'flex';
  btnContainer.style.gap = '6px';
  btnContainer.style.pointerEvents = 'none';

  const applyBtnStyle = (btn: HTMLButtonElement, bg: string, border: string, color: string) => {
    btn.style.pointerEvents = 'auto';
    btn.style.backgroundColor = bg;
    btn.style.color = color;
    btn.style.border = `1px solid ${border}`;
    btn.style.borderRadius = '4px';
    btn.style.padding = '4px 6px';
    btn.style.fontSize = '10px';
    btn.style.fontFamily = 'inherit';
    btn.style.cursor = 'pointer';
    btn.style.flex = '1';
    btn.style.textAlign = 'center';
    btn.style.transition = 'all 0.15s ease';
  };

  copyBtnEl = document.createElement('button');
  copyBtnEl.textContent = 'Copiar';
  applyBtnStyle(copyBtnEl, 'rgba(56, 189, 248, 0.25)', 'rgba(56, 189, 248, 0.55)', '#38bdf8');
  copyBtnEl.onclick = (e) => {
    e.stopPropagation();
    copyReport();
  };
  btnContainer.appendChild(copyBtnEl);

  markBtnEl = document.createElement('button');
  markBtnEl.textContent = 'Marcar';
  applyBtnStyle(markBtnEl, 'rgba(245, 158, 11, 0.25)', 'rgba(245, 158, 11, 0.55)', '#fbbf24');
  markBtnEl.onclick = (e) => {
    e.stopPropagation();
    markMilestone();
  };
  btnContainer.appendChild(markBtnEl);

  clearBtnEl = document.createElement('button');
  clearBtnEl.textContent = 'Zerar';
  applyBtnStyle(clearBtnEl, 'rgba(239, 68, 68, 0.25)', 'rgba(239, 68, 68, 0.55)', '#f87171');
  clearBtnEl.onclick = (e) => {
    e.stopPropagation();
    clearCsv();
  };
  btnContainer.appendChild(clearBtnEl);

  panelEl.appendChild(btnContainer);
  document.body.appendChild(panelEl);
  updatePanelPosition();
}

function attachGlobalListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.code === 'F3') {
      e.preventDefault();
      toggleVisibility();
    }
  });

  window.addEventListener('resize', updateButtonPosition);
}

export function setupPerfOverlay(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  getExtra: () => Record<string, number>;
}): void {
  activeOpts = opts;
  initDOM();
  attachGlobalListeners();
  updateSceneObjectCount();
}

export function perfFrame(dt: number): void {
  if (!activeOpts) return;

  const tEnd = performance.now();
  const dtMs = dt * 1000;
  totalTime += dt;

  // Cálculo de CPU timings
  const updMs = tBeforeRender > tBegin ? tBeforeRender - tBegin : 0;
  const renMs = tEnd > tBeforeRender ? tEnd - tBeforeRender : 0;
  accUpdMs += updMs;
  accRenMs += renMs;
  countCpuFrames++;

  // Pior quadro do intervalo e total
  if (dtMs > worstIntervalMs) worstIntervalMs = dtMs;
  if (dtMs > worstTotalMs) worstTotalMs = dtMs;
  if (dtMs > 33.3) hitch33Count++;

  recentFrames.push({ t: totalTime, dtMs });
  const cutoff5s = totalTime - 5.0;
  while (recentFrames.length > 0 && recentFrames[0].t < cutoff5s) {
    recentFrames.shift();
  }

  // Acumuladores
  frameCount025++;
  frameCount05++;
  dtSum05 += dtMs;
  timer025 += dt;
  timer05 += dt;
  timer1s += dt;
  timer2s += dt;
  timer15s += dt;

  // Atualização do botão FPS a cada 0,25 s
  if (timer025 >= 0.25) {
    currentFpsInt = Math.round(frameCount025 / timer025);
    if (fpsBtnEl) {
      fpsBtnEl.textContent = String(currentFpsInt);
      if (currentFpsInt >= 55) {
        fpsBtnEl.style.color = '#4ade80';
      } else if (currentFpsInt >= 35) {
        fpsBtnEl.style.color = '#facc15';
      } else {
        fpsBtnEl.style.color = '#f87171';
      }
    }
    timer025 = 0;
    frameCount025 = 0;
  }

  // Reposiciona o botão FPS a cada 1 s
  if (timer1s >= 1.0) {
    timer1s = 0;
    updateButtonPosition();
  }

  // Atualização a cada 2 s: contagem de objetos
  if (timer2s >= 2.0) {
    timer2s = 0;
    updateSceneObjectCount();
  }

  // Atualização de métricas a cada 0,5 s no painel
  if (timer05 >= 0.5) {
    currentAvgMs = dtSum05 / frameCount05;
    timer05 = 0;
    frameCount05 = 0;
    dtSum05 = 0;

    if (isVisible) {
      renderOverlayDOM();
    }
  }

  // Registro CSV a cada 15 s
  if (timer15s >= 15.0) {
    timer15s = 0;
    recordHistory();
  }
}

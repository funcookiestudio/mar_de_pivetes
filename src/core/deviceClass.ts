/**
 * Classificação do aparelho (celular/GPU fraca ou desktop) para escolher os Gráficos padrão da primeira abertura.
 * `classifyDevice` é pura: recebe as pistas já lidas do navegador e devolve a classe.
 */
export type DeviceClass = 'mobile' | 'desktop';

export interface DeviceHints {
  /** Nome da GPU (WEBGL_debug_renderer_info), ou '' se indisponível. */
  renderer: string;
  userAgent: string;
  /** Ponteiro principal grosso (dedo): matchMedia('(pointer: coarse)'). */
  coarsePointer: boolean;
  /** Tela sensível ao toque (maxTouchPoints > 0). */
  touch: boolean;
  /** Menor lado da tela em px CSS. */
  screenMinSide: number;
}

/** GPUs que só existem em celular/tablet. */
const MOBILE_GPU = /Mali|Adreno|PowerVR/i;
/** GPUs integradas/Apple: também equipam desktops e notebooks, então só contam junto com tela de toque pequena. */
const SHARED_GPU = /Apple GPU|Intel/i;
const MOBILE_UA = /Android.*Mobile|iPhone|iPod|iPad|Windows Phone/i;
/** Menor lado da tela até aqui (px CSS) ainda é "tela de celular/tablet". */
const SMALL_SCREEN = 1024;

export function classifyDevice(h: DeviceHints): DeviceClass {
  if (MOBILE_UA.test(h.userAgent)) return 'mobile';
  if (MOBILE_GPU.test(h.renderer)) return 'mobile';
  const small = h.screenMinSide > 0 && h.screenMinSide <= SMALL_SCREEN;
  if (h.coarsePointer && h.touch && small) return 'mobile';
  if ((h.coarsePointer || h.touch) && small && SHARED_GPU.test(h.renderer)) return 'mobile';
  return 'desktop';
}

/** Lê o nome real da GPU num contexto WebGL descartável (nunca lança). */
export function readGpuRenderer(): string {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl') || c.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

/**
 * Pistas do navegador atual (vazias fora do navegador). `withGpu` false pula a leitura da GPU (que cria um contexto
 * WebGL descartável): a classificação fica só com o user agent, o toque e o tamanho da tela.
 */
export function readDeviceHints(withGpu = true): DeviceHints {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { renderer: '', userAgent: '', coarsePointer: false, touch: false, screenMinSide: 0 };
  }
  let coarse = false;
  try {
    coarse = !!window.matchMedia?.('(pointer: coarse)').matches;
  } catch {}
  return {
    renderer: withGpu ? readGpuRenderer() : '',
    userAgent: navigator.userAgent || '',
    coarsePointer: coarse,
    touch: (navigator.maxTouchPoints || 0) > 0,
    screenMinSide: Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight)
  };
}

/** O botão do preset Celular só aparece em aparelho mobile (ou se o preset já está em uso, para não esconder o ativo). */
export function mobilePresetVisible(cls: DeviceClass, currentPreset: string): boolean {
  return cls === 'mobile' || currentPreset === 'mobile' || currentPreset === 'auto-mobile';
}

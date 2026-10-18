import * as THREE from 'three';

/** Parte da configuração do renderizador que não é atributo do contexto e precisa ser copiada para o novo. */
type RendererConfig = Pick<
  THREE.WebGLRenderer,
  | 'toneMapping'
  | 'toneMappingExposure'
  | 'outputColorSpace'
  | 'autoClear'
  | 'autoClearColor'
  | 'autoClearDepth'
  | 'autoClearStencil'
  | 'sortObjects'
  | 'localClippingEnabled'
> & { shadowMap: Pick<THREE.WebGLShadowMap, 'enabled' | 'type' | 'autoUpdate' | 'needsUpdate'> };

/** Copia a configuração "de software" (tom, cor, sombras, limpeza) de um renderizador para outro. */
export function copyRendererConfig(from: RendererConfig, to: RendererConfig): void {
  to.toneMapping = from.toneMapping;
  to.toneMappingExposure = from.toneMappingExposure;
  to.outputColorSpace = from.outputColorSpace;
  to.autoClear = from.autoClear;
  to.autoClearColor = from.autoClearColor;
  to.autoClearDepth = from.autoClearDepth;
  to.autoClearStencil = from.autoClearStencil;
  to.sortObjects = from.sortObjects;
  to.localClippingEnabled = from.localClippingEnabled;
  to.shadowMap.enabled = from.shadowMap.enabled;
  to.shadowMap.type = from.shadowMap.type;
  to.shadowMap.autoUpdate = from.shadowMap.autoUpdate;
  // O mapa de sombras é redesenhado no contexto novo já no próximo quadro
  to.shadowMap.needsUpdate = true;
}

/** O antialiasing (MSAA) é atributo do contexto: só muda criando outro renderizador. */
export function needsRendererRecreate(currentAntialias: boolean, wantedAntialias: boolean): boolean {
  return currentAntialias !== wantedAntialias;
}

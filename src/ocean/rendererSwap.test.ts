import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { copyRendererConfig, needsRendererRecreate } from './rendererSwap';

const make = () => ({
  toneMapping: THREE.NoToneMapping as THREE.ToneMapping,
  toneMappingExposure: 1,
  outputColorSpace: THREE.SRGBColorSpace as THREE.ColorSpace,
  autoClear: true,
  autoClearColor: true,
  autoClearDepth: true,
  autoClearStencil: true,
  sortObjects: true,
  localClippingEnabled: false,
  shadowMap: { enabled: false, type: THREE.BasicShadowMap as THREE.ShadowMapType, autoUpdate: true, needsUpdate: false },
});

describe('rendererSwap', () => {
  it('copia a configuração do renderizador', () => {
    const a = make();
    a.toneMapping = THREE.ACESFilmicToneMapping;
    a.toneMappingExposure = 0.7;
    a.outputColorSpace = THREE.LinearSRGBColorSpace;
    a.autoClear = false;
    a.localClippingEnabled = true;
    a.shadowMap.enabled = true;
    a.shadowMap.type = THREE.PCFShadowMap;
    a.shadowMap.autoUpdate = false;
    const b = make();
    copyRendererConfig(a, b);
    expect(b.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(b.toneMappingExposure).toBe(0.7);
    expect(b.outputColorSpace).toBe(THREE.LinearSRGBColorSpace);
    expect(b.autoClear).toBe(false);
    expect(b.localClippingEnabled).toBe(true);
    expect(b.shadowMap).toEqual({ enabled: true, type: THREE.PCFShadowMap, autoUpdate: false, needsUpdate: true });
  });

  it('só recria quando o antialiasing muda', () => {
    expect(needsRendererRecreate(false, true)).toBe(true);
    expect(needsRendererRecreate(true, true)).toBe(false);
  });
});

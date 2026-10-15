// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { FishViewer, getFishThumbnails } from '../src/ui/bestiary/fishPreview';
import { SPC } from '../src/world/fish';

describe('ui/bestiary/fishPreview', () => {
  it('sem WebGL (testes, aparelhos antigos) não gera miniaturas nem quebra', () => {
    expect(getFishThumbnails(SPC.map((s) => s.id)).size).toBe(0);
  });

  it('sem WebGL o visualizador não é criado e a interface cai no ícone SVG', () => {
    expect(FishViewer.create(document.createElement('canvas'), 'atum')).toBeNull();
  });

  it('ignora espécies desconhecidas', () => {
    expect(getFishThumbnails(['nao_existe']).size).toBe(0);
  });
});

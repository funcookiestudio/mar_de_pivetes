// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/net/net', () => ({ isOnline: () => true }));

const { SettingsModal } = await import('../src/components/SettingsModal');

const noop = () => {};
const props = {
  isOpen: true,
  onClose: noop,
  hour: 14.5,
  autoTime: true,
  dayDuration: 300,
  waveHeight: 1.2,
  choppiness: 0.7,
  foam: 0.9,
  autoCamera: false,
  windSpeed: 9.3,
  windDirDeg: 135,
  windAuto: true,
  windGustiness: 0.4,
  onHourChange: noop,
  onAutoTimeChange: noop,
  onDayDurationChange: noop,
  onWaveHeightChange: noop,
  onChoppinessChange: noop,
  onFoamChange: noop,
  onAutoCameraChange: noop,
  onWindSpeedChange: noop,
  onWindDirChange: noop,
  onWindAutoChange: noop,
  onWindGustinessChange: noop,
  onResetTerrainWorld: noop,
  terrainStats: { chunks: 64, edits: 3 },
};

const render = (tab: 'controls' | 'wind' | 'environment' | 'terrain') =>
  renderToStaticMarkup(React.createElement(SettingsModal, { ...props, initialTab: tab }));

describe('SettingsModal online: vento, ondas, hora e mundo são do servidor', () => {
  it('a aba Vento some e quem pede o vento cai em Controles', () => {
    const html = render('wind');
    expect(html).not.toContain('>Vento<');
    expect(html).toContain('Controles &amp; Joysticks');
  });

  it('Mar & Céu: sem hora, duração do dia, ondas, agitação e espuma; fica a opacidade da água e a câmera', () => {
    const html = render('environment');
    for (const t of ['Hora do Dia', 'Altura das Ondas', 'Agitação', 'Densidade de Espuma']) expect(html).not.toContain(t);
    expect(html).toContain('Opacidade da Água');
    expect(html).toContain('do servidor e iguais para todos');
  });

  it('Ilhas: sem gerar, salvar e carregar o mundo; as estatísticas ficam', () => {
    const html = render('terrain');
    expect(html).not.toContain('Gerar Novo Arquipélago');
    expect(html).toContain('Estatísticas do Arquipélago');
  });
});

// @vitest-environment happy-dom
import { createHash } from 'node:crypto';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SettingsModal } from '../src/components/SettingsModal';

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
  currentWindTelemetry: { speed: 9.1, dirDeg: 130, beaufort: 5, pointOfSail: 'Largo' },
};

/**
 * Hash do HTML de cada aba. Gerado antes de dividir `SettingsModal.tsx` em `components/settings/`; provou que a
 * divisão não alterou a interface. Ao mudar uma aba de propósito, atualize o hash correspondente (Todas: a aba Vento virou seção do Ambiente e a barra lateral mudou; Gráficos: agrupada em Desempenho, Mundo e Luz/reflexo/água, com o lens flare em cartão próprio; Ambiente: barra da
 * opacidade da água; Gráficos: ajustes de sombra, reflexo, FPS, distâncias, preset Celular e resolução dinâmica).
 */
const HASHES: Record<string, string> = {
  controls: '4498b653ee1461fbf8275f21cded74598ad50afa',
  graphics: '650c531fbf294e4a0396eb39b9d76510f53bfda8',
  environment: '698fe244df8849864b40bc593e1496a35d7f2900',
  terrain: '5f53a4f96e42a11580329e8be316b269e5ed71cb'
};

const sha1 = (s: string) => createHash('sha1').update(s, 'utf8').digest('hex');

describe('components/SettingsModal', () => {
  for (const tab of ['controls', 'graphics', 'environment', 'terrain'] as const) {
    it(`a aba "${tab}" renderiza o mesmo HTML`, () => {
      const html = renderToStaticMarkup(React.createElement(SettingsModal, { ...props, initialTab: tab }));
      expect(sha1(html)).toBe(HASHES[tab]);
    });
  }

  it('Ambiente junta hora, mar e vento; a aba Vento deixou de existir (quem a pede cai no Ambiente)', () => {
    const env = renderToStaticMarkup(React.createElement(SettingsModal, { ...props, initialTab: 'environment' }));
    expect(env).toContain('Hora do Dia');
    expect(env).toContain('Vento e correntes');
    expect(env).not.toContain('>Vento<'); // sem a entrada própria na barra lateral
    expect(env).toContain('>Ambiente<');
    const wind = renderToStaticMarkup(React.createElement(SettingsModal, { ...props, initialTab: 'wind' }));
    expect(sha1(wind)).toBe(sha1(env));
  });

  it('Gráficos: agrupada por assunto (Desempenho, Mundo, Luz/reflexo/água) com o brilho solar na luz', () => {
    const html = renderToStaticMarkup(React.createElement(SettingsModal, { ...props, initialTab: 'graphics' }));
    const at = (t: string) => html.indexOf(t);
    for (const t of ['Desempenho', 'Mundo', 'Luz, reflexo e água', 'Brilho Solar', 'Qualidade das Sombras', 'Reflexo da Água']) expect(at(t)).toBeGreaterThan(-1);
    expect(at('Desempenho')).toBeLessThan(at('Mundo'));
    expect(at('Mundo')).toBeLessThan(at('Luz, reflexo e água'));
    expect(at('Luz, reflexo e água')).toBeLessThan(at('Brilho Solar'));
    expect(at('Brilho Solar')).toBeGreaterThan(at('Qualidade das Sombras'));
    expect(html).toContain('Lens Flare (Brilho Solar)');
  });

  it('não renderiza nada quando fechado', () => {
    expect(renderToStaticMarkup(React.createElement(SettingsModal, { ...props, isOpen: false }))).toBe('');
  });
});

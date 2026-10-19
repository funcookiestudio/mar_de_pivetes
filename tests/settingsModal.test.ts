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
 * divisão não alterou a interface. Ao mudar uma aba de propósito, atualize o hash correspondente (Ambiente: barra da
 * opacidade da água; Gráficos: ajustes de sombra, reflexo, FPS, distâncias, preset Celular e resolução dinâmica).
 */
const HASHES: Record<string, string> = {
  controls: '7529a8271c43ee792daefb7efd0b4740a467414b',
  graphics: 'cda2f8dee2b565e52bcefe0ca5996cf69beaf436',
  wind: 'd94996ce45ef34c8047e93a5625a0bb0df30a197',
  environment: '57501904e66b7974feb0b424687c0ab847f5b1ee',
  terrain: 'c1478f76ccfcf39c1448b23d5e610dd29999cfc3'
};

const sha1 = (s: string) => createHash('sha1').update(s, 'utf8').digest('hex');

describe('components/SettingsModal', () => {
  for (const tab of ['controls', 'graphics', 'wind', 'environment', 'terrain'] as const) {
    it(`a aba "${tab}" renderiza o mesmo HTML`, () => {
      const html = renderToStaticMarkup(React.createElement(SettingsModal, { ...props, initialTab: tab }));
      expect(sha1(html)).toBe(HASHES[tab]);
    });
  }

  it('não renderiza nada quando fechado', () => {
    expect(renderToStaticMarkup(React.createElement(SettingsModal, { ...props, isOpen: false }))).toBe('');
  });
});

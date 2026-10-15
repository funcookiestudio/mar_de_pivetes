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
 * divisão não alterou a interface. Ao mudar uma aba de propósito, atualize o hash correspondente.
 */
const HASHES: Record<string, string> = {
  controls: '0fa21a910bd41714f52b31092ebcc538e21ab9fc',
  graphics: '57dde5fcad0ddf201b0a1fef5bd24e6eba7b54b2',
  wind: '2a263656fbb4928a20860c02520b35c427d84241',
  environment: '36445fd839cf2f1940bb833ea366cb2875188c30',
  terrain: '74ba16ea8cd1efd373936e97e646003982c2dd83'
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

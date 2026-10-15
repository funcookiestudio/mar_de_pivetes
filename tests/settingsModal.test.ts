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
  controls: '51c3ead17db3a76314e55afd3c666a5d85a4223f',
  graphics: '8d849af6b613cd2cc51d7fe5281d3a84d323020f',
  wind: 'd269b0b74a09da71af60bfc063098c2bc919d6da',
  environment: 'e3751ca33543410d0c95197d8023f996cd080e85',
  terrain: 'd80271d295e901563e5ec3b21bc7e1f4650c4ccb'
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

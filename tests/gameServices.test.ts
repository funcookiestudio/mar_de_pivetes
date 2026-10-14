// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cam, worldScene } from '../src/core/renderer';
import { resetGameServices } from '../src/core/services';
import { GAME, cameraState } from '../src/core/state';
import { Audio } from '../src/core/audio';
import { playerEquipment } from '../src/ship/playerEquipment';
import { shipModel } from '../src/ship/ship';
import { archipelagoTerrain } from '../src/world/archipelago';
import { fishManager } from '../src/world/fish';
import { fishingSystem } from '../src/world/fishing';
import { setWaveHeading, waveHeightAt } from '../src/world/ocean';
import { terrainLOD } from '../src/world/terrain/TerrainLOD';

const press = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, cancelable: true }));

describe('core/services: ciclo de vida dos serviços', () => {
  beforeEach(() => {
    resetGameServices();
    GAME.state = 'PLAY';
    cameraState.fpv = true;
  });
  afterEach(() => {
    cameraState.fpv = false;
    resetGameServices();
  });

  it('resetGameServices troca cada serviço por uma instância nova (as importações enxergam a nova)', () => {
    const before = { shipModel, fishManager, fishingSystem, archipelagoTerrain, playerEquipment, terrainLOD, Audio };
    resetGameServices();
    expect(shipModel).not.toBe(before.shipModel);
    expect(fishManager).not.toBe(before.fishManager);
    expect(fishingSystem).not.toBe(before.fishingSystem);
    expect(archipelagoTerrain).not.toBe(before.archipelagoTerrain);
    expect(playerEquipment).not.toBe(before.playerEquipment);
    expect(terrainLOD).not.toBe(before.terrainLOD);
    expect(Audio).not.toBe(before.Audio);
  });

  it('não vaza objetos na cena global nem na câmera depois de vários ciclos', () => {
    const scene = worldScene.children.length;
    const camera = cam.children.length;
    for (let i = 0; i < 5; i++) resetGameServices();
    expect(worldScene.children.length).toBe(scene);
    expect(cam.children.length).toBe(camera);
  });

  it('o equipamento antigo sai da câmera (antes empilhava lanterna, pá e bomba)', () => {
    const old = playerEquipment;
    resetGameServices();
    expect(cam.children.some((c) => old.shovelGroup && c === old.shovelGroup)).toBe(false);
    expect(playerEquipment).not.toBe(old);
  });

  it('o navio antigo sai da cena e o novo é um modelo completo', () => {
    const oldShip = shipModel.ship;
    worldScene.add(oldShip);
    resetGameServices();
    expect(oldShip.parent).toBeNull();
    expect(shipModel.sails).toHaveLength(5);
    expect(shipModel.ship).not.toBe(oldShip);
  });

  it('a direção das ondas (que segue o vento e vive fora do GameWorld) volta ao zero', () => {
    setWaveHeading(0);
    const baseline = waveHeightAt(37, 91, 1.3);
    setWaveHeading(Math.PI / 2);
    expect(waveHeightAt(37, 91, 1.3)).not.toBeCloseTo(baseline, 3); // girar de fato muda o mar
    resetGameServices();
    expect(waveHeightAt(37, 91, 1.3)).toBeCloseTo(baseline, 10);
  });

  it('o estado da partida também volta ao inicial', () => {
    GAME.hp = 3;
    resetGameServices();
    expect(GAME.hp).toBe(100);
  });
});

describe('world/fishing: controles não se acumulam', () => {
  beforeEach(() => {
    resetGameServices();
    GAME.state = 'PLAY';
    cameraState.fpv = true;
  });
  afterEach(() => {
    cameraState.fpv = false;
    resetGameServices();
  });

  it('apertar F equipa a vara mesmo depois de init() ser chamado várias vezes', () => {
    // Antes: cada init() somava outro conjunto de listeners; com dois conjuntos, F equipava e já guardava a vara.
    // Número PAR de chamadas de propósito: com um número ímpar o `F` alternaria um número ímpar de vezes e o bug passaria.
    fishingSystem.init();
    fishingSystem.init();
    expect(fishingSystem.equipped).toBe(false);
    press('KeyF');
    expect(fishingSystem.equipped).toBe(true);
    press('KeyF');
    expect(fishingSystem.equipped).toBe(false);
  });

  it('disposeInputs remove os controles', () => {
    fishingSystem.init();
    fishingSystem.disposeInputs();
    press('KeyF');
    expect(fishingSystem.equipped).toBe(false);
  });

  it('recriar o sistema solta os controles da instância antiga', () => {
    const old = fishingSystem;
    old.init();
    resetGameServices();
    expect(fishingSystem).not.toBe(old);
    press('KeyF'); // a nova instância ainda não foi iniciada e a antiga não deve reagir
    expect(old.equipped).toBe(false);
    expect(fishingSystem.equipped).toBe(false);
  });
});

describe('core/audio', () => {
  it('dispose pode ser chamado mais de uma vez', () => {
    const a = Audio;
    expect(() => {
      a.dispose();
      a.dispose();
    }).not.toThrow();
  });
});

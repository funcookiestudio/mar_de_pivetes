import { recreateAudio } from './audio';
import { resetGameWorld } from './state';
import { setWaveHeading } from '../world/ocean';
import { recreateShipModel } from '../ship/ship';
import { recreatePlayerEquipment } from '../ship/playerEquipment';
import { recreateArchipelagoTerrain } from '../world/archipelago';
import { recreateFishManager } from '../world/fish';
import { recreateFishingSystem } from '../world/fishing';
import { recreateTerrainLOD } from '../world/terrain/TerrainLOD';

/**
 * Ciclo de vida dos serviços do jogo (navio, terreno, peixes, pesca, equipamento, áudio) e do estado da partida.
 *
 * Cada serviço é uma instância exportada como ligação viva do ES: `recreateX()` descarta a instância atual
 * (listeners, objetos da cena e da câmera, memória de GPU) e cria outra, e todo módulo que importa o serviço passa
 * a ver a nova. Chame `resetGameServices()` quando a partida terminar ou a cena for destruída.
 *
 * A ordem vai de quem depende de mais coisas para quem depende de menos.
 */
export function resetGameServices(): void {
  recreatePlayerEquipment();
  recreateFishingSystem();
  recreateFishManager();
  recreateTerrainLOD();
  recreateArchipelagoTerrain();
  recreateShipModel();
  recreateAudio();
  resetGameWorld();
  setWaveHeading(0); // a direção das ondas segue o vento e vive fora do GameWorld
}

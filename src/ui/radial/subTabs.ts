import { fishingSystem, RODS, CAP } from '../../world/fishing';
import { playerEquipment } from '../../ship/playerEquipment';
import { showOrderToast } from './actions';
import { closeRadialMenu } from './menuView';
import { icon } from './svg';

export const LANTERN_SUB_TABS = [
  { id: 'hand', label: 'Na Mão', fullLabel: 'Empunhar na Mão Esquerda', icon: 'hand' },
  { id: 'belt', label: 'No Cinto', fullLabel: 'Guardar no Cinto', icon: 'belt' }
];

export function getToolsSubTabs() {
  const isShovelDig = playerEquipment.currentTool === 'shovel' && playerEquipment.shovelMode === 'dig';
  const isShovelFill = playerEquipment.currentTool === 'shovel' && playerEquipment.shovelMode === 'fill';
  const isBomb = playerEquipment.currentTool === 'bomb';
  const isPickaxe = playerEquipment.currentTool === 'pickaxe';
  const isNone = playerEquipment.currentTool === 'none';

  return [
    {
      id: 'shovel_dig',
      label: 'Pá: Cavar',
      subLabel: 'Escavar',
      fullLabel: 'Pá de Ferro: Modo Cavar (reduz relevo)',
      icon: 'shovel',
      isEquipped: isShovelDig,
      action: () => {
        playerEquipment.equipTool('shovel', 'dig');
        showOrderToast('Pá equipada no modo Cavar!');
        closeRadialMenu();
      }
    },
    {
      id: 'shovel_fill',
      label: 'Pá: Aterrar',
      subLabel: 'Aterro',
      fullLabel: 'Pá de Ferro: Modo Aterrar (eleva relevo)',
      icon: 'shovel',
      isEquipped: isShovelFill,
      action: () => {
        playerEquipment.equipTool('shovel', 'fill');
        showOrderToast('Pá equipada no modo Aterrar!');
        closeRadialMenu();
      }
    },
    {
      id: 'pickaxe',
      label: 'Picareta',
      subLabel: 'Pedra',
      fullLabel: 'Picareta: quebra pedra onde a pá não entra',
      icon: 'pickaxe',
      isEquipped: isPickaxe,
      action: () => {
        playerEquipment.equipTool('pickaxe');
        showOrderToast('Picareta na mão: quebre a pedra!');
        closeRadialMenu();
      }
    },
    {
      id: 'bomb',
      label: 'Bomba',
      subLabel: 'Arremesso',
      fullLabel: 'Bomba Naval: Arremessar e Explodir crateras',
      icon: 'bomb',
      isEquipped: isBomb,
      action: () => {
        playerEquipment.equipTool('bomb');
        showOrderToast('Bomba naval armada para arremesso!');
        closeRadialMenu();
      }
    },
    {
      id: 'unequip',
      label: 'Guardar',
      subLabel: 'Mãos Livres',
      fullLabel: 'Guardar ferramentas (Mãos livres)',
      icon: 'hand',
      isEquipped: isNone,
      action: () => {
        playerEquipment.equipTool('none');
        showOrderToast('Ferramentas guardadas!');
        closeRadialMenu();
      }
    }
  ];
}

export function getFishingRodSubTabs() {
  const curIdx = (fishingSystem && typeof fishingSystem.currentRodIdx === 'number') ? fishingSystem.currentRodIdx : 0;
  const isEquipped = !!(fishingSystem && fishingSystem.equipped);

  const shortNames = [
    '1. Cana',
    '2. Aveleira',
    '3. Bambu',
    '4. Freixo',
    '5. Carretel',
    '6. Molinete',
    '7. C-Mestre',
    '8. Oficial',
    '9. Imediato',
    '10. Capitão'
  ];

  return RODS.map((rod, idx) => {
    const isThisEquipped = isEquipped && curIdx === idx;
    const capVal = CAP[idx] || 1.5;
    const capStr = capVal >= 1000 ? '1 t' : `${capVal} kg`;

    return {
      id: `rod_${idx}`,
      rodIdx: idx,
      n: idx + 1,
      label: shortNames[idx] || `${idx + 1}. ${rod.n}`,
      subLabel: capStr,
      fullLabel: `${rod.n} (Capacidade: até ${capStr})`,
      icon: 'rod',
      isEquipped: isThisEquipped
    };
  });
}

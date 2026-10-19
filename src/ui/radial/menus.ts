import { anchorState, ladderState, cameraState, GAME, interactionState, BACKPACK_SIZE } from '../../core/state';
import { setFpv } from '../../player/playerController';
import { shipModel } from '../../ship/ship';
import { setLantern } from '../../ship/lantern';
import { fishingSystem, RODS, CAP } from '../../world/fishing';
import { bestiaryStore } from '../bestiaryStore';
import { playerEquipment } from '../../ship/playerEquipment';
import { Audio } from '../../core/audio';
import { radial } from './state';
import { commandedAnchor, orderAnchor, orderHelm, showOrderToast } from './actions';
import { closeRadialMenu, renderRadialMenu } from './menuView';
import { LANTERN_SUB_TABS, getFishingRodSubTabs, getToolsSubTabs } from './subTabs';
import { icon } from './svg';

export const SAIL_SUB_TABS = [
  { id: 'front', label: 'Proa', fullLabel: 'Vela da Proa (Bujarrona)', icon: 'jib' },
  { id: 'grande', label: 'Grande', fullLabel: 'Vela Grande (Mastro Principal)', icon: 'sail' },
  { id: 'gavea', label: 'Gávea', fullLabel: 'Vela da Gávea (Mastro Principal)', icon: 'midsail' },
  { id: 'joanete', label: 'Joanete', fullLabel: 'Vela do Joanete (Mastro Principal)', icon: 'topsail' },
  { id: 'rear', label: 'Popa', fullLabel: 'Vela da Popa (Mezena)', icon: 'jibr' }
];

export const RIG_SUB_TABS = [
  { id: 'front', label: 'Proa', fullLabel: 'Verga da Proa (Bujarrona)', icon: 'jib' },
  { id: 'main', label: 'Mastro', fullLabel: 'Vergas do Mastro Principal', icon: 'sail' },
  { id: 'rear', label: 'Popa', fullLabel: 'Verga da Popa (Mezena)', icon: 'jibr' }
];

export const MENUS: Record<string, any> = {
  main: {
    title: 'ORDENS DO CAPITÃO',
    items: [
      {
        id: 'anchor',
        label: 'Âncora',
        icon: 'anchor',
        desc: 'Baixar ou içar a âncora do galeão',
        action: () => {
          const down = commandedAnchor() > 0.5 ? 0 : 1;
          orderAnchor(down);
          Audio.play(down ? 'anchor_drop' : 'anchor_raise');
          showOrderToast('Capitão ordenou: ' + (down ? 'Baixar Âncora!' : 'Subir Âncora!'));
          closeRadialMenu();
        }
      },
      {
        id: 'sails_up',
        label: 'Içar 100%',
        icon: 'sail',
        desc: 'Abre 100% das velas para velocidade máxima',
        subType: 'sail_hoist',
        hoistVal: 1,
        actionName: 'Içar 100%',
        subTabs: SAIL_SUB_TABS
      },
      {
        id: 'sails_half',
        label: 'Meia Vela',
        icon: 'sailh',
        desc: 'Abre 50% das velas para navegação moderada',
        subType: 'sail_hoist',
        hoistVal: 0.5,
        actionName: 'Meia Vela (50%)',
        subTabs: SAIL_SUB_TABS
      },
      {
        id: 'sails_down',
        label: 'Arriar Velas',
        icon: 'saild',
        desc: 'Recolhe todas as velas (0% velocidade)',
        subType: 'sail_hoist',
        hoistVal: 0,
        actionName: 'Arriar Velas',
        subTabs: SAIL_SUB_TABS
      },
      {
        id: 'toggle_lanterns',
        label: 'Furtividade',
        icon: 'lantern',
        desc: 'Liga ou apaga todas as lanternas do navio simultaneamente',
        action: () => {
          if (shipModel && shipModel.lanterns) {
            const anyOn = shipModel.lanterns.some((l: any) => l.on);
            const targetOn = !anyOn;
            shipModel.lanterns.forEach((l) => setLantern(l, targetOn));
            showOrderToast('Capitão ordenou: Modo Furtivo ' + (anyOn ? 'ATIVADO (luzes apagadas)' : 'DESATIVADO (luzes acesas)'));
          }
          closeRadialMenu();
        }
      },
      {
        id: 'rigs_port',
        label: 'Vergas (Esq)',
        icon: 'arrl',
        desc: 'Gira as vergas a Bombordo (Esquerda)',
        subType: 'rig_rot',
        dir: 'port',
        actionName: 'Vergas a Bombordo',
        subTabs: RIG_SUB_TABS
      },
      {
        id: 'rigs_center',
        label: 'Vergas (Centro)',
        icon: 'center',
        desc: 'Centraliza todas as vergas a 0°',
        subType: 'rig_rot',
        dir: 'center',
        actionName: 'Centralizar Vergas',
        subTabs: RIG_SUB_TABS
      },
      {
        id: 'rigs_star',
        label: 'Vergas (Dir)',
        icon: 'arrr',
        desc: 'Gira as vergas a Estibordo (Direita)',
        subType: 'rig_rot',
        dir: 'starboard',
        actionName: 'Vergas a Estibordo',
        subTabs: RIG_SUB_TABS
      },
      {
        id: 'repair_hull',
        label: 'Reparar Casco',
        icon: 'gear',
        desc: 'Repara o casco e, depois, o velame (custa madeira, requer âncora)',
        action: () => {
          if (anchorState.t <= 0.5) {
            showOrderToast('Capitão: Preciso fundear para reparar!');
            return;
          }
          if (GAME.wood < 5) {
            showOrderToast('Capitão: Precisamos de mais madeira!');
            return;
          }
          if (GAME.hp >= 100 && GAME.rig >= 100) {
            showOrderToast('Capitão: O casco já está perfeito!');
            return;
          }
          GAME.isRepairing = true;
          showOrderToast('Capitão: Iniciando reparos...');
          closeRadialMenu();
        }
      }
    ]
  },
  submenus: {
    parent: 'main',
    title: 'CATEGORIAS DE ORDENS',
    items: [
      { id: 'anc_menu', label: 'Âncora', icon: 'anchor', desc: 'Opções de âncora', target: 'anchor' },
      { id: 'helm_menu', label: 'Leme', icon: 'center', desc: 'Prende o leme a bombordo, boreste ou ao centro', target: 'helm' },
      { id: 'lad_menu', label: 'Escada', icon: 'ancd', desc: 'Opções da escada', target: 'ladder' },
      { id: 'sail_menu', label: 'Velas', icon: 'sail', desc: 'Abertura das velas', target: 'sails' },
      { id: 'rig_menu', label: 'Vergas', icon: 'center', desc: 'Rotação das vergas', target: 'rigs' },
      { id: 'cam_menu', label: 'Câmera / Luz', icon: 'eye', desc: 'Opções de visão e lanternas', target: 'camera' }
    ]
  },
  anchor: {
    parent: 'submenus',
    title: 'ORDENS: ÂNCORA',
    items: [
      {
        id: 'anc_drop',
        label: 'Baixar Âncora',
        icon: 'ancd',
        desc: 'Solta a âncora até o fundo do oceano',
        action: () => {
          orderAnchor(1);
          Audio.play('anchor_drop');
          showOrderToast('Capitão ordenou: Baixar Âncora!');
          closeRadialMenu();
        }
      },
      {
        id: 'anc_raise',
        label: 'Subir Âncora',
        icon: 'ancu',
        desc: 'Recolhe a âncora para navegar',
        action: () => {
          orderAnchor(0);
          Audio.play('anchor_raise');
          showOrderToast('Capitão ordenou: Subir Âncora!');
          closeRadialMenu();
        }
      }
    ]
  },
  helm: {
    parent: 'submenus',
    title: 'ORDENS: LEME',
    items: [
      {
        id: 'helm_port',
        label: 'Leme a Bombordo',
        icon: 'ancu',
        desc: 'Prende o leme a bombordo (esquerda); A/D ou o analógico soltam',
        action: () => {
          orderHelm(-0.6);
          showOrderToast('Capitão ordenou: Leme a Bombordo!');
          closeRadialMenu();
        }
      },
      {
        id: 'helm_center',
        label: 'Centrar Leme',
        icon: 'center',
        desc: 'Leme ao centro, navegação em linha reta',
        action: () => {
          orderHelm(0);
          showOrderToast('Capitão ordenou: Leme ao Centro!');
          closeRadialMenu();
        }
      },
      {
        id: 'helm_starboard',
        label: 'Leme a Boreste',
        icon: 'ancd',
        desc: 'Prende o leme a boreste (direita); A/D ou o analógico soltam',
        action: () => {
          orderHelm(0.6);
          showOrderToast('Capitão ordenou: Leme a Boreste!');
          closeRadialMenu();
        }
      }
    ]
  },
  ladder: {
    parent: 'submenus',
    title: 'ORDENS: ESCADA',
    items: [
      {
        id: 'lad_down',
        label: 'Baixar Escada',
        icon: 'ancd',
        desc: 'Baixa as escadas laterais',
        action: () => {
          ladderState.t = 1;
          showOrderToast('Capitão ordenou: Baixar Escadas!');
          closeRadialMenu();
        }
      },
      {
        id: 'lad_raise',
        label: 'Subir Escada',
        icon: 'ancu',
        desc: 'Recolhe as escadas laterais',
        action: () => {
          ladderState.t = 0;
          showOrderToast('Capitão ordenou: Subir Escadas!');
          closeRadialMenu();
        }
      }
    ]
  },
  sails: {
    parent: 'submenus',
    title: 'ORDENS: VELAS',
    items: [
      {
        id: 's100',
        label: 'Içar 100%',
        icon: 'sail',
        desc: 'Abre 100% das velas',
        subType: 'sail_hoist',
        hoistVal: 1,
        actionName: 'Içar 100%',
        subTabs: SAIL_SUB_TABS
      },
      {
        id: 's50',
        label: 'Meia Vela',
        icon: 'sailh',
        desc: 'Abre 50% das velas',
        subType: 'sail_hoist',
        hoistVal: 0.5,
        actionName: 'Meia Vela (50%)',
        subTabs: SAIL_SUB_TABS
      },
      {
        id: 's0',
        label: 'Arriar Velas',
        icon: 'saild',
        desc: 'Recolhe 100% das velas',
        subType: 'sail_hoist',
        hoistVal: 0,
        actionName: 'Arriar Velas',
        subTabs: SAIL_SUB_TABS
      },
      { id: 'rigs', label: 'Girar Vergas', icon: 'center', desc: 'Orientação do ângulo do vento', target: 'rigs' }
    ]
  },
  rigs: {
    parent: 'sails',
    title: 'ORDENS: GIRAR VERGAS',
    items: [
      {
        id: 'rot_port',
        label: 'Girar Bombordo',
        icon: 'arrl',
        desc: 'Gira as vergas a Bombordo',
        subType: 'rig_rot',
        dir: 'port',
        actionName: 'Girar a Bombordo',
        subTabs: RIG_SUB_TABS
      },
      {
        id: 'rot_center',
        label: 'Centralizar',
        icon: 'center',
        desc: 'Centraliza todas as vergas a 0°',
        subType: 'rig_rot',
        dir: 'center',
        actionName: 'Centralizar Vergas',
        subTabs: RIG_SUB_TABS
      },
      {
        id: 'rot_starboard',
        label: 'Girar Estibordo',
        icon: 'arrr',
        desc: 'Gira as vergas a Estibordo',
        subType: 'rig_rot',
        dir: 'starboard',
        actionName: 'Girar a Estibordo',
        subTabs: RIG_SUB_TABS
      }
    ]
  },
  camera: {
    parent: 'submenus',
    title: 'ORDENS: VISÃO & LUZES',
    items: [
      {
        id: 'cam_free',
        label: 'Olhar Livre',
        icon: 'eye',
        desc: 'Câmera livre ao redor do navio',
        action: () => {
          interactionState.tFree = !interactionState.tFree;
          showOrderToast('Capitão: ' + (interactionState.tFree ? 'Olhar livre ativado' : 'Olhar livre desativado'));
          closeRadialMenu();
        }
      },
      {
        id: 'cam_orbit',
        label: 'Visão Orbital',
        icon: 'cam',
        desc: 'Visão orbital em terceira pessoa',
        action: () => {
          setFpv(false);
          showOrderToast('Mudando para Câmera Orbital');
          closeRadialMenu();
        }
      },
      {
        id: 'toggle_lanterns',
        label: 'Furtividade',
        icon: 'lantern',
        desc: 'Liga ou apaga as lanternas do navio simultaneamente',
        action: () => {
          if (shipModel && shipModel.lanterns) {
            const anyOn = shipModel.lanterns.some((l: any) => l.on);
            const targetOn = !anyOn;
            shipModel.lanterns.forEach((l) => setLantern(l, targetOn));
            showOrderToast('Capitão ordenou: Modo Furtivo ' + (anyOn ? 'ATIVADO (luzes apagadas)' : 'DESATIVADO (luzes acesas)'));
          }
          closeRadialMenu();
        }
      }
    ]
  },
  inventory: {
    title: 'INVENTÁRIO DO EXPLORADOR',
    get items() {
      const off = !cameraState.fpv;
      return [
        {
          id: 'backpack',
          label: 'Mochila',
          icon: 'bag',
          desc: 'Sua mochila de expedição',
          target: 'backpack_slots'
        },
        {
          id: 'bestiary',
          label: 'Bestiário',
          icon: 'book',
          disabled: false,
          desc: 'Diário de bordo e observação de espécies marinhas',
          action: () => {
            bestiaryStore.open();
            closeRadialMenu();
          }
        },
        {
          id: 'tools',
          get label() {
            if (off) return 'Ferramentas (Desativada)';
            if (!playerEquipment) return 'Ferramentas';
            if (playerEquipment.currentTool === 'shovel') {
              return playerEquipment.shovelMode === 'dig' ? 'Pá: Cavar' : 'Pá: Aterrar';
            } else if (playerEquipment.currentTool === 'pickaxe') {
              return 'Picareta';
            } else if (playerEquipment.currentTool === 'bomb') {
              return 'Bomba Naval';
            }
            return 'Ferramentas';
          },
          get icon() {
            if (playerEquipment?.currentTool === 'bomb') return 'bomb';
            if (playerEquipment?.currentTool === 'pickaxe') return 'pickaxe';
            return 'shovel';
          },
          get disabled() {
            return off;
          },
          get desc() {
            if (off) return 'Desativada na Câmera Livre (entre em FPV para usar ferramentas)';
            if (!playerEquipment) return 'Ferramentas de relevo e escavação';
            const cur = playerEquipment.currentTool === 'shovel' 
              ? (playerEquipment.shovelMode === 'dig' ? 'Pá (Cavar)' : 'Pá (Aterrar)') 
              : playerEquipment.currentTool === 'pickaxe' ? 'Picareta'
              : playerEquipment.currentTool === 'bomb' ? 'Bomba Naval' : 'Nenhuma';
            return `Equipada: ${cur}. Clique para alternar ou escolha uma ferramenta ao redor.`;
          },
          subType: 'tool_select',
          get subTabs() {
            if (off) return [];
            return getToolsSubTabs();
          },
          action: () => {
            if (off) {
              showOrderToast('🛠️ Ferramentas desativadas na Câmera Livre (mude para FPV com V)');
              closeRadialMenu();
              return;
            }
            if (playerEquipment) {
              if (playerEquipment.currentTool === 'none') {
                playerEquipment.equipTool('shovel', 'dig');
                showOrderToast('Pá equipada no modo Cavar!');
              } else if (playerEquipment.currentTool === 'shovel' && playerEquipment.shovelMode === 'dig') {
                playerEquipment.equipTool('shovel', 'fill');
                showOrderToast('Pá equipada no modo Aterrar!');
              } else if (playerEquipment.currentTool === 'shovel') {
                playerEquipment.equipTool('pickaxe');
                showOrderToast('Picareta na mão: quebre a pedra!');
              } else if (playerEquipment.currentTool === 'pickaxe') {
                playerEquipment.equipTool('bomb');
                showOrderToast('Bomba naval armada para arremesso!');
              } else {
                playerEquipment.equipTool('none');
                showOrderToast('Ferramentas guardadas!');
              }
            }
            closeRadialMenu();
          }
        },
        {
          id: 'fishing_rod',
          get label() {
            if (off) return 'Vara (Desativada)';
            const isEquipped = !!(fishingSystem && fishingSystem.equipped);
            return isEquipped ? 'Guardar Vara' : 'Vara de Pesca';
          },
          icon: 'rod',
          get disabled() {
            return off;
          },
          get desc() {
            if (off) return 'Desativada na Câmera Livre (entre em FPV para pescar)';
            const curIdx = (fishingSystem && typeof fishingSystem.currentRodIdx === 'number') ? fishingSystem.currentRodIdx : 0;
            const rodName = RODS[curIdx] ? RODS[curIdx].n : 'Cana crua';
            const capVal = CAP[curIdx] || 1.5;
            const capStr = capVal >= 1000 ? '1 t' : `${capVal} kg`;
            const isEquipped = !!(fishingSystem && fishingSystem.equipped);
            if (isEquipped) {
              return `Equipada: ${rodName} (até ${capStr}). Clique para guardar ou escolha uma das 10 ao redor.`;
            }
            return `Última: ${rodName} (até ${capStr}). Clique para equipar ou escolha uma das 10 ao redor.`;
          },
          subType: 'rod_select',
          subRingMode: 'fullCircle',
          get subTabs() {
            if (off) return [];
            return getFishingRodSubTabs();
          },
          action: () => {
            if (off) {
              showOrderToast('Vara de pesca desativada na Câmera Livre (mude para FPV com V)');
              closeRadialMenu();
              return;
            }
            if (fishingSystem) {
              const curIdx = (typeof fishingSystem.currentRodIdx === 'number') ? fishingSystem.currentRodIdx : 0;
              const rodName = RODS[curIdx] ? RODS[curIdx].n : 'Cana crua';
              if (fishingSystem.equipped) {
                fishingSystem.unequip();
                showOrderToast(`${rodName} guardada!`);
              } else {
                fishingSystem.equipRod(curIdx);
                showOrderToast(`${rodName} equipada!`);
              }
            }
            closeRadialMenu();
          }
        },
        {
          id: 'lantern',
          get label() {
            if (off) return 'Lanterna (Desativada)';
            if (!playerEquipment) return 'Lanterna';
            return playerEquipment.lanternOn ? 'Lanterna (Acesa)' : 'Lanterna (Apagada)';
          },
          get icon() {
            return (playerEquipment && playerEquipment.lanternOn) ? 'lantern' : 'lamp0';
          },
          get disabled() {
            return off;
          },
          get desc() {
            if (off) return 'Desativada na Câmera Livre (entre em FPV para usar lanterna)';
            if (!playerEquipment) return 'Lanterna de exploração';
            const pos = playerEquipment.lanternMode === 'hand' ? 'na mão esquerda' : 'guardada no cinto';
            if (playerEquipment.lanternOn) {
              return `Lanterna acesa (${pos}). Clique para apagar ou alterne entre mão e cinto ao redor.`;
            }
            return `Lanterna apagada (${pos}). Clique para acender ou alterne entre mão e cinto ao redor.`;
          },
          subType: 'lantern_equip',
          get subTabs() {
            if (off) return [];
            return LANTERN_SUB_TABS;
          },
          action: () => {
            if (off) {
              showOrderToast('Lanterna desativada na Câmera Livre (mude para FPV com V)');
              closeRadialMenu();
              return;
            }
            if (playerEquipment) {
              playerEquipment.toggleLanternPower();
              showOrderToast(playerEquipment.lanternOn ? 'Lanterna acesa!' : 'Lanterna apagada!');
            }
            closeRadialMenu();
          }
        },
        {
          id: 'spyglass',
          get label() {
            if (off) return 'Luneta (Desativada)';
            if (!playerEquipment) return 'Luneta Náutica';
            return playerEquipment.isSpyglassActive() ? 'Guardar Luneta' : 'Luneta Náutica';
          },
          icon: 'spy',
          get disabled() {
            return off;
          },
          get desc() {
            if (off) return 'Desativada na Câmera Livre (entre em FPV para usar luneta)';
            if (!playerEquipment) return 'Luneta náutica de longo alcance';
            return playerEquipment.isSpyglassActive()
              ? 'Mirando pela luneta com a mão direita (zoom 4x). Clique para recolher.'
              : 'Segure com a mão direita para avistar ilhas e recifes distantes (zoom 4x).';
          },
          action: () => {
            if (off) {
              showOrderToast('Luneta desativada na Câmera Livre (mude para FPV com V)');
              closeRadialMenu();
              return;
            }
            if (playerEquipment) {
              playerEquipment.toggleSpyglass();
              showOrderToast(playerEquipment.isSpyglassActive() ? 'Mirando pela Luneta Náutica (zoom 4x)' : 'Luneta recolhida');
            }
            closeRadialMenu();
          }
        },
        {
          id: 'cam_toggle',
          get label() {
            return cameraState.fpv ? 'Visão Orbital' : 'Primeira Pessoa';
          },
          get icon() {
            return cameraState.fpv ? 'cam' : 'eye';
          },
          get desc() {
            return cameraState.fpv ? 'Alterna para a visão orbital (terceira pessoa)' : 'Entra na visão em primeira pessoa (FPV)';
          },
          action: () => {
            setFpv(!cameraState.fpv);
            showOrderToast(cameraState.fpv ? 'Primeira Pessoa (FPV)' : 'Visão Orbital');
            closeRadialMenu();
          }
        }
      ];
    }
  },
  backpack_slots: {
    parent: 'inventory',
    get title() { return `MOCHILA (${GAME.backpack.length}/${BACKPACK_SIZE})`; },
    get items() {
      const items: any[] = [];
      for (let i = 0; i < BACKPACK_SIZE; i++) {
        const fish = GAME.backpack[i];
        if (fish) {
          const isConfirming = radial.discardConfirmIdx === i;
          const fishCol = (fish.tier === 3 || fish.speciesId % 3 === 2) ? 'k' : (fish.tier === 2 || fish.speciesId % 3 === 1) ? 'o' : 's';
          items.push({
            id: `slot_${fish.id}`,
            label: isConfirming ? 'Confirmar?' : fish.name,
            icon: isConfirming ? 'trash' : ('fish' + fishCol),
            hot: isConfirming,
            desc: isConfirming 
              ? `Clique novamente para descartar este ${fish.name}` 
              : `${(fish.weight < 1 ? (fish.weight * 1000).toFixed(0) + ' g' : fish.weight.toFixed(1) + ' kg')}`,
            action: () => {
              if (isConfirming) {
                GAME.backpack.splice(i, 1);
                showOrderToast(`${fish.name} descartado.`);
                radial.discardConfirmIdx = -1;
                radial.selectedIndex = -1;
                radial.selectedSubIndex = -1;
                radial.isSubRingActive = false;
                renderRadialMenu();
              } else {
                radial.discardConfirmIdx = i;
                showOrderToast(`Clique novamente para descartar ${fish.name}`);
                renderRadialMenu();
              }
            }
          });
        } else {
          items.push({
            id: `empty_${i}`,
            label: 'Vazio',
            icon: 'empty',
            desc: 'Espaço livre',
            action: () => {
              radial.discardConfirmIdx = -1;
              radial.selectedIndex = -1;
              radial.selectedSubIndex = -1;
              radial.isSubRingActive = false;
              showOrderToast('Este slot está vazio.');
            }
          });
        }
      }
      return items;
    }
  }
};

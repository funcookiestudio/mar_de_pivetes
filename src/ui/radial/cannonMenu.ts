import { CANNON_CTRL, ELEV_PRESETS, AZIMUTH_PRESETS, Battery } from '../../combat/cannon/cannonState';
import { AMMO } from '../../combat/cannon/ammo';
import {
  registerRadialMenu,
  registerRadialIcons,
  openRadialMenu,
  closeRadialMenu,
  showOrderToast,
  isRadialMenuOpen,
  getActiveRadialMenu
} from '../radialOrders';
import { IC as SVG_IC } from '../svgIcons';
import { GAME } from '../../core/state';

export const CANNON_ICONS: Record<string, [string, string][]> = {
  cannon: [
    ['3,10 18,8 18,13 3,14', 'd'],
    ['3,10 18,8 17,10.5 3,12', 'm'],
    ['18,7.5 21,7.5 21,13.5 18,13.5', 'k'],
    ['1,10.5 3,10.5 3,13.5 1,13.5', 'd'],
    ['4,14 17,14 15,19 3,19', 'w'],
    ['4,15 15,15 14,19 3,19', 'n'],
    ['5,17 9,17 11,20 9,23 5,23 3,20', 'd'],
    ['6.5,18.5 7.5,18.5 8.5,20 7.5,21.5 6.5,21.5 5.5,20', 'k'],
    ['6.8,19.5 7.2,19.5 7.2,20.5 6.8,20.5', 'g']
  ],
  ball: [
    ['8,4 16,4 21,9 21,15 16,20 8,20 3,15 3,9', 'd'],
    ['8,4 16,4 18,8 12,8 6,8 3,9', 'm'],
    ['6,8 12,8 14,13 8,14 4,11', 'k'],
    ['8,6 11,6 10,8 7,8', 'w'],
    ['8,14 14,13 18,15 16,20 8,20 5,16', 'd']
  ],
  chain: [
    ['2,8 6,6 8,9 7,14 3,15 1,12', 'd'],
    ['3,7 6,6 7,10 4,11', 'm'],
    ['3,8 5,8 5,10 3,10', 'k'],
    ['16,10 18,7 22,9 23,13 20,16 17,15', 'd'],
    ['18,7 21,8 21,12 18,11', 'm'],
    ['19,9 21,9 20,11 18,11', 'k'],
    ['6.5,10 17.5,11 17.5,13.5 6.5,12.5', 'k'],
    ['8.5,9.5 15.5,10.5 15.5,14 8.5,13', 'm']
  ],
  grape: [
    ['9,3 15,3 17,7 15,11 9,11 7,7', 'd'],
    ['10,4 14,4 13,8 9,8', 'm'],
    ['11,5 13,5 12,7 10,7', 'k'],
    ['3,11 9,11 11,15 9,19 3,19 1,15', 'd'],
    ['4,12 8,12 7,16 3,16', 'm'],
    ['15,11 21,11 23,15 21,19 15,19 13,15', 'd'],
    ['16,12 20,12 19,16 15,16', 'm'],
    ['9,10 15,10 17,14 15,18 9,18 7,14', 'k'],
    ['10,11 14,11 13,15 9,15', 'g'],
    ['2,14.5 22,14.5 21,16.5 3,16.5', 'w']
  ],
  charge: [
    ['6,7 18,7 20,19 4,19', 'w'],
    ['8,7 16,7 17,19 7,19', 'n'],
    ['5.5,9 18.5,9 18.8,11.5 5.2,11.5', 'd'],
    ['4.5,15 19.5,15 19.8,17.5 4.2,17.5', 'd'],
    ['12,1 15,6 10,5', 'o'],
    ['12,2 14,6 11,6', 'y'],
    ['8,3 11,7 7,6', 'r'],
    ['16,3 17,7 13,6', 'g']
  ],
  side: [
    ['12,2 18,8 18,19 12,22 6,19 6,8', 'w'],
    ['12,3.5 16,8.5 16,18 12,20 8,18 8,8.5', 'n'],
    ['11,4 13,4 13,19 11,19', 'c'],
    ['2,10 6,10 6,12 2,12', 'd'],
    ['1,9.5 3,9.5 3,12.5 1,12.5', 'k'],
    ['2,15 6,15 6,17 2,17', 'd'],
    ['1,14.5 3,14.5 3,17.5 1,17.5', 'k'],
    ['18,10 22,10 22,12 18,12', 'd'],
    ['21,9.5 23,9.5 23,12.5 21,12.5', 'k'],
    ['18,15 22,15 22,17 18,17', 'd'],
    ['21,14.5 23,14.5 23,17.5 21,17.5', 'k']
  ]
};

// Registra ícones para SVG e radial menu
registerRadialIcons(CANNON_ICONS);
Object.assign(SVG_IC, CANNON_ICONS);

const AMMO_ICONS = ['ball', 'chain', 'grape'];
const CHARGE_LABELS = ['Fraca', 'Normal', 'Forte'];
const BATTERY_SUBTABS: { id: string; battery: Battery; label: string; fullLabel: string; icon: string }[] = [
  { id: 'bat_port', battery: 'port', label: 'Bombordo', fullLabel: 'Bombordo (BB)', icon: 'side' },
  { id: 'bat_both', battery: 'both', label: 'Ambos', fullLabel: 'Ambos os Bordos', icon: 'side' },
  { id: 'bat_starboard', battery: 'starboard', label: 'Estibordo', fullLabel: 'Estibordo (EB)', icon: 'side' }
];
const ELEV_LABELS = ['Baixa (5°)', 'Média (12°)', 'Alta (25°)'];
const AZIMUTH_LABELS = ['Esquerda (-45°)', 'Centro (0°)', 'Direita (+45°)'];

export const CANNON_MENU_DEF = {
  title: 'ORDENS: CANHÕES',
  items: [
    {
      id: 'cannon_mode',
      get label() {
        return CANNON_CTRL.active ? 'Modo Canhão: Ligado' : 'Modo Canhão: Desligado';
      },
      icon: 'cannon',
      desc: 'Alterna a prontidão e disparo da artilharia',
      action: () => {
        CANNON_CTRL.active = !CANNON_CTRL.active;
        showOrderToast(`💥 Modo Canhão: ${CANNON_CTRL.active ? 'LIGADO' : 'DESLIGADO'}!`);
        closeRadialMenu();
      }
    },
    {
      id: 'ammo',
      label: 'Munição',
      icon: 'ball',
      desc: 'Tipo de munição disparada pelos canhões',
      subTabs: AMMO.map((ammoConfig, i) => ({
        id: `ammo_${i}`,
        label: ammoConfig.n,
        fullLabel: `Munição ${ammoConfig.n}`,
        icon: AMMO_ICONS[i] || 'ball',
        get isEquipped() {
          return CANNON_CTRL.ammo === i;
        },
        action: () => {
          CANNON_CTRL.ammo = i;
          showOrderToast(`💣 Munição selecionada: ${ammoConfig.n}!`);
          closeRadialMenu();
        }
      })),
      action: () => {
        CANNON_CTRL.ammo = (CANNON_CTRL.ammo + 1) % AMMO.length;
        showOrderToast(`💣 Munição selecionada: ${AMMO[CANNON_CTRL.ammo].n}!`);
        closeRadialMenu();
      }
    },
    {
      id: 'charge',
      label: 'Carga',
      icon: 'charge',
      desc: 'Quantidade de pólvora por disparo',
      subTabs: CHARGE_LABELS.map((lbl, i) => ({
        id: `charge_${i}`,
        label: lbl,
        fullLabel: `Carga de Pólvora ${lbl}`,
        icon: 'charge',
        get isEquipped() {
          return CANNON_CTRL.charge === i;
        },
        action: () => {
          CANNON_CTRL.charge = i;
          showOrderToast(`🔥 Carga de pólvora: ${lbl}!`);
          closeRadialMenu();
        }
      })),
      action: () => {
        CANNON_CTRL.charge = (CANNON_CTRL.charge + 1) % CHARGE_LABELS.length;
        showOrderToast(`🔥 Carga de pólvora: ${CHARGE_LABELS[CANNON_CTRL.charge]}!`);
        closeRadialMenu();
      }
    },
    {
      id: 'battery',
      label: 'Bordo',
      icon: 'side',
      desc: 'Baterias de artilharia ativas (bombordo / estibordo)',
      subTabs: BATTERY_SUBTABS.map((b) => ({
        id: b.id,
        label: b.label,
        fullLabel: b.fullLabel,
        icon: b.icon,
        get isEquipped() {
          return CANNON_CTRL.battery === b.battery;
        },
        action: () => {
          CANNON_CTRL.battery = b.battery;
          showOrderToast(`⚓ Bordo dos canhões: ${b.label}!`);
          closeRadialMenu();
        }
      })),
      action: () => {
        const nextIdx = (BATTERY_SUBTABS.findIndex((b) => b.battery === CANNON_CTRL.battery) + 1) % BATTERY_SUBTABS.length;
        CANNON_CTRL.battery = BATTERY_SUBTABS[nextIdx].battery;
        showOrderToast(`⚓ Bordo dos canhões: ${BATTERY_SUBTABS[nextIdx].label}!`);
        closeRadialMenu();
      }
    },
    {
      id: 'elev',
      label: 'Elevação',
      icon: 'cannon',
      desc: 'Ângulo de elevação vertical dos canos',
      subTabs: ELEV_PRESETS.map((deg, i) => ({
        id: `elev_${i}`,
        label: ELEV_LABELS[i],
        fullLabel: `Elevação ${ELEV_LABELS[i]}`,
        icon: 'cannon',
        get isEquipped() {
          return CANNON_CTRL.elevDeg === deg;
        },
        action: () => {
          CANNON_CTRL.elevDeg = deg;
          showOrderToast(`📐 Elevação do canhão: ${deg}°!`);
          closeRadialMenu();
        }
      })),
      action: () => {
        const curIdx = ELEV_PRESETS.indexOf(CANNON_CTRL.elevDeg);
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % ELEV_PRESETS.length : 0;
        CANNON_CTRL.elevDeg = ELEV_PRESETS[nextIdx];
        showOrderToast(`📐 Elevação do canhão: ${ELEV_PRESETS[nextIdx]}°!`);
        closeRadialMenu();
      }
    },
    {
      id: 'azimute',
      label: 'Azimute',
      icon: 'cannon',
      desc: 'Orientação lateral dos canhões',
      subTabs: AZIMUTH_PRESETS.map((deg, i) => ({
        id: `azimute_${i}`,
        label: AZIMUTH_LABELS[i],
        fullLabel: `Azimute ${AZIMUTH_LABELS[i]}`,
        icon: 'cannon',
        get isEquipped() {
          return CANNON_CTRL.azimuthDeg === deg;
        },
        action: () => {
          CANNON_CTRL.azimuthDeg = deg;
          showOrderToast(`🧭 Azimute do canhão: ${deg}°!`);
          closeRadialMenu();
        }
      })),
      action: () => {
        const curIdx = AZIMUTH_PRESETS.indexOf(CANNON_CTRL.azimuthDeg);
        const nextIdx = curIdx >= 0 ? (curIdx + 1) % AZIMUTH_PRESETS.length : 0;
        CANNON_CTRL.azimuthDeg = AZIMUTH_PRESETS[nextIdx];
        showOrderToast(`🧭 Azimute do canhão: ${AZIMUTH_PRESETS[nextIdx]}°!`);
        closeRadialMenu();
      }
    }
  ]
};

let isKeyBound = false;

export function setupCannonMenu(): void {
  registerRadialIcons(CANNON_ICONS);
  Object.assign(SVG_IC, CANNON_ICONS);
  registerRadialMenu('cannons', CANNON_MENU_DEF);

  const cannonBtn = document.getElementById('btn-radial-cannons');
  if (cannonBtn) {
    cannonBtn.onclick = (e) => {
      e.stopPropagation();
      const isCannonsOpen = isRadialMenuOpen() && getActiveRadialMenu() === 'cannons';
      if (isCannonsOpen) {
        closeRadialMenu();
      } else {
        openRadialMenu('cannons');
      }
    };
  }

  if (!isKeyBound) {
    isKeyBound = true;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyC') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        if (!e.repeat && GAME.state === 'PLAY' && GAME.canControl) {
          e.preventDefault();
          e.stopPropagation();
          const isCannonsOpen = isRadialMenuOpen() && getActiveRadialMenu() === 'cannons';
          if (isCannonsOpen) {
            closeRadialMenu();
          } else {
            openRadialMenu('cannons');
          }
        }
      }
    });
  }
}

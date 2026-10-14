import { cameraState, GAME } from '../../core/state';
import { canvasEl } from '../../core/renderer';
import { radial } from './state';
import { bestiaryStore } from '../bestiaryStore';
import { setRadialOpen, setRadialScene } from './radialStore';
import { buildRadialScene } from './radialScene';
import { IC } from './icons';
import { MENUS } from './menus';
import { hideRightJoycon } from './joystick';

export function isRadialMenuOpen() {
  return radial.isOpen;
}

export function getActiveRadialMenu(): string {
  return radial.activeMenu;
}

export function registerRadialMenu(key: string, def: any) { MENUS[key] = def; }
export function registerRadialIcons(map: Record<string, [string, string][]>) { Object.assign(IC, map); }

export function openRadialMenu(menuKey = 'main') {
  radial.isOpen = true;
  radial.activeMenu = menuKey;
  radial.selectedIndex = -1;
  radial.selectedSubIndex = -1;
  radial.isSubRingActive = false;
  radial.discardConfirmIdx = -1;
  radial.selectedCenterActive = false;
  radial.selectedCenterHalf = null;
  radial.rjoy.id = -1;
  radial.rjoy.dx = 0;
  radial.rjoy.dy = 0;
  hideRightJoycon();
  if (document.pointerLockElement) {
    try { document.exitPointerLock(); } catch (_) {}
  }
  setRadialOpen(true);
  renderRadialMenu();
}

export function closeRadialMenu() {
  radial.isOpen = false;
  radial.selectedIndex = -1;
  radial.selectedSubIndex = -1;
  radial.isSubRingActive = false;
  radial.discardConfirmIdx = -1;
  radial.selectedCenterActive = false;
  radial.selectedCenterHalf = null;
  radial.rjoy.id = -1;
  radial.rjoy.dx = 0;
  radial.rjoy.dy = 0;
  hideRightJoycon();
  setRadialOpen(false);

  if (bestiaryStore.isOpen()) return;

  if (cameraState.fpv && GAME.state === 'PLAY') {
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
    if (!isTouch && canvasEl) {
      try { canvasEl.requestPointerLock(); } catch (_) {}
    }
  }
}

export function updateRadialOrdersVisibility() {
  const triggerBtn = document.getElementById('btn-radial-orders');
  const invBtn = document.getElementById('btn-radial-inventory');
  const cannonBtn = document.getElementById('btn-radial-cannons');
  const show = GAME.state === 'PLAY' && GAME.canControl;
  
  if (triggerBtn) triggerBtn.style.display = show ? 'flex' : 'none';
  if (invBtn) invBtn.style.display = show ? 'flex' : 'none';
  if (cannonBtn) cannonBtn.style.display = show ? 'flex' : 'none';

  if (GAME.state !== 'PLAY') {
    if (radial.isOpen) closeRadialMenu();
  }
}

/** Texto do banner inferior para a seleção atual. */
function describeSelection(menu: any, it: any, SB: any[] | null): string {
  if (it) {
    const sb = (radial.selectedSubIndex >= 0 && SB) ? SB[radial.selectedSubIndex] : null;
    const curLabel = typeof it.label === 'function' ? it.label() : it.label;
    if (sb) {
      return `${curLabel} · ${sb.fullLabel || sb.label}${sb.isEquipped ? ' · [EQUIPADA]' : ' · Clique para escolher'}`;
    }
    const curDesc = typeof it.desc === 'function' ? it.desc() : it.desc;
    if (it.disabled) return `${curLabel}: ${curDesc || 'Desativado na Câmera Livre (entre em FPV para usar)'}`;
    if (it.subRingMode === 'fullCircle') return `${curLabel}: ${curDesc || 'Puxe para fora para escolher uma das 10 ao redor'}`;
    return it.subTabs ? `${curLabel}: ${curDesc} · (Puxe para fora para escolher)` : `${curLabel}: ${curDesc || ''}`;
  }
  if (radial.selectedCenterHalf === 'top') return 'Menu: Categorias de ordens avançadas do galeão.';
  if (radial.selectedCenterHalf === 'bottom') return 'Fechar o menu de ordens.';
  if (radial.selectedCenterActive) return menu.parent ? 'Voltar ao menu anterior.' : 'Fechar o menu.';
  if (radial.activeMenu === 'backpack_slots') return 'Mochila: Selecione um peixe para descartar ou ver detalhes.';
  if (radial.activeMenu === 'inventory') return 'Inventário: Acesse a mochila, ferramentas, vara de pesca, lanterna ou luneta.';
  if (radial.activeMenu === 'submenus') return 'Categorias: Escolha uma categoria para abrir ordens avançadas.';
  return 'Ordens do Capitão: Selecione uma ordem rápida para controlar o galeão.';
}

export function renderRadialMenu() {
  const menu = MENUS[radial.activeMenu] || MENUS.main;
  const rawTitle = typeof menu.title === 'function' ? menu.title() : menu.title;
  const items = typeof menu.items === 'function' ? menu.items() : menu.items;
  const scene = buildRadialScene(menu, items, { rerender: renderRadialMenu, close: closeRadialMenu });
  setRadialScene({
    title: rawTitle.replace(/[^\w\sÀ-ÿ\(\)\/\:\-\,\.]/g, '').trim(),
    nodes: scene.nodes,
    // Sem itens o menu não tinha o que descrever: o banner ficava como estava.
    desc: items.length ? describeSelection(menu, scene.selected, scene.subTabs) : null,
  });
}

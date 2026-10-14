import { cameraState } from '../../core/state';
import { fishingSystem, RODS, CAP } from '../../world/fishing';
import { playerEquipment } from '../../ship/playerEquipment';
import { radial } from './state';
import { setRigRotation, setSailHoist, showOrderToast } from './actions';
import { TAU, angDiff, getSubTabAngles, hasSubs } from './geometry';
import { closeRadialMenu, renderRadialMenu } from './menuView';
import { MENUS } from './menus';
import { updateNeedleVisual } from './needle';

export function executeItem(item: any, subIndex = -1) {
  if (item.disabled) {
    if (item.id === 'fishing_rod') {
      showOrderToast('🎣 Vara de pesca desativada na Câmera Livre (mude para FPV com V)');
    } else if (item.id === 'lantern') {
      showOrderToast('💡 Lanterna desativada na Câmera Livre (mude para FPV com V)');
    } else if (item.id === 'spyglass') {
      showOrderToast('🔭 Luneta desativada na Câmera Livre (mude para FPV com V)');
    } else if (item.id === 'tools') {
      showOrderToast('🛠️ Ferramentas desativadas na Câmera Livre (mude para FPV com V)');
    } else if (item.id === 'bestiary') {
      showOrderToast('📖 Bestiário desativado por hora!');
    } else {
      showOrderToast('Item desativado na Câmera Livre (mude para FPV com V)');
    }
    closeRadialMenu();
    return;
  }

  if (subIndex >= 0 && item.subTabs && item.subTabs[subIndex] && typeof item.subTabs[subIndex].action === 'function') { item.subTabs[subIndex].action(); return; }

  if (item.target) {
    radial.activeMenu = item.target;
    radial.selectedIndex = -1;
    radial.selectedSubIndex = -1;
    radial.isSubRingActive = false;
    renderRadialMenu();
    return;
  }

  if (item.subType === 'sail_hoist') {
    const sub = subIndex >= 0 && item.subTabs ? item.subTabs[subIndex] : null;
    const group = sub ? sub.id : 'all';
    setSailHoist(group, item.hoistVal);
    if (group === 'all' && radial.setAllFn) radial.setAllFn(item.hoistVal);

    const groupText = group === 'all' ? 'em TODAS as velas' : `na ${sub.fullLabel}`;
    showOrderToast(`📜 Capitão ordenou: ${item.actionName} ${groupText}!`);
    closeRadialMenu();
    return;
  }

  if (item.subType === 'rig_rot') {
    const sub = subIndex >= 0 && item.subTabs ? item.subTabs[subIndex] : null;
    const group = sub ? sub.id : 'all';
    setRigRotation(group, item.dir);

    const groupText = group === 'all' ? 'em TODAS as vergas' : `na ${sub.fullLabel}`;
    showOrderToast(`📜 Capitão ordenou: ${item.actionName} ${groupText}!`);
    closeRadialMenu();
    return;
  }

  if (item.subType === 'rod_select' || item.id === 'fishing_rod') {
    if (!cameraState.fpv) {
      showOrderToast('🎣 Vara de pesca desativada na Câmera Livre (mude para FPV com V)');
      closeRadialMenu();
      return;
    }
    if (!fishingSystem) {
      closeRadialMenu();
      return;
    }

    if (subIndex >= 0 && item.subTabs && item.subTabs[subIndex]) {
      const targetIdx = item.subTabs[subIndex].rodIdx ?? subIndex;
      const rodData = RODS[targetIdx] || RODS[0];
      const capVal = CAP[targetIdx] || 1.5;
      const capStr = capVal >= 1000 ? '1 t' : `${capVal} kg`;

      if (fishingSystem.equipped && fishingSystem.currentRodIdx === targetIdx) {
        fishingSystem.unequip();
        showOrderToast(`🎣 ${rodData.n} guardada!`);
      } else {
        fishingSystem.equipRod(targetIdx);
        showOrderToast(`🎣 ${rodData.n} equipada (até ${capStr})!`);
      }
      closeRadialMenu();
      return;
    }

    const lastIdx = (typeof fishingSystem.currentRodIdx === 'number') ? fishingSystem.currentRodIdx : 0;
    const rodData = RODS[lastIdx] || RODS[0];
    if (fishingSystem.equipped) {
      fishingSystem.unequip();
      showOrderToast(`🎣 ${rodData.n} guardada!`);
    } else {
      fishingSystem.equipRod(lastIdx);
      showOrderToast(`🎣 ${rodData.n} equipada!`);
    }
    closeRadialMenu();
    return;
  }

  if (item.subType === 'lantern_equip' || item.id === 'lantern') {
    if (!cameraState.fpv) {
      showOrderToast('💡 Lanterna desativada na Câmera Livre (mude para FPV com V)');
      closeRadialMenu();
      return;
    }
    if (!playerEquipment) {
      closeRadialMenu();
      return;
    }
    if (subIndex >= 0 && item.subTabs && item.subTabs[subIndex]) {
      const mode = item.subTabs[subIndex].id;
      playerEquipment.setLanternMode(mode);
      if (mode === 'hand') {
        showOrderToast('🖐️ Lanterna empunhada na mão esquerda!');
      } else {
        showOrderToast('🪢 Lanterna guardada no cinto!');
      }
      closeRadialMenu();
      return;
    }

    playerEquipment.toggleLanternPower();
    showOrderToast(playerEquipment.lanternOn ? '💡 Lanterna acesa!' : '💡 Lanterna apagada!');
    closeRadialMenu();
    return;
  }

  if (item.subType === 'tool_select' || item.id === 'tools') {
    if (subIndex >= 0 && item.subTabs && item.subTabs[subIndex]) {
      const sub = item.subTabs[subIndex];
      if (sub.action) {
        sub.action();
        return;
      }
    }
    if (item.action) {
      item.action();
      return;
    }
  }

  if (item.action) {
    item.action();
  }
}

export function updateRadialSelectionByDirection(dx: number, dy: number) {
  if (!radial.isOpen) return;
  const menu = MENUS[radial.activeMenu] || MENUS.main;
  const items = typeof menu.items === 'function' ? menu.items() : menu.items;
  const total = items.length;
  if (!total) return;

  // Normaliza entradas discretas de teclado (ex: setas / WASD com magnitude 1)
  if (Math.hypot(dx, dy) > 0 && Math.hypot(dx, dy) <= 1.5) {
    dx *= 80;
    dy *= 80;
  }

  const dist = Math.hypot(dx, dy);
  const wheel = document.getElementById('radial-wheel');
  const wheelWidth = (wheel && wheel.getBoundingClientRect().width > 0) ? wheel.getBoundingClientRect().width : 320;
  const svgDist = dist / (wheelWidth / 400);

  const inCenter = svgDist < 58;
  const isTrueDeadZone = svgDist < 14;

  if (isTrueDeadZone) {
    if (radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1 || radial.selectedCenterActive !== false || radial.selectedCenterHalf !== null) {
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.selectedCenterActive = false;
      radial.selectedCenterHalf = null;
      updateNeedleVisual(0, 50, false);
      renderRadialMenu();
    }
    return;
  }

  if (inCenter) {
    if (radial.activeMenu === 'main') {
      const targetHalf = dy < 0 ? 'top' : 'bottom';
      if (radial.selectedCenterHalf !== targetHalf || radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1 || radial.selectedCenterActive !== false) {
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = targetHalf;
        updateNeedleVisual(targetHalf === 'top' ? 0 : 180, 48, true);
        renderRadialMenu();
      }
    } else {
      if (!radial.selectedCenterActive || radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1 || radial.selectedCenterHalf !== null) {
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.selectedCenterActive = true;
        radial.selectedCenterHalf = null;
        updateNeedleVisual(0, 48, true);
        renderRadialMenu();
      }
    }
    return;
  }

  if (radial.selectedCenterActive !== false || radial.selectedCenterHalf !== null) {
    radial.selectedCenterActive = false;
    radial.selectedCenterHalf = null;
  }

  const step = TAU / total;
  const isOuter = svgDist > 100;

  // Cálculo angular exato para seleção de fatia e sub-aba
  const ang = (Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU;
  const locked = isOuter && radial.selectedIndex >= 0 && hasSubs(items[radial.selectedIndex]);
  const bestIndex = locked
    ? radial.selectedIndex
    : Math.round(ang / step) % total;

  const activeItem = items[bestIndex];
  let bestSubIndex = -1;

  if (isOuter && hasSubs(activeItem)) {
    let bestDist = Infinity;
    const subAngles = getSubTabAngles(bestIndex, total, activeItem);
    subAngles.forEach((c, j) => {
      const d = Math.abs(angDiff(ang, c));
      if (d < bestDist) {
        bestDist = d;
        bestSubIndex = j;
      }
    });
  }

  radial.isSubRingActive = isOuter;

  // Atualiza agulha da bússola apontando com precisão náutica para o setor ou aba selecionada
  if (activeItem && bestSubIndex >= 0 && hasSubs(activeItem)) {
    const subAngles = getSubTabAngles(bestIndex, total, activeItem);
    const subAng = subAngles[bestSubIndex] ?? (bestIndex * step);
    const needleDeg = (subAng * 180) / Math.PI;
    updateNeedleVisual(needleDeg, 167, true);
  } else {
    const itemAng = bestIndex * step;
    const needleDeg = (itemAng * 180) / Math.PI;
    updateNeedleVisual(needleDeg, 124, true);
  }

  if (bestIndex !== radial.selectedIndex || bestSubIndex !== radial.selectedSubIndex) {
    radial.selectedIndex = bestIndex;
    radial.selectedSubIndex = bestSubIndex;
    renderRadialMenu();
  }
}


export function executeSelectedRadialAction(): boolean {
  if (!radial.isOpen) return false;

  if (radial.activeMenu === 'main') {
    if (radial.selectedCenterHalf === 'top') {
      radial.activeMenu = 'submenus';
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      radial.selectedCenterHalf = null;
      radial.selectedCenterActive = false;
      renderRadialMenu();
      return true;
    }
    if (radial.selectedCenterHalf === 'bottom') {
      closeRadialMenu();
      return true;
    }
  } else {
    if (radial.selectedCenterActive) {
      const menu = MENUS[radial.activeMenu] || MENUS.main;
      if (menu.parent) {
        radial.activeMenu = menu.parent;
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.isSubRingActive = false;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = null;
        radial.discardConfirmIdx = -1;
        renderRadialMenu();
        return true;
      } else {
        closeRadialMenu();
        return true;
      }
    }
  }

  const menu = MENUS[radial.activeMenu] || MENUS.main;
  const items = typeof menu.items === 'function' ? menu.items() : menu.items;
  if (radial.selectedIndex >= 0) {
    const item = items[radial.selectedIndex];
    if (item) {
      executeItem(item, radial.selectedSubIndex);
      return true;
    }
  } else if (radial.selectedIndex === -1) {
    if (menu.parent) {
      radial.activeMenu = menu.parent;
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      renderRadialMenu();
      return true;
    } else {
      closeRadialMenu();
      return true;
    }
  }
  return false;
}

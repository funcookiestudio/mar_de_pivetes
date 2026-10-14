import { cameraState, GAME } from '../../core/state';
import { canvasEl } from '../../core/renderer';
import { radial } from './state';
import { OL, TAU, getSubTabs } from './geometry';
import { IC, K } from './icons';
import { MENUS } from './menus';
import { hideRightJoycon } from './needle';
import { PA, PD, PH, PN, WA, WD, WH, WN } from './palette';
import { crack, edge, el, fan, hex, icon, line, nm, poly, pt, resetSeed, ringCols, txt, wedge, wrap } from './svg';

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
  const overlay = document.getElementById('radial-orders-overlay');
  if (overlay) {
    overlay.style.display = 'flex';
    renderRadialMenu();
  }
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
  const overlay = document.getElementById('radial-orders-overlay');
  if (overlay) {
    overlay.style.display = 'none';
  }
  
  const bestiary = document.getElementById('bestiary-modal');
  if (bestiary && bestiary.style.display === 'flex') return;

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

export function renderRadialMenu() {
  const menu = MENUS[radial.activeMenu] || MENUS.main;
  const titleEl = document.getElementById('radial-title');
  if (titleEl) {
    const rawTitle = typeof menu.title === 'function' ? menu.title() : menu.title;
    titleEl.textContent = rawTitle.replace(/[^\w\sÀ-ÿ\(\)\/\:\-\,\.]/g, '').trim();
  }

  const slicesGroup = document.getElementById('gta-slices-group');
  if (!slicesGroup) return;
  slicesGroup.innerHTML = '';
  resetSeed();

  const items = typeof menu.items === 'function' ? menu.items() : menu.items;
  const n = items.length;
  if (!n) return;

  const RI = 58;
  const RO = 137;
  const step = TAU / n;
  const gp = 0.035;
  const a0 = -Math.PI / 2 + step / 2;
  const M = Math.max(2, Math.round(step / (Math.PI / 8)));

  // Sombra circular externa deslocada
  poly(Array.from({ length: n * M }, (_, i) => {
    const q = pt(RO + 6, a0 + i * step / M);
    return [q[0], q[1] + 7];
  }), '#05090b', el('g', { opacity: 0.5 }, slicesGroup));

  const sl = el('g', {}, slicesGroup);
  const ov = el('g', {}, slicesGroup);

  items.forEach((it: any, k: number) => {
    const c = k * step - Math.PI / 2;
    const a1 = c - step / 2 + gp;
    const a2 = c + step / 2 - gp;
    const dis = !!it.disabled;
    const hot = !!it.hot || (it.label === 'Confirmar?');
    const act = (k === radial.selectedIndex) && (radial.selectedSubIndex < 0) && !dis;

    const sg = el('g', { class: 'sl gta-slice-path' + (dis ? ' disabled' : '') + (act ? ' active' : '') }, sl);
    if (act) {
      sg.setAttribute('transform', `translate(${(Math.cos(c) * 4).toFixed(1)},${(Math.sin(c) * 4).toFixed(1)})`);
    }

    wedge(RI, RO, a1, a2, act ? WA : dis ? WD : hot ? WH : WN[k % 4], sg, M);
    wedge(RI + 10, RO - 10, a1 + 0.05, a2 - 0.05, act ? PA : dis ? PD : hot ? PH : PN, sg, M);
    crack(c, RO - 10, sg);
    edge(RI, RO, a1, a2, OL, 3.2, sg, M);
    if (act) edge(RI, RO, a1, a2, K.g, 1.6, sg, M);

    const rm = (RI + RO) / 2 + 3;
    const tx = Math.cos(c) * rm;
    const ty = Math.sin(c) * rm;
    const ig = el('g', { 'pointer-events': 'none', opacity: dis ? 0.45 : 1 }, sg);
    const iconScale = n <= 5 ? 2.3 : n <= 8 ? 2.05 : 1.8;
    const iconName = typeof it.icon === 'function' ? it.icon() : it.icon;
    icon(iconName, tx, ty, iconScale, ig);

    sg.onpointerenter = () => {
      if (radial.selectedIndex !== k || radial.selectedSubIndex !== -1) {
        radial.selectedIndex = k;
        radial.selectedSubIndex = -1;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = null;
        renderRadialMenu();
      }
    };
  });

  // Divisores de ferro com rebites
  for (let k = 0; k < n; k++) {
    const b = k * step - Math.PI / 2 + step / 2;
    const d = pt(1, b);
    const nr: [number, number] = [-d[1], d[0]];
    const at = (r: number, s: number): [number, number] => [d[0] * r + nr[0] * s, d[1] * r + nr[1] * s];
    const r1 = RI - 3;
    const r2 = RO + 4;

    poly([at(r1, 3), at(r2, 3), at(r2, 0), at(r1, 0)], K.k, ov);
    poly([at(r1, 0), at(r2, 0), at(r2, -3), at(r1, -3)], K.m, ov);
    if (k % 3 !== 2) {
      const rm = 78 + ((k * 13) % 40);
      poly([at(rm, 2.8), at(rm + 11, 2.8), at(rm + 5, -0.5)], K.ru, ov);
    }
    line([at(r1, 3), at(r2, 3), at(r2, -3), at(r1, -3)], OL, 2, ov);
    hex(...at(RO - 9, 0), 3.4, ov);
    hex(...at(RI + 9, 0), 3.4, ov);
  }

  // Anéis de ferro externo e interno
  const rc = ringCols(n * M);
  fan(RO - 1, RO + 6, a0, a0 + TAU, n * M, rc, ov);
  line(Array.from({ length: n * M }, (_, i) => pt(RO + 6, a0 + i * step / M)), OL, 2.4, ov);
  line(Array.from({ length: n * M }, (_, i) => pt(RO - 1, a0 + i * step / M)), OL, 1.6, ov);
  fan(RI - 4, RI + 3, a0, a0 + TAU, n * M, rc.slice().reverse(), ov);

  // Sub-anel de sub-abas (se houver item ativo não desativado com subTabs)
  const it = (radial.selectedIndex >= 0 && radial.selectedIndex < items.length) ? items[radial.selectedIndex] : null;
  const SB = getSubTabs(it);

  if (SB) {
    const isFullCircle = it.subRingMode === 'fullCircle';
    const c = radial.selectedIndex * step - Math.PI / 2;
    const w = isFullCircle ? TAU : Math.min(0.27 * SB.length, step * 1.6);
    const sw = w / SB.length;
    const sa = isFullCircle ? (-Math.PI / 2 - sw / 2) : (c - w / 2);

    SB.forEach((sb: any, j: number) => {
      const b1 = sa + j * sw + 0.014;
      const b2 = sa + (j + 1) * sw - 0.014;
      const act = j === radial.selectedSubIndex;
      const sg = el('g', { class: 'sl gta-subslice-path' + (act ? ' active' : '') + (sb.isEquipped ? ' equipped' : '') }, ov);

      wedge(146, 188, b1, b2, act ? WA : sb.isEquipped ? WH : ['#a8683a', '#8a5230'], sg);
      edge(146, 188, b1, b2, OL, 3.2, sg);
      if (act) edge(146, 188, b1, b2, K.g, 1.6, sg);

      const bm = (b1 + b2) / 2;
      const ig = el('g', { 'pointer-events': 'none' }, sg);
      const p2 = pt(sb.n ? 160 : 167, bm);
      const subIcon = sb.icon || (typeof it.icon === 'function' ? it.icon() : it.icon);
      icon(subIcon, p2[0], p2[1], sb.n ? 1.15 : 1.45, ig);

      if (sb.n) {
        const p3 = pt(181, bm);
        txt(p3[0], p3[1], sb.n, 8, K.c, ig);
      } else {
        const q = pt(184, bm);
        hex(q[0], q[1], 2.2, ig);
      }

      sg.onpointerenter = () => {
        if (radial.selectedSubIndex !== j) {
          radial.selectedSubIndex = j;
          renderRadialMenu();
        }
      };
    });
  }

  // HUB CENTRAL
  const hg = el('g', {}, slicesGroup);

  const disc = (h: Element, sel: boolean) => {
    fan(40, 54, 0, TAU, 12, sel ? ['#ffd25a', '#e0a02a'] : [K.k, K.m, K.k, K.m, K.ru, K.m], h);
    poly(Array.from({ length: 12 }, (_, i) => pt(40, i * TAU / 12)), sel ? '#7a4a1a' : '#3c4349', h);
    line(Array.from({ length: 12 }, (_, i) => pt(54, i * TAU / 12)), OL, 2.4, h);
  };

  const half = (top: number, key: 'top' | 'bottom', lbl: string, ic: string) => {
    const h = el('g', { class: 'sl gta-center-hub-button' }, hg);
    const A = top ? -Math.PI : 0;
    const B = top ? 0 : Math.PI;
    const sel = radial.selectedCenterHalf === key;
    const ig = el('g', { 'pointer-events': 'none' }, h);

    fan(40, 54, A, B, 6, sel ? ['#ffd25a', '#e0a02a'] : (top ? [K.k, K.m, K.k, K.m, K.ru, K.m] : [K.m, K.ru, K.m, K.k, K.m, K.k]), h);
    poly(Array.from({ length: 7 }, (_, i) => pt(40, A + (B - A) * i / 6)), sel ? '#7a4a1a' : '#3c4349', h);
    line(Array.from({ length: 7 }, (_, i) => pt(54, A + (B - A) * i / 6)), OL, 2.4, h);

    h.appendChild(ig);
    icon(ic, 0, top ? -26 : 13, 0.95, ig);
    txt(0, top ? -6 : 33, lbl, 9.5, K.c, ig);

    h.onpointerenter = () => {
      if (radial.selectedCenterHalf !== key || radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1) {
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = key;
        renderRadialMenu();
      }
    };
    return h;
  };

  if (it) {
    // Fatias e sub-abas mostram SOMENTE ícone grande; ao apontar, o hub central mostra o ícone e o nome dela!
    const sb = (radial.selectedSubIndex >= 0 && SB) ? SB[radial.selectedSubIndex] : null;
    const rawLabel = sb ? (sb.subLabel ? [nm(sb.label), sb.subLabel] : wrap(sb.label)) : wrap(typeof it.label === 'function' ? it.label() : it.label);
    const ls = Array.isArray(rawLabel) ? rawLabel : [rawLabel];
    const L = ls.length;

    const h = el('g', { class: 'sl' }, hg);
    const ig = el('g', { 'pointer-events': 'none', opacity: it.disabled ? 0.45 : 1 }, h);
    disc(h, false);
    h.appendChild(ig);

    const hubIconName = sb ? (sb.icon || (typeof it.icon === 'function' ? it.icon() : it.icon)) : (typeof it.icon === 'function' ? it.icon() : it.icon);
    icon(hubIconName, 0, L > 1 ? -13 : -9, 1.8, ig);
    ls.forEach((t, k) => txt(0, (L > 1 ? 22 : 27) + k * 11, t, L > 1 ? 9.5 : 10.5, K.c, ig));

    h.onpointerenter = () => {
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.selectedCenterHalf = null;
      radial.selectedCenterActive = false;
      renderRadialMenu();
    };
  } else if (radial.activeMenu === 'main') {
    // Sem seleção no menu principal: hub dividido com engrenagem + MENU (em cima) e X + FECHAR (embaixo)
    const topHalf = half(1, 'top', 'MENU', 'gear');
    topHalf.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      radial.activeMenu = 'submenus';
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      radial.selectedCenterHalf = null;
      radial.selectedCenterActive = false;
      renderRadialMenu();
    };

    const botHalf = half(0, 'bottom', 'FECHAR', 'x');
    botHalf.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      closeRadialMenu();
    };
  } else {
    // Nos submenus: VOLTAR; no inventário: FECHAR
    const isSubmenu = !!menu.parent;
    const h = el('g', { class: 'sl gta-center-hub-button' }, hg);
    const ig = el('g', { 'pointer-events': 'none' }, h);
    disc(h, radial.selectedCenterActive);
    h.appendChild(ig);

    icon(isSubmenu ? 'back' : 'x', 0, -8, 1.2, ig);
    txt(0, 24, isSubmenu ? 'VOLTAR' : 'FECHAR', 10.5, K.c, ig);

    h.onpointerenter = () => {
      if (!radial.selectedCenterActive || radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1) {
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.isSubRingActive = false;
        radial.selectedCenterActive = true;
        radial.selectedCenterHalf = null;
        renderRadialMenu();
      }
    };

    h.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      if (menu.parent) {
        radial.activeMenu = menu.parent;
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.isSubRingActive = false;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = null;
        radial.discardConfirmIdx = -1;
        renderRadialMenu();
      } else {
        closeRadialMenu();
      }
    };
  }

  // Banner Descritivo Inferior (radial-hub-desc)
  const hubDesc = document.getElementById('radial-hub-desc');
  if (hubDesc) {
    if (it) {
      const sb = (radial.selectedSubIndex >= 0 && SB) ? SB[radial.selectedSubIndex] : null;
      if (sb) {
        const curLabel = typeof it.label === 'function' ? it.label() : it.label;
        hubDesc.textContent = `${curLabel} · ${sb.fullLabel || sb.label}${sb.isEquipped ? ' · [EQUIPADA]' : ' · Clique para escolher'}`;
      } else {
        const curLabel = typeof it.label === 'function' ? it.label() : it.label;
        const curDesc = typeof it.desc === 'function' ? it.desc() : it.desc;
        if (it.disabled) {
          hubDesc.textContent = `${curLabel}: ${curDesc || 'Desativado na Câmera Livre (entre em FPV para usar)'}`;
        } else if (it.subRingMode === 'fullCircle') {
          hubDesc.textContent = `${curLabel}: ${curDesc || 'Puxe para fora para escolher uma das 10 ao redor'}`;
        } else {
          hubDesc.textContent = it.subTabs ? `${curLabel}: ${curDesc} · (Puxe para fora para escolher)` : `${curLabel}: ${curDesc || ''}`;
        }
      }
    } else if (radial.selectedCenterHalf === 'top') {
      hubDesc.textContent = 'Menu: Categorias de ordens avançadas do galeão.';
    } else if (radial.selectedCenterHalf === 'bottom') {
      hubDesc.textContent = 'Fechar o menu de ordens.';
    } else if (radial.selectedCenterActive) {
      hubDesc.textContent = menu.parent ? 'Voltar ao menu anterior.' : 'Fechar o menu.';
    } else {
      if (radial.activeMenu === 'backpack_slots') {
        hubDesc.textContent = 'Mochila: Selecione um peixe para descartar ou ver detalhes.';
      } else if (radial.activeMenu === 'inventory') {
        hubDesc.textContent = 'Inventário: Acesse a mochila, ferramentas, vara de pesca, lanterna ou luneta.';
      } else if (radial.activeMenu === 'submenus') {
        hubDesc.textContent = 'Categorias: Escolha uma categoria para abrir ordens avançadas.';
      } else {
        hubDesc.textContent = 'Ordens do Capitão: Selecione uma ordem rápida para controlar o galeão.';
      }
    }
  }
}

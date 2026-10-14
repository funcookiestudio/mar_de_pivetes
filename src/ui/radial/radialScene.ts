import { OL, TAU, getSubTabs } from './geometry';
import { K } from './icons';
import { PA, PD, PH, PN, WA, WD, WH, WN } from './palette';
import { radial } from './state';
import { appendLast, crack, edge, el, fan, hex, icon, line, nm, poly, pt, resetSeed, ringCols, txt, wedge, wrap, type SvgNode } from './svg';

/** O que o desenho das fatias precisa fazer no resto do menu: redesenhar e fechar. */
export interface SceneActions {
  rerender: () => void;
  close: () => void;
}

/** Liga um ouvinte nativo ao elemento que será desenhado a partir deste nó. */
function listen(node: SvgNode, type: 'pointerenter' | 'click', fn: (e: Event) => void): void {
  node.on = { ...node.on, [type]: fn };
}

/**
 * Monta, como árvore de dados, o desenho das fatias, dos divisores, dos anéis, das sub-abas e do centro do menu
 * radial para o estado atual (`radial`). Não toca o DOM; o React desenha a árvore (`RadialScene`).
 */
export function buildRadialScene(menu: any, items: any[], actions: SceneActions): { nodes: SvgNode[]; selected: any; subTabs: any[] | null } {
  const { rerender, close } = actions;
  const slicesGroup: SvgNode = { tag: 'g', attrs: {}, children: [] };
  resetSeed();

  const n = items.length;
  if (!n) return { nodes: [], selected: null, subTabs: null };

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
      sg.attrs.transform = `translate(${(Math.cos(c) * 4).toFixed(1)},${(Math.sin(c) * 4).toFixed(1)})`;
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

    listen(sg, 'pointerenter', () => {
      if (radial.selectedIndex !== k || radial.selectedSubIndex !== -1) {
        radial.selectedIndex = k;
        radial.selectedSubIndex = -1;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = null;
        rerender();
      }
    });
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

      listen(sg, 'pointerenter', () => {
        if (radial.selectedSubIndex !== j) {
          radial.selectedSubIndex = j;
          rerender();
        }
      });
    });
  }

  // HUB CENTRAL
  const hg = el('g', {}, slicesGroup);

  const disc = (h: SvgNode, sel: boolean) => {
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

    appendLast(h, ig);
    icon(ic, 0, top ? -26 : 13, 0.95, ig);
    txt(0, top ? -6 : 33, lbl, 9.5, K.c, ig);

    listen(h, 'pointerenter', () => {
      if (radial.selectedCenterHalf !== key || radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1) {
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.selectedCenterActive = false;
        radial.selectedCenterHalf = key;
        rerender();
      }
    });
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
    appendLast(h, ig);

    const hubIconName = sb ? (sb.icon || (typeof it.icon === 'function' ? it.icon() : it.icon)) : (typeof it.icon === 'function' ? it.icon() : it.icon);
    icon(hubIconName, 0, L > 1 ? -13 : -9, 1.8, ig);
    ls.forEach((t, k) => txt(0, (L > 1 ? 22 : 27) + k * 11, t, L > 1 ? 9.5 : 10.5, K.c, ig));

    listen(h, 'pointerenter', () => {
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.selectedCenterHalf = null;
      radial.selectedCenterActive = false;
      rerender();
    });
  } else if (radial.activeMenu === 'main') {
    // Sem seleção no menu principal: hub dividido com engrenagem + MENU (em cima) e X + FECHAR (embaixo)
    const topHalf = half(1, 'top', 'MENU', 'gear');
    listen(topHalf, 'click', (e) => {
      e.stopPropagation();
      if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      radial.activeMenu = 'submenus';
      radial.selectedIndex = -1;
      radial.selectedSubIndex = -1;
      radial.isSubRingActive = false;
      radial.selectedCenterHalf = null;
      radial.selectedCenterActive = false;
      rerender();
    });

    const botHalf = half(0, 'bottom', 'FECHAR', 'x');
    listen(botHalf, 'click', (e) => {
      e.stopPropagation();
      if (Date.now() - radial.justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      close();
    });
  } else {
    // Nos submenus: VOLTAR; no inventário: FECHAR
    const isSubmenu = !!menu.parent;
    const h = el('g', { class: 'sl gta-center-hub-button' }, hg);
    const ig = el('g', { 'pointer-events': 'none' }, h);
    disc(h, radial.selectedCenterActive);
    appendLast(h, ig);

    icon(isSubmenu ? 'back' : 'x', 0, -8, 1.2, ig);
    txt(0, 24, isSubmenu ? 'VOLTAR' : 'FECHAR', 10.5, K.c, ig);

    listen(h, 'pointerenter', () => {
      if (!radial.selectedCenterActive || radial.selectedIndex !== -1 || radial.selectedSubIndex !== -1) {
        radial.selectedIndex = -1;
        radial.selectedSubIndex = -1;
        radial.isSubRingActive = false;
        radial.selectedCenterActive = true;
        radial.selectedCenterHalf = null;
        rerender();
      }
    });

    listen(h, 'click', (e) => {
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
        rerender();
      } else {
        close();
      }
    });
  }

  return { nodes: slicesGroup.children as SvgNode[], selected: it, subTabs: SB };
}

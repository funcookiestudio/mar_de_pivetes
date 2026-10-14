// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RadialScene } from '../src/components/RadialScene';
import { buildRadialScene } from '../src/ui/radial/radialScene';
import { radial } from '../src/ui/radial/state';
import { appendLast, el, resetSeed, txt, type SvgNode } from '../src/ui/radial/svg';

const items = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `i${i}`, label: `Item ${i}`, icon: 'gear', desc: `desc ${i}` }));
const actions = () => ({ rerender: vi.fn(), close: vi.fn() });
const menu = (parent?: string) => ({ title: 'T', items: [], parent });

/** Percorre a árvore e devolve todos os nós para os quais `pred` é verdadeiro. */
function find(nodes: SvgNode[], pred: (n: SvgNode) => boolean): SvgNode[] {
  const out: SvgNode[] = [];
  const walk = (n: SvgNode) => {
    if (pred(n)) out.push(n);
    n.children.forEach((c) => typeof c !== 'string' && walk(c));
  };
  nodes.forEach(walk);
  return out;
}
const slices = (nodes: SvgNode[]) => find(nodes, (n) => String(n.attrs.class ?? '').includes('gta-slice-path'));

beforeEach(() => {
  radial.activeMenu = 'main';
  radial.selectedIndex = -1;
  radial.selectedSubIndex = -1;
  radial.selectedCenterActive = false;
  radial.selectedCenterHalf = null;
});

describe('helpers de SVG (árvore de dados)', () => {
  it('el liga o nó ao pai e guarda atributos como texto ou número', () => {
    const root = el('g');
    const child = el('polygon', { points: '0,0', 'stroke-width': 2.4, fill: 'red' }, root);
    expect(root.children).toEqual([child]);
    expect(child.attrs).toEqual({ points: '0,0', 'stroke-width': 2.4, fill: 'red' });
  });

  it('txt guarda o texto como filho; appendLast move para o fim', () => {
    const root = el('g');
    txt(1, 2, 7, 10, '#fff', root);
    expect(root.children).toHaveLength(1);
    expect((root.children[0] as SvgNode).children).toEqual(['7']);
    const a = el('g', {}, root);
    el('g', {}, root);
    appendLast(root, a);
    expect(root.children[root.children.length - 1]).toBe(a);
    expect(root.children.filter((c) => c === a)).toHaveLength(1);
  });
});

describe('buildRadialScene', () => {
  it('sem itens devolve uma cena vazia', () => {
    expect(buildRadialScene(menu(), [], actions())).toEqual({ nodes: [], selected: null, subTabs: null });
  });

  it('desenha uma fatia por item e é determinístico (mesmas rachaduras)', () => {
    const a = buildRadialScene(menu(), items(6), actions());
    const b = buildRadialScene(menu(), items(6), actions());
    expect(slices(a.nodes)).toHaveLength(6);
    expect(JSON.stringify(a.nodes)).toBe(JSON.stringify(b.nodes));
    resetSeed();
  });

  it('a fatia selecionada fica ativa e deslocada; as demais não', () => {
    radial.selectedIndex = 2;
    const { nodes, selected } = buildRadialScene(menu(), items(6), actions());
    const all = slices(nodes);
    expect(selected.id).toBe('i2');
    expect(String(all[2].attrs.class)).toContain('active');
    expect(all[2].attrs.transform).toMatch(/^translate\(/);
    expect(all.filter((s) => String(s.attrs.class).includes('active'))).toHaveLength(1);
  });

  it('item desativado não fica ativo nem quando selecionado', () => {
    radial.selectedIndex = 1;
    const list = items(4);
    (list[1] as Record<string, unknown>).disabled = true;
    const all = slices(buildRadialScene(menu(), list, actions()).nodes);
    expect(String(all[1].attrs.class)).toContain('disabled');
    expect(String(all[1].attrs.class)).not.toContain('active');
  });

  it('passar o mouse numa fatia seleciona e pede o redesenho (uma vez só)', () => {
    const act = actions();
    const all = slices(buildRadialScene(menu(), items(5), act).nodes);
    all[3].on!.pointerenter!(new Event('pointerenter'));
    expect(radial.selectedIndex).toBe(3);
    expect(act.rerender).toHaveBeenCalledTimes(1);
    all[3].on!.pointerenter!(new Event('pointerenter'));
    expect(act.rerender).toHaveBeenCalledTimes(1);
  });

  it('sem seleção, no menu principal, o centro tem MENU e FECHAR; clicar em FECHAR fecha', () => {
    const act = actions();
    const { nodes } = buildRadialScene(menu(), items(5), act);
    const halves = find(nodes, (n) => n.attrs.class === 'sl gta-center-hub-button');
    expect(halves).toHaveLength(2);
    halves[1].on!.click!(new MouseEvent('click'));
    expect(act.close).toHaveBeenCalledTimes(1);
  });

  it('clicar em MENU abre as categorias', () => {
    const act = actions();
    const { nodes } = buildRadialScene(menu(), items(5), act);
    const top = find(nodes, (n) => n.attrs.class === 'sl gta-center-hub-button')[0];
    top.on!.click!(new MouseEvent('click'));
    expect(radial.activeMenu).toBe('submenus');
    expect(act.rerender).toHaveBeenCalledTimes(1);
  });

  it('num submenu o centro volta ao menu pai', () => {
    radial.activeMenu = 'submenus';
    const act = actions();
    const { nodes } = buildRadialScene(menu('main'), items(4), act);
    const center = find(nodes, (n) => n.attrs.class === 'sl gta-center-hub-button')[0];
    center.on!.click!(new MouseEvent('click'));
    expect(radial.activeMenu).toBe('main');
    expect(act.rerender).toHaveBeenCalledTimes(1);
  });
});

describe('RadialScene', () => {
  it('desenha a árvore com os nomes de atributo do SVG e o estilo como objeto', () => {
    const root = el('g');
    const g = el('g', { class: 'sl x', 'pointer-events': 'none' }, root);
    txt(0, 0, 'Oi', 10, '#fff', g);
    el('polygon', { points: '0,0 1,1', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, g);
    const html = renderToStaticMarkup(React.createElement('svg', null, React.createElement(RadialScene, { nodes: [g] })));
    expect(html).toContain('class="sl x"');
    expect(html).toContain('pointer-events="none"');
    expect(html).toContain('stroke-width="2.4"');
    expect(html).toContain('stroke-linejoin="round"');
    expect(html).toContain('text-anchor="middle"');
    expect(html).toContain('paint-order:stroke');
    expect(html).toContain('>Oi</text>');
  });
});

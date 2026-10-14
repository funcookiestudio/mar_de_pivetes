import React from 'react';
import type { SvgNode } from '../ui/radial/svg';

const camel = (k: string) => k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** `a:b;c:d` -> `{ a: 'b', c: 'd' }` (nomes em camelCase, valores sem unidade como no atributo original). */
function styleObject(css: string): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const decl of css.split(';')) {
    const i = decl.indexOf(':');
    if (i > 0) out[camel(decl.slice(0, i).trim())] = decl.slice(i + 1).trim();
  }
  return out as React.CSSProperties;
}

function props(node: SvgNode, key: number): Record<string, unknown> {
  const p: Record<string, unknown> = { key };
  for (const [k, v] of Object.entries(node.attrs)) {
    if (k === 'class') p.className = v;
    else if (k === 'style') p.style = styleObject(String(v));
    else p[camel(k)] = v;
  }
  const on = node.on;
  if (on) {
    // Ouvintes nativos, como eram quando os elementos eram criados à mão: `stopPropagation` e `pointerenter`
    // (que não borbulha) se comportam exatamente como antes. A ref é nova a cada desenho, então o React solta o
    // ouvinte velho e liga o novo, que enxerga o estado atual.
    p.ref = (el: Element | null) => {
      if (!el) return;
      for (const [type, fn] of Object.entries(on)) el.addEventListener(type, fn as EventListener);
      return () => {
        for (const [type, fn] of Object.entries(on)) el.removeEventListener(type, fn as EventListener);
      };
    };
  }
  return p;
}

function renderNode(node: SvgNode, key: number): React.ReactNode {
  const children = node.children.map((c, j) => (typeof c === 'string' ? c : renderNode(c, j)));
  return React.createElement(node.tag, props(node, key), ...children);
}

/** Desenha uma lista de nós SVG (a árvore montada por `ui/radial/radialScene.ts`). */
export const RadialScene: React.FC<{ nodes: SvgNode[] }> = ({ nodes }) => <>{nodes.map((n, i) => renderNode(n, i))}</>;

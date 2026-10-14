import { OL, TAU } from './geometry';
import { IC, K } from './icons';

export const pr = (r: number, a: number) => (12 + Math.cos(a) * r).toFixed(1) + ',' + (12 + Math.sin(a) * r).toFixed(1);
export const oc = (r: number) => Array.from({ length: 8 }, (_, i) => pr(r, i * Math.PI / 4 + Math.PI / 8)).join(' ');
IC.gear = [
  [
    Array.from({ length: 8 }, (_, i) => {
      const a = i * Math.PI / 4;
      return [[7.6, a - 0.26], [10.8, a - 0.15], [10.8, a + 0.15], [7.6, a + 0.26]]
        .map(([rad, t]) => pr(rad, t)).join(' ');
    }).join(' '),
    'm'
  ],
  [oc(6.4), 'k'],
  [oc(2.7), 'z']
];

let seed = 7;
export function resetSeed(): void {
  seed = 7;
}
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/**
 * Nó de uma árvore SVG descrita como dado. Os desenhistas abaixo montam esta árvore (na mesma ordem em que antes
 * criavam elementos do DOM, o que importa para o sorteio determinístico das rachaduras) e o React a desenha.
 */
export interface SvgNode {
  tag: string;
  attrs: Record<string, string | number>;
  children: Array<SvgNode | string>;
  /** Ouvintes nativos (`pointerenter`, `click`), ligados ao elemento quando ele entra no DOM. */
  on?: Partial<Record<'pointerenter' | 'click', (e: Event) => void>>;
}

export const el = (n: string, a: Record<string, any> = {}, p?: SvgNode | null): SvgNode => {
  const node: SvgNode = { tag: n, attrs: {}, children: [] };
  for (const k in a) node.attrs[k] = typeof a[k] === 'number' ? a[k] : String(a[k]);
  if (p) p.children.push(node);
  return node;
};

/** Move `child` para o fim dos filhos de `parent` (como `appendChild` de um nó que já está lá). */
export function appendLast(parent: SvgNode, child: SvgNode): void {
  const i = parent.children.indexOf(child);
  if (i >= 0) parent.children.splice(i, 1);
  parent.children.push(child);
}

export const pt = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
export const P = (a: [number, number][]) => a.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
export const poly = (a: [number, number][], f: string, p?: SvgNode | null, ln?: number | boolean) =>
  el('polygon', {
    points: P(a),
    fill: f,
    stroke: ln ? OL : f,
    'stroke-width': ln ? 2.4 : 0.6,
    'stroke-linejoin': 'round'
  }, p);

export const line = (a: [number, number][], c: string, w: number, p?: SvgNode | null) =>
  el('polygon', {
    points: P(a),
    fill: 'none',
    stroke: c,
    'stroke-width': w,
    'stroke-linejoin': 'round'
  }, p);

export const hex = (x: number, y: number, r: number, p?: SvgNode | null) =>
  poly(Array.from({ length: 6 }, (_, i) => [x + Math.cos(i * TAU / 6) * r, y + Math.sin(i * TAU / 6) * r]), K.m, p, 1);

export function txt(x: number, y: number, s: string | number, sz: number, f: string, p?: SvgNode | null) {
  const t = el('text', {
    x, y,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-size': sz,
    fill: f,
    'font-family': "'Lilita One', 'Arial Black', sans-serif",
    style: `paint-order:stroke;stroke:${OL};stroke-width:${sz * 0.4};stroke-linejoin:round`
  }, p);
  t.children.push(String(s));
}

export function icon(nm: string, x: number, y: number, s: number, p?: SvgNode | null) {
  const mir = nm === 'arrr' || nm === 'jibr';
  const L = IC[nm === 'arrr' ? 'arrl' : nm === 'jibr' ? 'jib' : nm] || IC.center;
  [1, 0].forEach(sh => {
    const g = el('g', {
      transform: `translate(${x - 12 * s + (sh ? s * 0.9 + 0.7 : 0)},${y - 12 * s + (sh ? s * 1.1 + 0.8 : 0)}) scale(${s})`
    }, p);
    L.forEach(([pts, c]) => el('polygon', {
      points: mir ? pts.split(' ').map(q => { const [a, b] = q.split(','); return (24 - Number(a)) + ',' + b; }).join(' ') : pts,
      fill: sh ? OL : (K[c] || c),
      stroke: OL,
      'stroke-width': 1.5,
      'stroke-linejoin': 'round'
    }, g));
  });
}

export function edge(ri: number, ro: number, a1: number, a2: number, c: string, w: number, p?: SvgNode | null, M = 2) {
  const o: [number, number][] = [], q: [number, number][] = [];
  for (let i = 0; i <= M; i++) {
    const a = a1 + (a2 - a1) * i / M;
    o.push(pt(ro, a));
    q.unshift(pt(ri, a));
  }
  line([...o, ...q], c, w, p);
}

export function wedge(ri: number, ro: number, a1: number, a2: number, cl: string[], p?: SvgNode | null, M = 2) {
  for (let i = 0; i < M; i++) {
    const u = a1 + (a2 - a1) * i / M, v = a1 + (a2 - a1) * (i + 1) / M;
    poly([pt(ro, u), pt(ro, v), pt(ri, v), pt(ri, u)], cl[i % 2], p);
  }
}

export function fan(ri: number, ro: number, a0: number, a1: number, n: number, cl: string[], p?: SvgNode | null) {
  for (let i = 0; i < n; i++) {
    const u = a0 + (a1 - a0) * i / n, v = a0 + (a1 - a0) * (i + 1) / n;
    poly([pt(ro, u), pt(ro, v), pt(ri, v), pt(ri, u)], cl[i % cl.length], p);
  }
}

export const ringCols = (n: number) => Array.from({ length: n }, (_, i) => i % 7 === 3 ? K.ru : i % 2 ? K.m : K.k);

export const wrap = (s: string) => {
  if (s.includes(' / ')) return s.split(' / ');
  if (s.length <= 9) return [s];
  const sp: number[] = [];
  [...s].forEach((c, i) => c === ' ' && sp.push(i));
  if (!sp.length) return [s];
  const m = sp.reduce((a, b) => Math.abs(b - s.length / 2) < Math.abs(a - s.length / 2) ? b : a);
  return [s.slice(0, m), s.slice(m + 1)];
};

export const nm = (x: string) => x.replace(/^\d+\. /, '');

export function crack(c: number, ro: number, p?: SvgNode | null) {
  let r = ro - 14, a = c + (rnd() - 0.5) * 0.25;
  const pts: [number, number][] = [];
  for (let i = 0; i < 4; i++) {
    pts.push(pt(r, a));
    r -= 8 + rnd() * 8;
    a += (rnd() - 0.5) * 0.14;
  }
  el('polyline', { points: P(pts), fill: 'none', stroke: OL, 'stroke-width': 1.8, opacity: 0.8 }, p);
}

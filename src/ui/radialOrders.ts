import { anchorState, ladderState, cameraState, GAME, interactionState } from '../core/state';
import { setFpv } from '../player/playerController';
import { shipModel } from '../ship/ship';
import { canvasEl } from '../core/renderer';
import { fishingSystem, RODS, CAP } from '../world/fishing';
import { bestiaryModal } from './BestiaryModal';
import { playerEquipment } from '../ship/playerEquipment';
import { Audio } from '../core/audio';

let setAllFn: ((val: number) => void) | null = null;
let activeMenu = 'main';
let isOpen = false;
let selectedIndex = -1;
let selectedSubIndex = -1;
let isSubRingActive = false;
let discardConfirmIdx = -1;
let keySelectionStartTime = 0;
let selectedCenterActive = false;
let selectedCenterHalf: 'top' | 'bottom' | null = null;
let toastTimeout: any = null;

let currentPointerDeg = 0;
let isPointerActive = false;
let currentPointerRadius = 124;

let activePointerId = -1;
let justExecutedOnRelease = 0;
const rjoy = { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Constantes e Geometria Low-Poly Pirata
const NS = 'http://www.w3.org/2000/svg';
const OL = '#231009';
const TAU = Math.PI * 2;

const R_DEAD = 10;
const R_SUB_IN = 26;
const R_SUB_OUT = 20;

export const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function getSubTabs(it: any): any[] | null {
  if (!it || it.disabled) return null;
  const subs = typeof it.subTabs === 'function' ? it.subTabs : it.subTabs;
  return subs && subs.length ? subs : null;
}

export function hasSubs(it: any): boolean {
  const subs = getSubTabs(it);
  return !!(subs && subs.length > 0);
}

export function getSubTabAngles(itemIndex: number, totalItems: number, item: any): number[] {
  const subs = getSubTabs(item);
  if (!subs || !subs.length || totalItems <= 0) return [];
  const numSubs = subs.length;
  const isFullCircle = item.subRingMode === 'fullCircle';
  const step = TAU / totalItems;
  const fanSpan = isFullCircle ? TAU : Math.min(0.27 * numSubs, step * 1.6);
  const sw = fanSpan / numSubs;

  if (isFullCircle) {
    return subs.map((_: any, j: number) => (j * sw) % TAU);
  } else {
    const centerAng = itemIndex * step;
    return subs.map((_: any, j: number) => {
      const a = centerAng + ((j + 0.5) / numSubs - 0.5) * fanSpan;
      return (a % TAU + TAU) % TAU;
    });
  }
}

export function resolveStickSelection(
  jdx: number,
  jdy: number,
  items: any[],
  prev: { index: number; sub: number; ring: boolean }
): { index: number; sub: number; ring: boolean } {
  const dist = Math.hypot(jdx, jdy);
  if (dist < R_DEAD || !items.length) {
    return { index: -1, sub: -1, ring: false };
  }

  const ang = (Math.atan2(jdy, jdx) + Math.PI / 2 + TAU) % TAU;
  const ring = prev.ring ? dist >= R_SUB_OUT : dist >= R_SUB_IN;

  // No anel externo o item principal fica travado
  const locked = ring && prev.index >= 0 && hasSubs(items[prev.index]);
  const index = locked
    ? prev.index
    : Math.round(ang / (TAU / items.length)) % items.length;

  let sub = -1;
  if (ring && hasSubs(items[index])) {
    let best = Infinity;
    getSubTabAngles(index, items.length, items[index]).forEach((c, j) => {
      const d = Math.abs(angDiff(ang, c));
      if (d < best) {
        best = d;
        sub = j;
      }
    });
  }
  return { index, sub, ring };
}

const K: Record<string, string> = {
  c: '#fff0c8', q: '#e2c88f', g: '#ffc247', G: '#e09a1c',
  k: '#c4cbd0', m: '#868e94', d: '#535a60', r: '#e0553a',
  n: '#8a5230', w: '#d9954f', o: '#ff8a2a', y: '#ffe066',
  s: '#3fa0c4', S: '#2a7090', R: '#a8321f', e: '#6e4a30',
  z: '#3a2418', ru: '#c25a28'
};

const MAST: [string, string] = ['11.2,2 12.8,2 12.8,21 11.2,21', 'n'];
const HULL: [string, string] = ['3,19 21,19 18.5,22 5.5,22', 'w'];

const fishSvg = (a: string, b: string): [string, string][] => [
  ['4,12 9,7.5 15,8 19,12', a],
  ['4,12 19,12 15,16 9,16.5', b],
  ['19,12 23,7.5 23,16.5', b],
  ['9,7.5 12,4.5 15,8', b],
  ['6,10.5 7.8,10.5 7.8,12.3 6,12.3', 'c']
];

const IC: Record<string, [string, string][]> = {
  anchor: [
    ['12,2 15,4.5 12,7 9,4.5', 'k'],
    ['10.8,7 12,7 12,19 10.8,19', 'k'],
    ['12,7 13.2,7 13.2,19 12,19', 'm'],
    ['7,9.5 17,9.5 17,11.5 7,11.5', 'k'],
    ['3,13 6,15 12,19.5 12,22 5.5,19.5 2.5,15', 'd'],
    ['21,13 18,15 12,19.5 12,22 18.5,19.5 21.5,15', 'm']
  ],
  sail: [
    ['12,3 12,17 4,17', 'c'],
    ['12,3 20,17 12,17', 'q'],
    MAST,
    HULL
  ],
  sailh: [
    ['12,10 12,17 6,17', 'c'],
    ['12,10 18,17 12,17', 'q'],
    MAST,
    HULL
  ],
  saild: [
    ['5,6 12,6 12,9.5 5,9.5', 'c'],
    ['12,6 19,6 19,9.5 12,9.5', 'q'],
    ['5,9.5 19,9.5 19,11 5,11', 'n'],
    MAST,
    HULL
  ],
  lantern: [
    ['9,2.5 15,2.5 15,4.5 9,4.5', 'd'],
    ['8,4.5 16,4.5 14.5,7 9.5,7', 'm'],
    ['8.5,7 12,7 12,18 8.5,18', 'y'],
    ['12,7 15.5,7 15.5,18 12,18', 'g'],
    ['12,9.5 14,13.5 12,17 10,13.5', 'o'],
    ['7.5,18 16.5,18 15,21.5 9,21.5', 'd']
  ],
  arrl: [
    ['2.5,12 11,4 11,8.5 21.5,8.5 21.5,12', 'g'],
    ['2.5,12 21.5,12 21.5,15.5 11,15.5 11,20', 'G']
  ],
  center: [
    ['12,2.5 18.7,5.3 21.5,12 18.7,18.7 12,21.5 5.3,18.7 2.5,12 5.3,5.3', 'w'],
    ['12,6 16.2,7.8 18,12 16.2,16.2 12,18 7.8,16.2 6,12 7.8,7.8', 'n'],
    ['11,6 13,6 13,18 11,18', 'w'],
    ['6,11 18,11 18,13 6,13', 'w'],
    ['9.8,9.8 14.2,9.8 14.2,14.2 9.8,14.2', 'g']
  ],
  eye: [
    ['2,12 12,5 22,12 12,19', 'c'],
    ['12,5 22,12 12,19', 'q'],
    ['8.5,12 12,8.5 15.5,12 12,15.5', 's'],
    ['10.8,10.8 13.2,10.8 13.2,13.2 10.8,13.2', 'n']
  ],
  x: [
    ['5,8 8,5 12,9 16,5 19,8 15,12 19,16 16,19 12,15 8,19 5,16 9,12', 'r']
  ],
  bag: [
    ['10,2.5 14,2.5 14,5 10,5', 'd'],
    ['5.5,8 12,8 12,21 5,21', 'w'],
    ['12,8 18.5,8 19,21 12,21', 'n'],
    ['7.5,15 11,15 11,19 7.5,19', 'n'],
    ['6,5 18,5 18.5,10 12,12.5 5.5,10', 'G'],
    ['11,10.5 13,10.5 13,14 11,14', 'k']
  ],
  book: [
    ['3,5 12,7 12,21 3,19', 'r'],
    ['12,7 21,5 21,19 12,21', 'R'],
    ['4.5,7 12,8.8 12,19 4.5,17.2', 'c'],
    ['12,8.8 19.5,7 19.5,17.2 12,19', 'q'],
    ['11.3,8 12.7,8 12.7,20 11.3,20', 'R']
  ],
  rod: [
    ['2.5,20.5 4.2,22 21,5.5 19.5,3.8', 'n'],
    ['21,5.5 22,5.5 22,14 21,14', 'c'],
    ['19.5,14 23,14 23,17 21,19.5 18.5,18.5 20.5,17 20.5,15.5', 'g'],
    ['8.5,15.8 10.1,16.4 10.7,18 10.1,19.6 8.5,20.2 6.9,19.6 6.3,18 6.9,16.4', 'm']
  ],
  spy: [
    ['2.5,10.5 7,10 7,14 2.5,13.5', 'd'],
    ['7,8.5 13,8 13,16 7,15.5', 'w'],
    ['13,7 20,5.5 20,18.5 13,17', 'g'],
    ['20,5.5 22.5,7.5 22.5,16.5 20,18.5', 's'],
    ['12.3,8 13.7,7.8 13.7,16.2 12.3,16', 'n']
  ],
  cam: [
    ['4.5,4 9,4 9,8.5 4.5,8.5', 'm'],
    ['9.5,4 14,4 14,8.5 9.5,8.5', 'm'],
    ['3,9 15,9 15,18 3,18', 'd'],
    ['15,12 21.5,9 21.5,18 15,15', 'k'],
    ['5,11 8,11 8,14 5,14', 'r']
  ],
  trash: [
    ['10,4 14,4 14,6 10,6', 'm'],
    ['6,6 18,6 18,8 6,8', 'k'],
    ['7,8 12,8 12,21 8,21', 'm'],
    ['12,8 17,8 16,21 12,21', 'd']
  ],
  empty: [
    ['5,5 19,5 19,19 5,19', 'e'],
    ['8,8 16,8 16,16 8,16', 'z']
  ],
  jib: [
    ['11,3 11,17 3,17', 'c'],
    ['11,3 11,17 7,17', 'q'],
    MAST,
    HULL
  ],
  midsail: [
    ['5,6 19,6 17,15 7,15', 'c'],
    ['12,6 19,6 17,15 12,15', 'q'],
    MAST,
    HULL
  ],
  topsail: [
    ['6,3.5 18,3.5 16.5,10 7.5,10', 'c'],
    ['12,3.5 18,3.5 16.5,10 12,10', 'q'],
    MAST,
    HULL
  ],
  hand: [
    ['6.5,6 9,6 9,11 6.5,11', 'w'],
    ['9.5,4 12,4 12,11 9.5,11', 'w'],
    ['12.5,3.5 15,3.5 15,11 12.5,11', 'w'],
    ['15.5,5 18,5 18,11 15.5,11', 'w'],
    ['6,11 18,11 17,20 8,20', 'w'],
    ['3,12 6.5,10.5 7.5,15 4,15.5', 'G']
  ],
  belt: [
    ['2,9 22,9 22,12 2,12', 'w'],
    ['2,12 22,12 22,15 2,15', 'n'],
    ['9,7 15,7 15,17 9,17', 'g'],
    ['10.8,9.5 13.2,9.5 13.2,14.5 10.8,14.5', 'z']
  ]
};

IC.vela = IC.sail;
IC.back = IC.arrl;
IC.fishs = fishSvg('s', 'S');
IC.fisho = fishSvg('o', 'ru');
IC.fishk = fishSvg('k', 'm');
IC.ancd = [...IC.anchor, ['19,2 22,2 22,7 24,7 20.5,11 17,7 19,7', 'g']];
IC.ancu = [...IC.anchor, ['19,11 22,11 22,6 24,6 20.5,2 17,6 19,6', 'g']];
IC.lamp0 = IC.lantern.map(([p, c]) => [p, ({ y: 'k', g: 'm', o: 'd' } as Record<string, string>)[c] || c]);

const pr = (r: number, a: number) => (12 + Math.cos(a) * r).toFixed(1) + ',' + (12 + Math.sin(a) * r).toFixed(1);
const oc = (r: number) => Array.from({ length: 8 }, (_, i) => pr(r, i * Math.PI / 4 + Math.PI / 8)).join(' ');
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
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const el = (n: string, a: Record<string, any> = {}, p?: Element | null) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, String(a[k]));
  if (p) p.appendChild(e);
  return e;
};

const pt = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
const P = (a: [number, number][]) => a.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
const poly = (a: [number, number][], f: string, p?: Element | null, ln?: number | boolean) =>
  el('polygon', {
    points: P(a),
    fill: f,
    stroke: ln ? OL : f,
    'stroke-width': ln ? 2.4 : 0.6,
    'stroke-linejoin': 'round'
  }, p);

const line = (a: [number, number][], c: string, w: number, p?: Element | null) =>
  el('polygon', {
    points: P(a),
    fill: 'none',
    stroke: c,
    'stroke-width': w,
    'stroke-linejoin': 'round'
  }, p);

const hex = (x: number, y: number, r: number, p?: Element | null) =>
  poly(Array.from({ length: 6 }, (_, i) => [x + Math.cos(i * TAU / 6) * r, y + Math.sin(i * TAU / 6) * r]), K.m, p, 1);

function txt(x: number, y: number, s: string | number, sz: number, f: string, p?: Element | null) {
  const t = el('text', {
    x, y,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-size': sz,
    fill: f,
    'font-family': "'Lilita One', 'Arial Black', sans-serif",
    style: `paint-order:stroke;stroke:${OL};stroke-width:${sz * 0.4};stroke-linejoin:round`
  }, p);
  t.textContent = String(s);
}

function icon(nm: string, x: number, y: number, s: number, p?: Element | null) {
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

function edge(ri: number, ro: number, a1: number, a2: number, c: string, w: number, p?: Element | null, M = 2) {
  const o: [number, number][] = [], q: [number, number][] = [];
  for (let i = 0; i <= M; i++) {
    const a = a1 + (a2 - a1) * i / M;
    o.push(pt(ro, a));
    q.unshift(pt(ri, a));
  }
  line([...o, ...q], c, w, p);
}

function wedge(ri: number, ro: number, a1: number, a2: number, cl: string[], p?: Element | null, M = 2) {
  for (let i = 0; i < M; i++) {
    const u = a1 + (a2 - a1) * i / M, v = a1 + (a2 - a1) * (i + 1) / M;
    poly([pt(ro, u), pt(ro, v), pt(ri, v), pt(ri, u)], cl[i % 2], p);
  }
}

function fan(ri: number, ro: number, a0: number, a1: number, n: number, cl: string[], p?: Element | null) {
  for (let i = 0; i < n; i++) {
    const u = a0 + (a1 - a0) * i / n, v = a0 + (a1 - a0) * (i + 1) / n;
    poly([pt(ro, u), pt(ro, v), pt(ri, v), pt(ri, u)], cl[i % cl.length], p);
  }
}

const ringCols = (n: number) => Array.from({ length: n }, (_, i) => i % 7 === 3 ? K.ru : i % 2 ? K.m : K.k);

const wrap = (s: string) => {
  if (s.includes(' / ')) return s.split(' / ');
  if (s.length <= 9) return [s];
  const sp: number[] = [];
  [...s].forEach((c, i) => c === ' ' && sp.push(i));
  if (!sp.length) return [s];
  const m = sp.reduce((a, b) => Math.abs(b - s.length / 2) < Math.abs(a - s.length / 2) ? b : a);
  return [s.slice(0, m), s.slice(m + 1)];
};

const nm = (x: string) => x.replace(/^\d+\. /, '');

function crack(c: number, ro: number, p?: Element | null) {
  let r = ro - 14, a = c + (rnd() - 0.5) * 0.25;
  const pts: [number, number][] = [];
  for (let i = 0; i < 4; i++) {
    pts.push(pt(r, a));
    r -= 8 + rnd() * 8;
    a += (rnd() - 0.5) * 0.14;
  }
  el('polyline', { points: P(pts), fill: 'none', stroke: OL, 'stroke-width': 1.8, opacity: 0.8 }, p);
}

const WN = [['#d9954f','#b2703c'],['#cc8745','#a5663a'],['#d6924c','#ae6c3a'],['#c98443','#a0623a']];
const WA = ['#ffcf6e','#f0a24a'];
const PN = ['#9a5f33','#7a4526'];
const PA = ['#d98f45','#b86f32'];
const WD = ['#8a7a6a','#6e6256'];
const PD = ['#5e5248','#4a4038'];
const WH = ['#e8604a','#b8402a'];
const PH = ['#c24a35','#962f20'];

const LANTERN_SUB_TABS = [
  { id: 'hand', label: 'Na Mão', fullLabel: 'Empunhar na Mão Esquerda', icon: 'hand' },
  { id: 'belt', label: 'No Cinto', fullLabel: 'Guardar no Cinto', icon: 'belt' }
];

function getToolsSubTabs() {
  const isShovelDig = playerEquipment.currentTool === 'shovel' && playerEquipment.shovelMode === 'dig';
  const isShovelFill = playerEquipment.currentTool === 'shovel' && playerEquipment.shovelMode === 'fill';
  const isBomb = playerEquipment.currentTool === 'bomb';
  const isNone = playerEquipment.currentTool === 'none';

  return [
    {
      id: 'shovel_dig',
      label: 'Pá: Cavar',
      subLabel: 'Escavar',
      fullLabel: 'Pá de Ferro: Modo Cavar (reduz relevo)',
      icon: 'gear',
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
      icon: 'gear',
      isEquipped: isShovelFill,
      action: () => {
        playerEquipment.equipTool('shovel', 'fill');
        showOrderToast('Pá equipada no modo Aterrar!');
        closeRadialMenu();
      }
    },
    {
      id: 'bomb',
      label: 'Bomba',
      subLabel: 'Arremesso',
      fullLabel: 'Bomba Naval: Arremessar e Explodir crateras',
      icon: 'gear',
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

function getFishingRodSubTabs() {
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

function showRightJoycon(x: number, y: number) {
  rjoy.x0 = x;
  rjoy.y0 = y;
  rjoy.dx = 0;
  rjoy.dy = 0;
  const base = document.getElementById('joy-right-base');
  const knob = document.getElementById('joy-right-knob');
  if (base) {
    base.style.left = x + 'px';
    base.style.top = y + 'px';
    base.style.display = 'block';
  }
  if (knob) {
    knob.style.transform = 'translate(-50%, -50%)';
  }
}

function updateRightJoyconKnob(x: number, y: number) {
  rjoy.dx = x - rjoy.x0;
  rjoy.dy = y - rjoy.y0;
  const knob = document.getElementById('joy-right-knob');
  if (knob) {
    const dist = Math.hypot(rjoy.dx, rjoy.dy);
    const maxR = 36;
    const clampedDist = Math.min(dist, maxR);
    const ang = Math.atan2(rjoy.dy, rjoy.dx);
    const kx = Math.cos(ang) * clampedDist;
    const ky = Math.sin(ang) * clampedDist;
    knob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;
  }
}

function hideRightJoycon() {
  rjoy.dx = 0;
  rjoy.dy = 0;
  const base = document.getElementById('joy-right-base');
  const knob = document.getElementById('joy-right-knob');
  if (base) base.style.display = 'none';
  if (knob) knob.style.transform = 'translate(-50%, -50%)';
}

function updateNeedleVisual(deg: number, radius: number, active: boolean) {
  currentPointerDeg = deg;
  currentPointerRadius = radius;
  isPointerActive = active;

  const needle = document.getElementById('radial-needle');
  if (needle) {
    needle.setAttribute('transform', `rotate(${deg.toFixed(1)})`);
    needle.setAttribute('opacity', active ? '1' : '0.35');

    const guide = document.getElementById('radial-needle-guide');
    if (guide) {
      guide.setAttribute('y2', (-radius).toFixed(1));
      guide.setAttribute('opacity', active ? '0.85' : '0.2');
    }
    const tip = document.getElementById('radial-needle-tip');
    if (tip) {
      tip.setAttribute('transform', `translate(0, ${(-radius).toFixed(1)})`);
    }
  }
}

function createRadialNeedle(container: Element) {
  const layer = el('g', { id: 'radial-needle-layer', 'pointer-events': 'none' }, container);

  // Rosa dos ventos sutil de fundo (marcas a cada 22.5 graus para precisão náutica em 360°)
  const compassRing = el('g', { opacity: 0.35 }, layer);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const isMajor = i % 4 === 0;
    const isMid = i % 2 === 0;
    const r1 = 57;
    const r2 = isMajor ? 70 : isMid ? 65 : 61;
    line([pt(r1, a), pt(r2, a)], isMajor ? K.g : isMid ? K.k : K.m, isMajor ? 1.8 : 1, compassRing);
  }

  // Agulha e Guia de Mira 360 Graus
  const needle = el('g', {
    id: 'radial-needle',
    class: 'radial-needle-pivot',
    transform: `rotate(${currentPointerDeg.toFixed(1)})`,
    opacity: isPointerActive ? 1 : 0.35
  }, layer);

  // Linha guia de mira pontilhada estendida do centro até o raio
  el('line', {
    id: 'radial-needle-guide',
    x1: 0,
    y1: -28,
    x2: 0,
    y2: -currentPointerRadius,
    stroke: K.g,
    'stroke-width': 1.6,
    'stroke-dasharray': '3,3',
    opacity: isPointerActive ? 0.85 : 0.2
  }, needle);

  // Agulha Bússola Náutica Dourada (apontada para -Y)
  // Lado claro (luz): triângulo esquerdo
  poly([[0, -82], [-5.5, -28], [0, -18]], K.y, needle);
  // Lado escuro (sombra): triângulo direito
  poly([[0, -82], [5.5, -28], [0, -18]], K.G, needle);
  // Borda metálica da agulha
  poly([[0, -82], [-5.5, -28], [0, -18], [5.5, -28]], OL, needle);

  // Contra-peso da agulha (para baixo: +Y)
  poly([[0, 22], [-4, 10], [0, 6]], K.m, needle);
  poly([[0, 22], [4, 10], [0, 6]], K.d, needle);
  line([[0, 22], [-4, 10], [0, 6], [4, 10]], OL, 1.2, needle);

  // Ponta diamante indicadora dourada (acompanha dinamicamente o raio do setor selecionado)
  const tipGroup = el('g', {
    id: 'radial-needle-tip',
    transform: `translate(0, ${-currentPointerRadius})`
  }, needle);

  poly([
    [0, -7],
    [5.5, 0],
    [0, 5],
    [-5.5, 0]
  ], K.g, tipGroup);
  poly([
    [0, -7],
    [0, 5],
    [-5.5, 0]
  ], K.y, tipGroup);
  line([
    [0, -7],
    [5.5, 0],
    [0, 5],
    [-5.5, 0],
    [0, -7]
  ], OL, 1.5, tipGroup);

  // Rebite central de latão
  poly([[-5, -5], [5, -5], [5, 5], [-5, 5]], K.g, needle);
  hex(0, 0, 3.5, needle);
}

export function registerRadialHelpers(helpers: any) {
  if (helpers && helpers.setAll) {
    setAllFn = helpers.setAll;
  }
}

export function showOrderToast(msg: string) {
  const toast = document.getElementById('order-toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 2500);
}

export function setSailHoist(group: string, hoistVal: number) {
  if (!shipModel || !shipModel.sails) return;
  shipModel.sails.forEach(so => {
    if (group === 'all') {
      so.t = hoistVal;
    } else if (group === 'front' && so.name === 'Bujarrona') {
      so.t = hoistVal;
    } else if (group === 'grande' && so.name === 'Grande') {
      so.t = hoistVal;
    } else if (group === 'gavea' && so.name === 'Gávea') {
      so.t = hoistVal;
    } else if (group === 'joanete' && so.name === 'Joanete') {
      so.t = hoistVal;
    } else if (group === 'rear' && so.name === 'Mezena') {
      so.t = hoistVal;
    } else if (group === 'main' && (so.name === 'Grande' || so.name === 'Gávea' || so.name === 'Joanete')) {
      so.t = hoistVal;
    }
  });
}

export function setRigRotation(group: string, dir: string) {
  if (!shipModel || !shipModel.rigs) return;
  shipModel.rigs.forEach(g => {
    let targetAngle = 0;
    if (dir === 'port') targetAngle = -g.lim;
    else if (dir === 'starboard') targetAngle = g.lim;
    else targetAngle = 0;

    if (group === 'all') {
      g.t = targetAngle;
    } else if (group === 'front' && g.name === 'Bujarrona') {
      g.t = targetAngle;
    } else if (group === 'main' && g.name === 'Principal') {
      g.t = targetAngle;
    } else if (group === 'rear' && g.name === 'Mezena') {
      g.t = targetAngle;
    }
  });
}

const SAIL_SUB_TABS = [
  { id: 'front', label: 'Proa', fullLabel: 'Vela da Proa (Bujarrona)', icon: 'jib' },
  { id: 'grande', label: 'Grande', fullLabel: 'Vela Grande (Mastro Principal)', icon: 'sail' },
  { id: 'gavea', label: 'Gávea', fullLabel: 'Vela da Gávea (Mastro Principal)', icon: 'midsail' },
  { id: 'joanete', label: 'Joanete', fullLabel: 'Vela do Joanete (Mastro Principal)', icon: 'topsail' },
  { id: 'rear', label: 'Popa', fullLabel: 'Vela da Popa (Mezena)', icon: 'jibr' }
];

const RIG_SUB_TABS = [
  { id: 'front', label: 'Proa', fullLabel: 'Verga da Proa (Bujarrona)', icon: 'jib' },
  { id: 'main', label: 'Mastro', fullLabel: 'Vergas do Mastro Principal', icon: 'sail' },
  { id: 'rear', label: 'Popa', fullLabel: 'Verga da Popa (Mezena)', icon: 'jibr' }
];

const MENUS: Record<string, any> = {
  main: {
    title: 'ORDENS DO CAPITÃO',
    items: [
      {
        id: 'anchor',
        label: 'Âncora',
        icon: 'anchor',
        desc: 'Baixar ou içar a âncora do galeão',
        action: () => {
          anchorState.t = anchorState.t > 0.5 ? 0 : 1;
          if (anchorState.t > 0.5) Audio.play('anchor_drop');
          else Audio.play('anchor_raise');
          showOrderToast('Capitão ordenou: ' + (anchorState.t > 0.5 ? 'Baixar Âncora!' : 'Subir Âncora!'));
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
            shipModel.lanterns.forEach((l: any) => {
              l.on = targetOn;
              if (l.light) l.light.intensity = targetOn ? 1.6 : 0;
              if (l.mat) l.mat.emissiveIntensity = targetOn ? 0.9 : 0.05;
            });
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
        desc: 'Repara 10% do casco (custa 5 de madeira, requer âncora)',
        action: () => {
          if (anchorState.t <= 0.5) {
            showOrderToast('Capitão: Preciso fundear para reparar!');
            return;
          }
          if (GAME.wood < 5) {
            showOrderToast('Capitão: Precisamos de mais madeira!');
            return;
          }
          if (GAME.hp >= 100) {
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
          anchorState.t = 1;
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
          anchorState.t = 0;
          Audio.play('anchor_raise');
          showOrderToast('Capitão ordenou: Subir Âncora!');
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
            shipModel.lanterns.forEach((l: any) => {
              l.on = targetOn;
              if (l.light) l.light.intensity = targetOn ? 1.6 : 0;
              if (l.mat) l.mat.emissiveIntensity = targetOn ? 0.9 : 0.05;
            });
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
            if (bestiaryModal) bestiaryModal.open();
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
            } else if (playerEquipment.currentTool === 'bomb') {
              return 'Bomba Naval';
            }
            return 'Ferramentas';
          },
          icon: 'gear',
          get disabled() {
            return off;
          },
          get desc() {
            if (off) return 'Desativada na Câmera Livre (entre em FPV para usar ferramentas)';
            if (!playerEquipment) return 'Ferramentas de relevo e escavação';
            const cur = playerEquipment.currentTool === 'shovel' 
              ? (playerEquipment.shovelMode === 'dig' ? 'Pá (Cavar)' : 'Pá (Aterrar)') 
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
    get title() { return `MOCHILA (${GAME.backpack.length}/8)`; },
    get items() {
      const items: any[] = [];
      for (let i = 0; i < 8; i++) {
        const fish = GAME.backpack[i];
        if (fish) {
          const isConfirming = discardConfirmIdx === i;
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
                discardConfirmIdx = -1;
                selectedIndex = -1;
                selectedSubIndex = -1;
                isSubRingActive = false;
                renderRadialMenu();
              } else {
                discardConfirmIdx = i;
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
              discardConfirmIdx = -1;
              selectedIndex = -1;
              selectedSubIndex = -1;
              isSubRingActive = false;
              showOrderToast('Este slot está vazio.');
            }
          });
        }
      }
      return items;
    }
  }
};

export function isRadialMenuOpen() {
  return isOpen;
}

export function getActiveRadialMenu(): string {
  return activeMenu;
}

export function registerRadialMenu(key: string, def: any) { MENUS[key] = def; }
export function registerRadialIcons(map: Record<string, [string, string][]>) { Object.assign(IC, map); }

export function openRadialMenu(menuKey = 'main') {
  isOpen = true;
  activeMenu = menuKey;
  selectedIndex = -1;
  selectedSubIndex = -1;
  isSubRingActive = false;
  discardConfirmIdx = -1;
  selectedCenterActive = false;
  selectedCenterHalf = null;
  rjoy.id = -1;
  rjoy.dx = 0;
  rjoy.dy = 0;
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
  isOpen = false;
  selectedIndex = -1;
  selectedSubIndex = -1;
  isSubRingActive = false;
  discardConfirmIdx = -1;
  selectedCenterActive = false;
  selectedCenterHalf = null;
  rjoy.id = -1;
  rjoy.dx = 0;
  rjoy.dy = 0;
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
    if (isOpen) closeRadialMenu();
  }
}

function renderRadialMenu() {
  const menu = MENUS[activeMenu] || MENUS.main;
  const titleEl = document.getElementById('radial-title');
  if (titleEl) {
    const rawTitle = typeof menu.title === 'function' ? menu.title() : menu.title;
    titleEl.textContent = rawTitle.replace(/[^\w\sÀ-ÿ\(\)\/\:\-\,\.]/g, '').trim();
  }

  const slicesGroup = document.getElementById('gta-slices-group');
  if (!slicesGroup) return;
  slicesGroup.innerHTML = '';
  seed = 7;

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
    const act = (k === selectedIndex) && (selectedSubIndex < 0) && !dis;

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
      if (selectedIndex !== k || selectedSubIndex !== -1) {
        selectedIndex = k;
        selectedSubIndex = -1;
        selectedCenterActive = false;
        selectedCenterHalf = null;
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
  const it = (selectedIndex >= 0 && selectedIndex < items.length) ? items[selectedIndex] : null;
  const SB = getSubTabs(it);

  if (SB) {
    const isFullCircle = it.subRingMode === 'fullCircle';
    const c = selectedIndex * step - Math.PI / 2;
    const w = isFullCircle ? TAU : Math.min(0.27 * SB.length, step * 1.6);
    const sw = w / SB.length;
    const sa = isFullCircle ? (-Math.PI / 2 - sw / 2) : (c - w / 2);

    SB.forEach((sb: any, j: number) => {
      const b1 = sa + j * sw + 0.014;
      const b2 = sa + (j + 1) * sw - 0.014;
      const act = j === selectedSubIndex;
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
        if (selectedSubIndex !== j) {
          selectedSubIndex = j;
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
    const sel = selectedCenterHalf === key;
    const ig = el('g', { 'pointer-events': 'none' }, h);

    fan(40, 54, A, B, 6, sel ? ['#ffd25a', '#e0a02a'] : (top ? [K.k, K.m, K.k, K.m, K.ru, K.m] : [K.m, K.ru, K.m, K.k, K.m, K.k]), h);
    poly(Array.from({ length: 7 }, (_, i) => pt(40, A + (B - A) * i / 6)), sel ? '#7a4a1a' : '#3c4349', h);
    line(Array.from({ length: 7 }, (_, i) => pt(54, A + (B - A) * i / 6)), OL, 2.4, h);

    h.appendChild(ig);
    icon(ic, 0, top ? -26 : 13, 0.95, ig);
    txt(0, top ? -6 : 33, lbl, 9.5, K.c, ig);

    h.onpointerenter = () => {
      if (selectedCenterHalf !== key || selectedIndex !== -1 || selectedSubIndex !== -1) {
        selectedIndex = -1;
        selectedSubIndex = -1;
        selectedCenterActive = false;
        selectedCenterHalf = key;
        renderRadialMenu();
      }
    };
    return h;
  };

  if (it) {
    // Fatias e sub-abas mostram SOMENTE ícone grande; ao apontar, o hub central mostra o ícone e o nome dela!
    const sb = (selectedSubIndex >= 0 && SB) ? SB[selectedSubIndex] : null;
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
      selectedIndex = -1;
      selectedSubIndex = -1;
      selectedCenterHalf = null;
      selectedCenterActive = false;
      renderRadialMenu();
    };
  } else if (activeMenu === 'main') {
    // Sem seleção no menu principal: hub dividido com engrenagem + MENU (em cima) e X + FECHAR (embaixo)
    const topHalf = half(1, 'top', 'MENU', 'gear');
    topHalf.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      activeMenu = 'submenus';
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      selectedCenterHalf = null;
      selectedCenterActive = false;
      renderRadialMenu();
    };

    const botHalf = half(0, 'bottom', 'FECHAR', 'x');
    botHalf.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      closeRadialMenu();
    };
  } else {
    // Nos submenus: VOLTAR; no inventário: FECHAR
    const isSubmenu = !!menu.parent;
    const h = el('g', { class: 'sl gta-center-hub-button' }, hg);
    const ig = el('g', { 'pointer-events': 'none' }, h);
    disc(h, selectedCenterActive);
    h.appendChild(ig);

    icon(isSubmenu ? 'back' : 'x', 0, -8, 1.2, ig);
    txt(0, 24, isSubmenu ? 'VOLTAR' : 'FECHAR', 10.5, K.c, ig);

    h.onpointerenter = () => {
      if (!selectedCenterActive || selectedIndex !== -1 || selectedSubIndex !== -1) {
        selectedIndex = -1;
        selectedSubIndex = -1;
        isSubRingActive = false;
        selectedCenterActive = true;
        selectedCenterHalf = null;
        renderRadialMenu();
      }
    };

    h.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() - justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
      if (menu.parent) {
        activeMenu = menu.parent;
        selectedIndex = -1;
        selectedSubIndex = -1;
        isSubRingActive = false;
        selectedCenterActive = false;
        selectedCenterHalf = null;
        discardConfirmIdx = -1;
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
      const sb = (selectedSubIndex >= 0 && SB) ? SB[selectedSubIndex] : null;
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
    } else if (selectedCenterHalf === 'top') {
      hubDesc.textContent = 'Menu: Categorias de ordens avançadas do galeão.';
    } else if (selectedCenterHalf === 'bottom') {
      hubDesc.textContent = 'Fechar o menu de ordens.';
    } else if (selectedCenterActive) {
      hubDesc.textContent = menu.parent ? 'Voltar ao menu anterior.' : 'Fechar o menu.';
    } else {
      if (activeMenu === 'backpack_slots') {
        hubDesc.textContent = 'Mochila: Selecione um peixe para descartar ou ver detalhes.';
      } else if (activeMenu === 'inventory') {
        hubDesc.textContent = 'Inventário: Acesse a mochila, ferramentas, vara de pesca, lanterna ou luneta.';
      } else if (activeMenu === 'submenus') {
        hubDesc.textContent = 'Categorias: Escolha uma categoria para abrir ordens avançadas.';
      } else {
        hubDesc.textContent = 'Ordens do Capitão: Selecione uma ordem rápida para controlar o galeão.';
      }
    }
  }
}

function executeItem(item: any, subIndex = -1) {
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
    activeMenu = item.target;
    selectedIndex = -1;
    selectedSubIndex = -1;
    isSubRingActive = false;
    renderRadialMenu();
    return;
  }

  if (item.subType === 'sail_hoist') {
    const sub = subIndex >= 0 && item.subTabs ? item.subTabs[subIndex] : null;
    const group = sub ? sub.id : 'all';
    setSailHoist(group, item.hoistVal);
    if (group === 'all' && setAllFn) setAllFn(item.hoistVal);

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
  if (!isOpen) return;
  const menu = MENUS[activeMenu] || MENUS.main;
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
    if (selectedIndex !== -1 || selectedSubIndex !== -1 || selectedCenterActive !== false || selectedCenterHalf !== null) {
      selectedIndex = -1;
      selectedSubIndex = -1;
      selectedCenterActive = false;
      selectedCenterHalf = null;
      updateNeedleVisual(0, 50, false);
      renderRadialMenu();
    }
    return;
  }

  if (inCenter) {
    if (activeMenu === 'main') {
      const targetHalf = dy < 0 ? 'top' : 'bottom';
      if (selectedCenterHalf !== targetHalf || selectedIndex !== -1 || selectedSubIndex !== -1 || selectedCenterActive !== false) {
        selectedIndex = -1;
        selectedSubIndex = -1;
        selectedCenterActive = false;
        selectedCenterHalf = targetHalf;
        updateNeedleVisual(targetHalf === 'top' ? 0 : 180, 48, true);
        renderRadialMenu();
      }
    } else {
      if (!selectedCenterActive || selectedIndex !== -1 || selectedSubIndex !== -1 || selectedCenterHalf !== null) {
        selectedIndex = -1;
        selectedSubIndex = -1;
        selectedCenterActive = true;
        selectedCenterHalf = null;
        updateNeedleVisual(0, 48, true);
        renderRadialMenu();
      }
    }
    return;
  }

  if (selectedCenterActive !== false || selectedCenterHalf !== null) {
    selectedCenterActive = false;
    selectedCenterHalf = null;
  }

  const step = TAU / total;
  const isOuter = svgDist > 100;

  // Cálculo angular exato para seleção de fatia e sub-aba
  const ang = (Math.atan2(dy, dx) + Math.PI / 2 + TAU) % TAU;
  const locked = isOuter && selectedIndex >= 0 && hasSubs(items[selectedIndex]);
  const bestIndex = locked
    ? selectedIndex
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

  isSubRingActive = isOuter;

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

  if (bestIndex !== selectedIndex || bestSubIndex !== selectedSubIndex) {
    selectedIndex = bestIndex;
    selectedSubIndex = bestSubIndex;
    renderRadialMenu();
  }
}


export function executeSelectedRadialAction(): boolean {
  if (!isOpen) return false;

  if (activeMenu === 'main') {
    if (selectedCenterHalf === 'top') {
      activeMenu = 'submenus';
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      selectedCenterHalf = null;
      selectedCenterActive = false;
      renderRadialMenu();
      return true;
    }
    if (selectedCenterHalf === 'bottom') {
      closeRadialMenu();
      return true;
    }
  } else {
    if (selectedCenterActive) {
      const menu = MENUS[activeMenu] || MENUS.main;
      if (menu.parent) {
        activeMenu = menu.parent;
        selectedIndex = -1;
        selectedSubIndex = -1;
        isSubRingActive = false;
        selectedCenterActive = false;
        selectedCenterHalf = null;
        discardConfirmIdx = -1;
        renderRadialMenu();
        return true;
      } else {
        closeRadialMenu();
        return true;
      }
    }
  }

  const menu = MENUS[activeMenu] || MENUS.main;
  const items = typeof menu.items === 'function' ? menu.items() : menu.items;
  if (selectedIndex >= 0) {
    const item = items[selectedIndex];
    if (item) {
      executeItem(item, selectedSubIndex);
      return true;
    }
  } else if (selectedIndex === -1) {
    if (menu.parent) {
      activeMenu = menu.parent;
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      renderRadialMenu();
      return true;
    } else {
      closeRadialMenu();
      return true;
    }
  }
  return false;
}

let activeRadialDispose: (() => void) | null = null;

export function setupRadialMenu(helpers?: any): () => void {
  if (activeRadialDispose) {
    activeRadialDispose();
    activeRadialDispose = null;
  }

  registerRadialHelpers(helpers);

  const triggerBtn = document.getElementById('btn-radial-orders');
  const triggerHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (isOpen && activeMenu === 'main') {
      closeRadialMenu();
    } else {
      openRadialMenu('main');
    }
  };
  if (triggerBtn) triggerBtn.addEventListener('click', triggerHandler);

  const invBtn = document.getElementById('btn-radial-inventory');
  const invHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (isOpen && activeMenu === 'inventory') {
      closeRadialMenu();
    } else {
      openRadialMenu('inventory');
    }
  };
  if (invBtn) invBtn.addEventListener('click', invHandler);

  const hubTop = document.getElementById('radial-hub-top');
  const hubTopHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (Date.now() - justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
    if (activeMenu === 'main') {
      activeMenu = 'submenus';
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      selectedCenterActive = false;
      selectedCenterHalf = null;
      renderRadialMenu();
    }
  };
  if (hubTop) hubTop.addEventListener('click', hubTopHandler);

  const hubBottom = document.getElementById('radial-hub-bottom');
  const hubBottomHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (Date.now() - justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
    closeRadialMenu();
  };
  if (hubBottom) hubBottom.addEventListener('click', hubBottomHandler);

  const hubCenter = document.getElementById('radial-hub-center');
  const hubCenterHandler = (e: MouseEvent) => {
    e.stopPropagation();
    if (Date.now() - justExecutedOnRelease < 400 || (e as any).pointerType === 'touch') return;
    const menu = MENUS[activeMenu] || MENUS.main;
    if (menu.parent) {
      activeMenu = menu.parent;
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      discardConfirmIdx = -1;
      selectedCenterActive = false;
      selectedCenterHalf = null;
      renderRadialMenu();
    } else {
      closeRadialMenu();
    }
  };
  if (hubCenter) hubCenter.addEventListener('click', hubCenterHandler);

  const overlay = document.getElementById('radial-orders-overlay');
  const handlePointerAction = (clientX: number, clientY: number) => {
    const wheel = document.getElementById('radial-wheel');
    if (wheel) {
      const rect = wheel.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      updateRadialSelectionByDirection(clientX - centerX, clientY - centerY);
    }
  };

  const applyStickTouchSelection = () => {
    const menu = MENUS[activeMenu] || MENUS.main;
    const items = typeof menu.items === 'function' ? menu.items() : menu.items;
    if (!items || !items.length) return;

    const res = resolveStickSelection(rjoy.dx, rjoy.dy, items, {
      index: selectedIndex,
      sub: selectedSubIndex,
      ring: isSubRingActive
    });

    isSubRingActive = res.ring;
    selectedCenterActive = false;
    selectedCenterHalf = null;

    if (res.index >= 0) {
      const activeItem = items[res.index];
      const step = TAU / items.length;
      if (res.sub >= 0 && hasSubs(activeItem)) {
        const subAngles = getSubTabAngles(res.index, items.length, activeItem);
        const subAng = subAngles[res.sub] ?? (res.index * step);
        const needleDeg = (subAng * 180) / Math.PI;
        updateNeedleVisual(needleDeg, 167, true);
      } else {
        const itemAng = res.index * step;
        const needleDeg = (itemAng * 180) / Math.PI;
        updateNeedleVisual(needleDeg, 124, true);
      }
    } else {
      updateNeedleVisual(0, 50, false);
    }

    if (res.index !== selectedIndex || res.sub !== selectedSubIndex) {
      selectedIndex = res.index;
      selectedSubIndex = res.sub;
      renderRadialMenu();
    }
  };

  const pointerDown = (e: PointerEvent) => {
    if (!isOpen) return;
    activePointerId = e.pointerId;
    try { overlay?.setPointerCapture(e.pointerId); } catch (_) {}
    showRightJoycon(e.clientX, e.clientY);
    if (e.pointerType === 'touch') {
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      selectedCenterActive = false;
      selectedCenterHalf = null;
      updateNeedleVisual(0, 50, false);
      renderRadialMenu();
    } else {
      handlePointerAction(e.clientX, e.clientY);
    }
  };

  const pointerMove = (e: PointerEvent) => {
    if (!isOpen) return;
    if (e.pointerId === activePointerId || (e.pointerType === 'mouse' && activePointerId < 0)) {
      if (e.pointerType === 'touch') {
        if (activePointerId >= 0) {
          updateRightJoyconKnob(e.clientX, e.clientY);
          applyStickTouchSelection();
        }
      } else {
        if (activePointerId >= 0) {
          updateRightJoyconKnob(e.clientX, e.clientY);
        }
        handlePointerAction(e.clientX, e.clientY);
      }
    }
  };

  const pointerUp = (e: PointerEvent) => {
    if (!isOpen) return;
    if (e.pointerId === activePointerId) {
      try { overlay?.releasePointerCapture(e.pointerId); } catch (_) {}
      activePointerId = -1;
      hideRightJoycon();
      justExecutedOnRelease = Date.now();
      executeSelectedRadialAction();
    }
  };

  const pointerCancel = (e: PointerEvent) => {
    if (e.pointerId === activePointerId) {
      try { overlay?.releasePointerCapture(e.pointerId); } catch (_) {}
      activePointerId = -1;
      hideRightJoycon();
      selectedIndex = -1;
      selectedSubIndex = -1;
      isSubRingActive = false;
      renderRadialMenu();
    }
  };

  const overlayClick = (e: MouseEvent) => {
    if (Date.now() - justExecutedOnRelease < 400) {
      e.stopPropagation();
      return;
    }
    if (e.target === overlay) {
      closeRadialMenu();
    }
  };

  if (overlay) {
    overlay.addEventListener('pointerdown', pointerDown as EventListener);
    overlay.addEventListener('pointermove', pointerMove as EventListener);
    overlay.addEventListener('pointerup', pointerUp as EventListener);
    overlay.addEventListener('pointercancel', pointerCancel as EventListener);
    overlay.addEventListener('click', overlayClick as EventListener);
  }

  const toastListener = ((e: CustomEvent) => {
    if (e && e.detail) showOrderToast(e.detail);
  }) as EventListener;
  window.addEventListener('spots-order-toast', toastListener);

  const keydownListener = (e: KeyboardEvent) => {
    if (e.code === 'KeyQ' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat && GAME.state === 'PLAY' && GAME.canControl) {
        if (!isOpen) {
          keySelectionStartTime = Date.now();
          openRadialMenu('main');
        } else {
          closeRadialMenu();
        }
      }
      return;
    }

    if (e.code === 'Tab' && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat && GAME.state === 'PLAY' && GAME.canControl) {
        if (!isOpen) {
          keySelectionStartTime = Date.now();
          openRadialMenu('inventory');
        } else {
          closeRadialMenu();
        }
      }
      return;
    }

    if (!isOpen) return;

    if (e.code === 'Escape') {
      e.stopPropagation();
      if (activeMenu !== 'main') {
        openRadialMenu('main');
      } else {
        closeRadialMenu();
      }
      return;
    }

    let dx = 0, dy = 0;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') dy = -1;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') dy = 1;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') dx = -1;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') dx = 1;

    if (dx !== 0 || dy !== 0) {
      e.stopPropagation();
      updateRadialSelectionByDirection(dx, dy);
      return;
    }

    if (e.code === 'Enter' || e.code === 'Space') {
      e.stopPropagation();
      executeSelectedRadialAction();
    }
  };
  window.addEventListener('keydown', keydownListener);

  const keyupListener = (e: KeyboardEvent) => {
    if ((e.code === 'KeyQ' || e.code === 'Tab') && (e.target as HTMLElement).tagName !== 'INPUT') {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) {
        const elapsed = Date.now() - keySelectionStartTime;
        if (elapsed > 250) {
          if (activeMenu === 'main' || activeMenu === 'inventory') {
            if (!executeSelectedRadialAction()) {
              closeRadialMenu();
            }
          }
        }
      }
    }
  };
  window.addEventListener('keyup', keyupListener);

  const dispose = () => {
    if (triggerBtn) triggerBtn.removeEventListener('click', triggerHandler);
    if (invBtn) invBtn.removeEventListener('click', invHandler);
    if (hubTop) hubTop.removeEventListener('click', hubTopHandler);
    if (hubBottom) hubBottom.removeEventListener('click', hubBottomHandler);
    if (hubCenter) hubCenter.removeEventListener('click', hubCenterHandler);
    if (overlay) {
      overlay.removeEventListener('pointerdown', pointerDown as EventListener);
      overlay.removeEventListener('pointermove', pointerMove as EventListener);
      overlay.removeEventListener('pointerup', pointerUp as EventListener);
      overlay.removeEventListener('pointercancel', pointerCancel as EventListener);
      overlay.removeEventListener('click', overlayClick as EventListener);
    }
    window.removeEventListener('spots-order-toast', toastListener);
    window.removeEventListener('keydown', keydownListener);
    window.removeEventListener('keyup', keyupListener);
  };

  activeRadialDispose = dispose;
  return dispose;
}


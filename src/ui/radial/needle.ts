import { radial } from './state';
import { OL } from './geometry';
import { K } from './icons';
import { el, hex, line, poly, pt, type SvgNode } from './svg';

export function showRightJoycon(x: number, y: number) {
  radial.rjoy.x0 = x;
  radial.rjoy.y0 = y;
  radial.rjoy.dx = 0;
  radial.rjoy.dy = 0;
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

export function updateRightJoyconKnob(x: number, y: number) {
  radial.rjoy.dx = x - radial.rjoy.x0;
  radial.rjoy.dy = y - radial.rjoy.y0;
  const knob = document.getElementById('joy-right-knob');
  if (knob) {
    const dist = Math.hypot(radial.rjoy.dx, radial.rjoy.dy);
    const maxR = 36;
    const clampedDist = Math.min(dist, maxR);
    const ang = Math.atan2(radial.rjoy.dy, radial.rjoy.dx);
    const kx = Math.cos(ang) * clampedDist;
    const ky = Math.sin(ang) * clampedDist;
    knob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;
  }
}

export function hideRightJoycon() {
  radial.rjoy.dx = 0;
  radial.rjoy.dy = 0;
  const base = document.getElementById('joy-right-base');
  const knob = document.getElementById('joy-right-knob');
  if (base) base.style.display = 'none';
  if (knob) knob.style.transform = 'translate(-50%, -50%)';
}

export function updateNeedleVisual(deg: number, radius: number, active: boolean) {
  radial.currentPointerDeg = deg;
  radial.currentPointerRadius = radius;
  radial.isPointerActive = active;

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

export function createRadialNeedle(container: SvgNode) {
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
    transform: `rotate(${radial.currentPointerDeg.toFixed(1)})`,
    opacity: radial.isPointerActive ? 1 : 0.35
  }, layer);

  // Linha guia de mira pontilhada estendida do centro até o raio
  el('line', {
    id: 'radial-needle-guide',
    x1: 0,
    y1: -28,
    x2: 0,
    y2: -radial.currentPointerRadius,
    stroke: K.g,
    'stroke-width': 1.6,
    'stroke-dasharray': '3,3',
    opacity: radial.isPointerActive ? 0.85 : 0.2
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
    transform: `translate(0, ${-radial.currentPointerRadius})`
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

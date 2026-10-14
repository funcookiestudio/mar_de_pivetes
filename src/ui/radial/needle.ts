import { radial } from './state';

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

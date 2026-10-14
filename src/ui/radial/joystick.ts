import { radial } from './state';
import { setJoystick } from './radialStore';

/** Joystick virtual do menu radial: `radial.rjoy` guarda o deslocamento (a lógica) e o store, o que se vê. */

const KNOB_MAX_RADIUS = 36;

export function showRightJoycon(x: number, y: number) {
  radial.rjoy.x0 = x;
  radial.rjoy.y0 = y;
  radial.rjoy.dx = 0;
  radial.rjoy.dy = 0;
  setJoystick({ visible: true, x, y, kx: 0, ky: 0 });
}

export function updateRightJoyconKnob(x: number, y: number) {
  radial.rjoy.dx = x - radial.rjoy.x0;
  radial.rjoy.dy = y - radial.rjoy.y0;
  const dist = Math.min(Math.hypot(radial.rjoy.dx, radial.rjoy.dy), KNOB_MAX_RADIUS);
  const ang = Math.atan2(radial.rjoy.dy, radial.rjoy.dx);
  setJoystick({ kx: Math.cos(ang) * dist, ky: Math.sin(ang) * dist });
}

export function hideRightJoycon() {
  radial.rjoy.dx = 0;
  radial.rjoy.dy = 0;
  setJoystick({ visible: false, kx: 0, ky: 0 });
}

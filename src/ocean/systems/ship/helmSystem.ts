import { cameraState, keys, joy, helmState } from '../../../core/state';
import { adjustAim, isAimActive } from '../../../combat/cannon/cannonAim';
import { crewCtl } from '../../../net/crew';
import type { SceneSystem } from '../types';

/** Leme e mira: converte teclado/analógico em comando de leme ou ajuste de mira. */
export const helmSystem: SceneSystem = {
  name: 'helm',
  update(_rt, frame) {
    const { dt } = frame;
    // Leme preso por ordem de tripulante: segue até o dono mexer no leme (teclado ou analógico em 3ª pessoa)
    if (crewCtl.hold) {
      if (!cameraState.fpv && (keys.KeyD || keys.ArrowRight || keys.KeyA || keys.ArrowLeft || Math.abs(joy.dx) > 0.03)) crewCtl.hold = false;
      else {
        helmState.t = crewCtl.helm;
        return;
      }
    }
    // Controle direto de navegação arcade em 3ª pessoa
    if (!cameraState.fpv && isAimActive()) {
      const az = Math.max(-1, Math.min(1, (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx));
      const el = Math.max(-1, Math.min(1, (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy));
      adjustAim(dt, az, el);
      helmState.t += (0 - helmState.t) * Math.min(1, dt * 3.8);
    } else if (!cameraState.fpv) {
      // Leme: D/A ou Setas ou Analógico Esquerdo joy.dx (Direita = Estibordo +, Esquerda = Bombordo -)
      const keySteer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      if (keySteer !== 0) {
        helmState.t = Math.max(-1, Math.min(1, helmState.t + keySteer * dt * 2.8));
      } else if (Math.abs(joy.dx) > 0.03) {
        // Analógico Dinâmico do Leme: segue diretamente a inclinação do joystick com interpolação suave
        helmState.t += (joy.dx - helmState.t) * Math.min(1, dt * 7.5);
      } else {
        helmState.t += (0 - helmState.t) * Math.min(1, dt * 3.8);
      }
    }
  },
};

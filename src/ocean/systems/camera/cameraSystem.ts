import { ILHAS } from '../../../world/archipelago';
import { shipState, cameraState, fpvView, camJoy, interactionState, playerState } from '../../../core/state';
import { CONTROLS } from '../../../core/controlSettings';
import { applyTeleport, updFPV } from '../../../player/playerController';
import { updDiveHud } from '../../../player/diveController';
import type { SceneSystem } from '../types';

/** Câmera e jogador: órbita ou FPV, uniforms do nadador e posição mundial da câmera. */
export const cameraSystem: SceneSystem = {
  name: 'camera',
  update(rt, frame) {
    const { dt } = frame;
    applyTeleport(rt.camera, rt.scene);
    // Atualiza posição da câmera: órbita ao redor do navio ou controle FPV
    if (!cameraState.fpv) {
      // Analógico / Arraste da câmera controla a órbita
      if (Math.abs(camJoy.dx) > 0.02 || Math.abs(camJoy.dy) > 0.02) {
        rt.cameraController.applyOrbit(camJoy.dx, camJoy.dy, dt);
        camJoy.dx *= 0.25;
        camJoy.dy *= 0.25;
      }
      rt.cameraController.target.set(shipState.px, shipState.y + 2.5, shipState.pz);
      rt.cameraController.update(dt);
    } else {
      // Em FPV: Analógico Direito controla a rotação da visão/cabeça do jogador
      if (Math.abs(camJoy.dx) > 0.02 || Math.abs(camJoy.dy) > 0.02) {
        const profile = CONTROLS.fpv.right;
        const yDir = profile.invertY ? -1 : 1;
        fpvView.yaw -= camJoy.dx * dt * 2.4 * profile.sensX;
        fpvView.pit = Math.max(-1.4, Math.min(1.4, fpvView.pit - camJoy.dy * dt * 1.9 * profile.sensY * yDir));
        interactionState.pX += camJoy.dx * 16;
        interactionState.pY += camJoy.dy * 16;
      }
      updFPV(dt, rt.camera, rt.scene);
    }

    // Atualiza uniforms do jogador nadando no mar
    // De pé no píer (ou em outra construção sobre o mar) não conta como nadando
    // Mergulhando também não: a cabeça está embaixo d'água, sem espuma nem esteira na superfície
    const isSwimmingInSea = (playerState.m === 'swim' || playerState.wet) && !playerState.onLand && !playerState.dive && ILHAS.tH(playerState.wx, playerState.wz) < -0.2;
    rt.uniforms.uPlayerPos.value.set(playerState.wx, playerState.y, playerState.wz);
    rt.uniforms.uPlayerSpeed.value = isSwimmingInSea ? (playerState.speed || 0) : 0;
    rt.uniforms.uPlayerYaw.value = fpvView.yaw;
    rt.uniforms.uPlayerInWater.value = isSwimmingInSea ? 1.0 : 0.0;
    updDiveHud();

    // Obtém a posição mundial real da câmera (funciona em FPV, livre ou natação)
    rt.camera.updateMatrixWorld(true);
    rt.camera.getWorldPosition(rt.cameraWorldPos);
  },
};

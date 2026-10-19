import { rebaseState } from '../../../core/rebaseCore';
import { TUNING } from '../../../core/tuning';
import type { SceneSystem } from '../types';

/** Céu e mar infinito: acompanha a câmera e orienta os halos do céu. */
export const skySystem: SceneSystem = {
  name: 'sky',
  update(rt) {
    // Desloca o mar procedural infinito para acompanhar a câmera, em saltos de 2 células do reticulado: os vértices
    // ficam fixos no mundo entre os saltos (andar não faz os triângulos tremerem) e o salto cai em cima da grade.
    // Ajustes do mar vindos do painel de debug (F4)
    rt.uniforms.uFlat.value = TUNING.flatWater > 0.5 ? 1 : 0;
    rt.uniforms.uSpecGain.value = TUNING.specGain;
    rt.uniforms.uSpecPow.value = TUNING.specPow;
    rt.uniforms.uReflK.value = TUNING.reflK;
    rt.uniforms.uSlopeK.value = TUNING.slopeK;

    const step = rt.uniforms.uCellS.value * 2;
    const cx = Math.round(rt.cameraWorldPos.x / step) * 2;
    const cz = Math.round(rt.cameraWorldPos.z / step) * 2;
    rt.uniforms.uMeshCell.value.set(cx, cz);
    rt.uniforms.uMeshOffset.value.set(cx * rt.uniforms.uCellS.value, cz * rt.uniforms.uCellS.value);

    // Posiciona cúpula celeste e nuvens centradas na posição mundial da câmera
    rt.skyMesh.position.copy(rt.cameraWorldPos);
    // As nuvens são raymarched no shader do céu, ancoradas no mundo: só precisam saber onde a câmera está
    // (somada ao deslocamento dos rebases: as nuvens não mudam quando o quadro local é reiniciado)
    rt.uniforms.uCamPos.value.set(rt.cameraWorldPos.x + rebaseState.offX, rt.cameraWorldPos.y, rt.cameraWorldPos.z + rebaseState.offZ);

    // Atualiza direção da câmera para os halos reativos do céu
    rt.camera.getWorldDirection(rt.cameraWorldDir);
    rt.uniforms.uCamDir.value.copy(rt.cameraWorldDir);
  },
};

import type { SceneSystem } from './types';
import { sunTransmittance } from '../cloudField';
import { GRAPHICS } from '../../core/graphicsSettings';

/** Mínimo de luz direta sob nuvem densa (o resto é difusa, via hemisfério): o convés escurece sem apagar. */
const MIN_SUN_UNDER_CLOUD = 0.22;
let sunShade = 1;

/** Céu e mar infinito: acompanha a câmera e orienta os halos do céu. */
export const skySystem: SceneSystem = {
  name: 'sky',
  update(rt, frame) {
    // Desloca o mar procedural infinito para acompanhar a câmera, em saltos de 2 células do reticulado: os vértices
    // ficam fixos no mundo entre os saltos (andar não faz os triângulos tremerem) e o salto cai em cima da grade.
    const step = rt.uniforms.uCellS.value * 2;
    const cx = Math.round(rt.cameraWorldPos.x / step) * 2;
    const cz = Math.round(rt.cameraWorldPos.z / step) * 2;
    rt.uniforms.uMeshCell.value.set(cx, cz);
    rt.uniforms.uMeshOffset.value.set(cx * rt.uniforms.uCellS.value, cz * rt.uniforms.uCellS.value);

    // Posiciona cúpula celeste e nuvens centradas na posição mundial da câmera
    rt.skyMesh.position.copy(rt.cameraWorldPos);
    // As nuvens são raymarched no shader do céu, ancoradas no mundo: só precisam saber onde a câmera está
    rt.uniforms.uCamPos.value.copy(rt.cameraWorldPos);

    // Nuvens bloqueiam a luz direta: o sol escurece (suave, ~1 s) quando uma nuvem passa na frente dele
    const sd = rt.uniforms.uSunD.value;
    const cp = rt.cameraWorldPos;
    const target = GRAPHICS.cloudsAndSky
      ? MIN_SUN_UNDER_CLOUD + (1 - MIN_SUN_UNDER_CLOUD) * sunTransmittance(cp.x, cp.y, cp.z, sd.x, sd.y, sd.z, rt.uniforms.uT.value)
      : 1;
    sunShade += (target - sunShade) * Math.min(1, frame.dt * 1.5);
    rt.dayNightCycle.setSunOcclusion(sunShade);

    // Atualiza direção da câmera para os halos reativos do céu
    rt.camera.getWorldDirection(rt.cameraWorldDir);
    rt.uniforms.uCamDir.value.copy(rt.cameraWorldDir);
  },
};

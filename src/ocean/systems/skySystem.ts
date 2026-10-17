import type { SceneSystem } from './types';

/** Céu e mar infinito: acompanha a câmera e orienta os halos do céu. */
export const skySystem: SceneSystem = {
  name: 'sky',
  update(rt, frame) {
    const { dt } = frame;
    // Desloca o mar procedural infinito para acompanhar a câmera, em saltos de 2 células do reticulado: os vértices
    // ficam fixos no mundo entre os saltos (andar não faz os triângulos tremerem) e o salto cai em cima da grade.
    const step = rt.uniforms.uCellS.value * 2;
    const cx = Math.round(rt.cameraWorldPos.x / step) * 2;
    const cz = Math.round(rt.cameraWorldPos.z / step) * 2;
    rt.uniforms.uMeshCell.value.set(cx, cz);
    rt.uniforms.uMeshOffset.value.set(cx * rt.uniforms.uCellS.value, cz * rt.uniforms.uCellS.value);

    // Posiciona cúpula celeste e nuvens centradas na posição mundial da câmera
    rt.skyMesh.position.copy(rt.cameraWorldPos);
    rt.cloudMesh.position.set(rt.cameraWorldPos.x, 0, rt.cameraWorldPos.z);

    // Rotação suave das nuvens
    rt.cloudMesh.rotation.y += dt * 0.004;

    // Atualiza direção da câmera para os halos reativos do céu
    rt.camera.getWorldDirection(rt.cameraWorldDir);
    rt.uniforms.uCamDir.value.copy(rt.cameraWorldDir);
  },
};

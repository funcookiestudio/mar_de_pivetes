import type { SceneSystem } from './types';

/** Céu e mar infinito: acompanha a câmera e orienta os halos do céu. */
export const skySystem: SceneSystem = {
  name: 'sky',
  update(rt, frame) {
    const { dt } = frame;
    // Desloca o mar procedural infinito para acompanhar a câmera
    rt.uniforms.uMeshOffset.value.set(rt.cameraWorldPos.x, rt.cameraWorldPos.z);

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

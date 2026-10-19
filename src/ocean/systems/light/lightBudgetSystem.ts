import * as THREE from 'three';
import { DEBUG_FLAGS } from '../../../core/debugProfiler';
import { LIGHT_SLOTS, pickLights, type LightCandidate } from '../../../core/lightBudget';
import type { SceneSystem } from '../types';

const slots: THREE.PointLight[] = [];
const found: THREE.PointLight[] = [];
const cands: LightCandidate[] = [];
const wp = new THREE.Vector3();

function isSlot(o: THREE.Object3D): boolean {
  return o.userData.lightSlot === true;
}

/**
 * Cria as `LIGHT_SLOTS` luzes de serviço (uma vez). Chamado antes da pré-compilação de shaders: o número de luzes
 * pontuais entra na chave do programa, então elas precisam existir antes de compilar.
 */
export function ensureLightSlots(scene: THREE.Scene): void {
  if (slots.length) return;
  for (let i = 0; i < LIGHT_SLOTS; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 1);
    l.name = `light_slot_${i}`;
    l.userData.lightSlot = true;
    scene.add(l);
    slots.push(l);
  }
}

/**
 * Luzes pontuais por orçamento (`core/lightBudget.ts`): roda por último, já com as lanternas, a fogueira e a câmera
 * deste quadro. Esconde as luzes pontuais de verdade (também as que surgiram agora, como a do pavio da bomba) e
 * copia as mais importantes para as `LIGHT_SLOTS` luzes de serviço.
 */
export const lightBudgetSystem: SceneSystem = {
  name: 'lightBudget',
  update(rt) {
    ensureLightSlots(rt.scene);
    found.length = 0;
    rt.scene.traverse((o) => {
      const l = o as THREE.PointLight;
      if (!l.isPointLight || isSlot(l)) return;
      // A luz de verdade continua animada (intensidade, posição), mas fora do shader
      if (l.visible) {
        l.visible = false;
        l.userData.budgetHidden = true;
      } else if (!l.userData.budgetHidden) return; // escondida por quem a controla (fora de uso)
      found.push(l);
    });
    cands.length = found.length;
    for (let i = 0; i < found.length; i++) {
      const l = found[i];
      l.getWorldPosition(wp);
      // Pai escondido (navio desligado, objeto fora de cena): a luz não conta
      let shown = true;
      for (let p = l.parent; p; p = p.parent) if (!p.visible) shown = false;
      cands[i] = { x: wp.x, y: wp.y, z: wp.z, intensity: shown ? l.intensity : 0, distance: l.distance };
    }
    // Chave "Luzes" do painel de FPS: sem luzes pontuais no shader (recompila uma vez ao trocar)
    for (const s of slots) s.visible = DEBUG_FLAGS.lights;
    const cam = rt.camera.getWorldPosition(wp);
    const pick = pickLights(cands, cam.x, cam.y, cam.z);
    for (let k = 0; k < slots.length; k++) {
      const s = slots[k];
      const src = k < pick.length ? found[pick[k]] : null;
      if (!src) {
        s.intensity = 0;
        continue;
      }
      src.getWorldPosition(s.position);
      s.color.copy(src.color);
      s.intensity = src.intensity;
      s.distance = src.distance;
      s.decay = src.decay;
    }
  },
};

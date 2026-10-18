/**
 * wetSand.ts — Modificador de shader para aplicar efeito de areia molhada (wet sand) no terreno.
 * Escurece dinamicamente a areia na faixa de maré e arrebentação com base nas ondas de Gerstner.
 */

import * as THREE from 'three';
import { REBASE_OFFSET } from '../../core/rebaseCore';
import { WAVES_GLSL } from '../../ocean/shaders/wavesShader';
import { WET_SAND_GLSL } from './wetSandGlsl';

/** Liga/desliga o efeito (1 / 0) em todos os materiais de terreno de uma vez; usado só para isolar custo no painel de FPS. */
export const WET_SAND_ENABLED: THREE.IUniform<number> = { value: 1 };

export function applyWetSand(
  mat: THREE.Material,
  waveUniforms: Record<string, THREE.IUniform>,
  tag: string,
  drySeconds = 12
): void {
  const prevOnBeforeCompile = mat.onBeforeCompile;

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }

    Object.assign(shader.uniforms, waveUniforms, {
      uWetDry: { value: drySeconds },
      uWetEnabled: WET_SAND_ENABLED,
      uRebaseOff: REBASE_OFFSET,
    });

    shader.vertexShader = `varying vec3 vWetP;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n vWetP = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );

    shader.fragmentShader = `${WAVES_GLSL}\n${WET_SAND_GLSL}\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(1.0), vec3(0.56, 0.52, 0.50), sandWetness(vWetP) * 0.9) * (1.0 + causticLight(vWetP));'
    );
  };

  mat.customProgramCacheKey = () => 'wetSand-' + tag;
  mat.needsUpdate = true;
}

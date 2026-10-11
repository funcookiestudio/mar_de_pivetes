import * as THREE from 'three';
import { TERRAIN_GLSL } from './terrainGlsl';

export interface FarTerrainUniforms {
  uSeed: THREE.IUniform<THREE.Vector2>;
  uFocus: THREE.IUniform<THREE.Vector2>;
  uInner: THREE.IUniform<number>;
  uCellSize: THREE.IUniform<number>;
}

export interface FarTerrainMaterialResult {
  material: THREE.MeshLambertMaterial;
  uniforms: FarTerrainUniforms;
}

export function createFarTerrainMaterial(cellSize: number, innerRadius: number): FarTerrainMaterialResult {
  const uniforms: FarTerrainUniforms = {
    uSeed: { value: new THREE.Vector2(0, 0) },
    uFocus: { value: new THREE.Vector2(0, 0) },
    uInner: { value: innerRadius },
    uCellSize: { value: cellSize }
  };

  const mat = new THREE.MeshLambertMaterial({
    flatShading: true,
    vertexColors: true,
    reflectivity: 0.2
  });

  mat.customProgramCacheKey = () => `FarTerrain_${cellSize}_${innerRadius}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSeed = uniforms.uSeed;
    shader.uniforms.uFocus = uniforms.uFocus;
    shader.uniforms.uInner = uniforms.uInner;
    shader.uniforms.uCellSize = uniforms.uCellSize;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      varying vec2 vFarWorldXZ;
      uniform vec2 uSeed;
      uniform vec2 uFocus;
      uniform float uInner;
      uniform float uCellSize;
      ${TERRAIN_GLSL}
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      /* glsl */ `
      #include <color_vertex>
      vec4 cWorldPos = modelMatrix * vec4(position, 1.0);
      vec2 cXz = cWorldPos.xz;
      vFarWorldXZ = cXz;

      float cH = terrainBaseH(cXz, uSeed);
      float cDFocus = length(cXz - uFocus);
      if (uInner < 150.0) {
        if (cDFocus >= 100.0 && cDFocus <= 150.0) {
          cH -= 1.5 * smoothstep(150.0, 100.0, cDFocus);
        }
      } else {
        if (cDFocus >= 250.0 && cDFocus <= 290.0) {
          cH -= 1.5 * smoothstep(290.0, 250.0, cDFocus);
        }
      }

      float eps = uCellSize;
      float hR = terrainBaseH(cXz + vec2(eps, 0.0), uSeed);
      float hL = terrainBaseH(cXz - vec2(eps, 0.0), uSeed);
      float hU = terrainBaseH(cXz + vec2(0.0, eps), uSeed);
      float hD = terrainBaseH(cXz - vec2(0.0, eps), uSeed);
      vec2 grad = vec2((hR - hL) / (2.0 * eps), (hU - hD) / (2.0 * eps));
      float slope = length(grad);

      vec3 cSand = vec3(0.8863, 0.8118, 0.5569);
      vec3 cDeep = vec3(0.3725, 0.5255, 0.5137);
      vec3 cGrass = vec3(0.3098, 0.6039, 0.2510);
      vec3 cGrass2 = vec3(0.5255, 0.7137, 0.3059);
      vec3 cRock = vec3(0.5451, 0.5647, 0.6000);
      vec3 cPeak = vec3(0.7882, 0.8078, 0.8314);

      vec3 terCol;
      if (cH < 1.5) {
        terCol = mix(cSand, cDeep, clamp(-cH / 10.0, 0.0, 1.0));
      } else if (cH < 13.0) {
        terCol = mix(cGrass, cGrass2, clamp((cH - 1.5) / 11.5, 0.0, 1.0));
      } else {
        terCol = mix(cRock, cPeak, clamp((cH - 13.0) / 8.0, 0.0, 1.0));
      }

      float sandW = 1.0 - smoothstep(1.5, 4.0, cH);
      float rockMix = clamp((slope - 0.5) / 0.8, 0.0, 1.0) * (1.0 - sandW);
      terCol = mix(terCol, cRock, rockMix);
      terCol *= 0.92;

      vColor = vec4(terCol, 1.0);
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 vWorldPos = modelMatrix * vec4(position, 1.0);
      vec2 xz = vWorldPos.xz;
      float h = terrainBaseH(xz, uSeed);
      float dFocus = length(xz - uFocus);
      if (uInner < 150.0) {
        if (dFocus >= 100.0 && dFocus <= 150.0) {
          h -= 1.5 * smoothstep(150.0, 100.0, dFocus);
        }
      } else {
        if (dFocus >= 250.0 && dFocus <= 290.0) {
          h -= 1.5 * smoothstep(290.0, 250.0, dFocus);
        }
      }
      transformed.y = h;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      varying vec2 vFarWorldXZ;
      uniform vec2 uFocus;
      uniform float uInner;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      /* glsl */ `
      #include <clipping_planes_fragment>
      if (length(vFarWorldXZ - uFocus) < uInner) {
        discard;
      }
      `
    );
  };

  return { material: mat, uniforms };
}

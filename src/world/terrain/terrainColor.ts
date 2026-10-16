import * as THREE from 'three';
import { clamp } from '../../core/math';
import { MIN_HEIGHT } from './terrainBounds';
import { sstep } from './heightField';

const T = THREE;

// Paleta de cores do relevo low-poly
const C = {
  // Areia clara de praia tropical; o fundo raso continua claro (é ele que faz a água parecer turquesa)
  sand: new T.Color('#f0e4c2'),
  deep: new T.Color('#c4c0a2'),
  grass: new T.Color('#4f9a40'),
  grass2: new T.Color('#86b64e'),
  rock: new T.Color('#8b9099'),
  peak: new T.Color('#c9ced4'),
  dirt: new T.Color('#7b5031'),
  burn: new T.Color('#2a2322'),
  bed: new T.Color('#4b3b34'),
  sandD: new T.Color('#bfa86a'),
  rockD: new T.Color('#656a72')
};

export const tmpColor = new T.Color();
const layColor = new T.Color();

/**
 * Função de coloração procedural por altitude, declive e deformações
 */
export function shadeColor(h: number, slope: number, dirt: number, burn: number, variation: number, baseAltitude: number): THREE.Color {
  const sandWeight = 1 - sstep(1.5, 4.0, baseAltitude);
  const rockWeight = sstep(11.0, 15.0, baseAltitude);

  if (h < 1.5) {
    tmpColor.copy(C.sand).lerp(C.deep, clamp(-h / 14, 0, 1));
  } else if (h < 13.0) {
    tmpColor.copy(C.grass).lerp(C.grass2, (h - 1.5) / 11.5);
  } else {
    tmpColor.copy(C.rock).lerp(C.peak, clamp((h - 13.0) / 8, 0, 1));
  }

  // Declive rochoso (areia preserva aspecto praiano sem virar rocha escarpada)
  tmpColor.lerp(C.rock, clamp((slope - 0.5) / 0.8, 0, 1) * (1 - sandWeight));

  // Camada de corte/escavação exposta
  layColor.copy(C.dirt).lerp(C.sandD, sandWeight).lerp(C.rockD, rockWeight);
  tmpColor.lerp(layColor, Math.min(1, dirt * 1.3)).lerp(C.burn, Math.min(1, burn * 1.2));

  if (h < MIN_HEIGHT + 0.6) {
    tmpColor.lerp(C.bed, 0.8);
  }

  // Variação micro tonal por face facetada
  tmpColor.multiplyScalar(0.9 + 0.04 * variation);
  return tmpColor;
}


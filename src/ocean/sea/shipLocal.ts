import * as THREE from 'three';

/**
 * Inverso das rotações do navio (heading em y, depois pitch em x, depois roll em z) para o shader do mar: leva um ponto
 * do mundo, relativo ao navio, ao quadro do casco. Compõe as mesmas contas que o GLSL fazia por fragmento (6 sin/cos)
 * numa mat3 calculada uma vez por quadro. `roll` é o `uShipRoll` (já com o sinal que o shader usa).
 */
export function shipLocalPoint(rx: number, ry: number, rz: number, heading: number, pitch: number, roll: number, out: [number, number, number]): void {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const x1 = rx * ch - rz * sh, y1 = ry, z1 = rx * sh + rz * ch;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x2 = x1, y2 = y1 * cp + z1 * sp, z2 = -y1 * sp + z1 * cp;
  const cr = Math.cos(roll), sr = Math.sin(roll);
  out[0] = x2 * cr + y2 * sr;
  out[1] = -x2 * sr + y2 * cr;
  out[2] = z2;
}

const col: [number, number, number] = [0, 0, 0];

/** Preenche `m` (mat3 do uniforme, em colunas) com o inverso das rotações do navio. */
export function shipLocalMatrix(m: THREE.Matrix3, heading: number, pitch: number, roll: number): THREE.Matrix3 {
  const e = m.elements;
  for (let k = 0; k < 3; k++) {
    shipLocalPoint(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0, heading, pitch, roll, col);
    e[k * 3] = col[0];
    e[k * 3 + 1] = col[1];
    e[k * 3 + 2] = col[2];
  }
  return m;
}

import * as THREE from 'three';

/**
 * Cria nuvens volumétricas no estilo low-poly agrupadas em uma única geometria de buffer
 * para executar em 1 única chamada de desenho (1 draw call).
 */
export function createClouds(clusterCount: number = 14): THREE.Mesh {
  let seed = 42;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const cloudPositions: number[] = [];
  const icosahedron = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const icoPositionAttr = icosahedron.attributes.position;
  const matrix = new THREE.Matrix4();
  const v3 = new THREE.Vector3();
  const rotation = new THREE.Quaternion();

  for (let i = 0; i < clusterCount; i++) {
    const puffCount = 4 + ((rnd() * 4) | 0);
    const angle = rnd() * Math.PI * 2;
    const distance = 150 + rnd() * 420;
    const cx = Math.cos(angle) * distance;
    const cy = 95 + rnd() * 60;
    const cz = Math.sin(angle) * distance;

    for (let j = 0; j < puffCount; j++) {
      const radius = 9 + rnd() * 10;
      const posX = cx + (j - puffCount / 2) * 13 + rnd() * 6;
      const posY = cy + rnd() * 6;
      const posZ = cz + rnd() * 14 - 7;
      const scale = new THREE.Vector3(radius * 1.2, radius * 0.62, radius);

      matrix.compose(new THREE.Vector3(posX, posY, posZ), rotation, scale);

      for (let k = 0; k < icoPositionAttr.count; k++) {
        v3.fromBufferAttribute(icoPositionAttr, k).applyMatrix4(matrix);
        cloudPositions.push(v3.x, v3.y, v3.z);
      }
    }
  }

  const cloudGeometry = new THREE.BufferGeometry();
  cloudGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cloudPositions), 3));
  cloudGeometry.computeVertexNormals();

  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true
  });

  const mesh = new THREE.Mesh(cloudGeometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

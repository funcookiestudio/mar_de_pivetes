import * as THREE from 'three';

export function createPalmTree(): THREE.Group {
  const group = new THREE.Group();

  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.2, 2, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5d4037 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1;
  group.add(trunk);

  // Leaves
  const leafGeo = new THREE.ConeGeometry(0.5, 1.5, 4);
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x4caf50 });
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.y = 2;
    leaf.rotation.x = Math.PI / 4;
    leaf.rotation.y = (i / 5) * Math.PI * 2;
    group.add(leaf);
  }

  return group;
}

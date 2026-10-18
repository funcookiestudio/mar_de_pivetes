import * as THREE from 'three';
import type { Collider } from './colliders';
import { landmarkGroundY } from './groundMesh';
import type { IslandBuild } from './islandProps';
import { MARINHA } from './landmarks';
import { buildFort, waveFlag } from './marinhaFort';
import type { Ctx, Occupied } from './marinhaKit';
import { buildMarinhaDetails, buildMarinhaVegetation, cliffSpires } from './marinhaNature';
import { buildPeople } from './marinhaPeople';
import { buildRing } from './marinhaRing';
import { buildTown } from './marinhaTown';
import { buildNavyDock } from './marinhaDock';
import { PropBuilder, propMaterial } from './propMesh';
import { seeded } from './seeded';

const T = THREE;

/** Posto da Marinha montado em coordenadas locais (ver `marinhaIsland.ts`). */
export function buildMarinhaIsland(): IslandBuild {
  const { rnd, R, jit } = seeded(17);
  const groundY = landmarkGroundY(MARINHA);
  const out = new PropBuilder();
  const occ: Occupied = [];
  const c: Ctx = { out, occ, groundY, rnd, R, jit };
  const root = new T.Group();
  root.name = 'island_marinha';
  const colliders: Collider[] = [];
  const fort = buildFort(c);
  buildTown(c);
  buildNavyDock(c);
  const ring = buildRing(c);
  fort.posts.push(...ring.posts);
  // Pessoas numa malha própria (uma chamada de desenho a mais), para a chave "Pessoas/animais" do painel de FPS
  const peopleOut = new PropBuilder();
  buildPeople({ ...c, out: peopleOut }, fort);
  cliffSpires(c);
  root.userData.ring = ring;
  root.add(fort.flag, fort.glow);
  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'marinha_props';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  const people = new T.Mesh(peopleOut.build(), propMaterial());
  people.name = 'marinha_people';
  people.castShadow = true;
  people.receiveShadow = true;
  people.userData.perfKind = 'fauna';
  root.add(people);
  colliders.push(...out.colliders, ...peopleOut.colliders);
  const vegetation = buildMarinhaVegetation(c);
  const details = buildMarinhaDetails(c);
  root.add(vegetation, details);
  const glowMat = fort.glow.material as THREE.MeshBasicMaterial;
  return {
    landmark: MARINHA,
    root,
    vegetation,
    details,
    colliders,
    interiors: out.interiors,
    animate(t, night) {
      waveFlag(fort.flag, fort.flagBase, t);
      glowMat.opacity = 0.35 + 0.6 * night;
    },
  };
}

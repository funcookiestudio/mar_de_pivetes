import * as THREE from 'three';
import type { Collider } from './colliders';
import { footprintRange, meshHeight } from './groundMesh';
import { hyp } from './islandMath';
import { PIRATE_OUTPOST } from './landmarks';
import { PIER, pathDistance } from './pirateIsland';
import { PropBuilder, propMaterial } from './propMesh';
import { scale, seeded } from './seeded';
import { buildHouse, DOOR_H, DOOR_W, stairs } from './structures';

const T = THREE;
const PI = Math.PI;

/** Áreas ocupadas por construções (x, z, raio), para a vegetação não nascer dentro delas. */
export type Occupied = [number, number, number][];

/** Altura do chão desenhado (malha de 2 m) em coordenadas locais da ilha: onde as construções se apoiam. */
export const groundY = (x: number, z: number): number => meshHeight(x + PIRATE_OUTPOST.x, z + PIRATE_OUTPOST.z);

/** Chão local de uma peça posicionada em (x, z) e girada `ry` (mesmo giro de `PropBuilder.group`). */
function localGround(x: number, z: number, ry: number): (lx: number, lz: number) => number {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return (lx, lz) => groundY(x + lx * c + lz * s, z - lx * s + lz * c);
}

/**
 * Forte no platô: centro e giro. O portão (+z local) fica virado para oeste, para a trilha que vem da vila; os outros
 * lados dão para o penhasco.
 */
export const FORT = { x: 30, z: -22, ry: -PI / 2 };

/** Portão dos fundos da paliçada, de onde sai a trilha do forte. */
export const BACK_GATE = { x: 9.5, z: -8.3, half: 1.7 };

/** Fogueira no centro da praça: as portas das casas da vila ficam viradas para ela. */
const FIRE = { x: 0, z: 3 };

export interface PirateOutpost {
  mesh: THREE.Mesh;
  fire: THREE.Mesh;
  /** Luz da fogueira (tremula; mais forte à noite, ver `animateFire`). */
  fireLight: THREE.PointLight;
  /** Vidros das lanternas (luz própria, mais forte à noite; ver `lightLanterns`). */
  lights: THREE.Mesh;
  occupied: Occupied;
  /** Colisores em coordenadas locais da ilha. */
  colliders: Collider[];
  /** Interiores das casas e do forte (locais). */
  interiors: Collider[];
  /** Altura do pátio do forte (onde ficam os canhões). */
  fortY: number;
}

/**
 * Construções do posto pirata, portadas do modelo "Ilha Pirata Low Poly": paliçada com torres, o portão do píer e o
 * portão dos fundos (trilha do forte), as casas da vila em volta da praça com as portas para a fogueira, caixotes e
 * barris junto à paliçada, o forte no platô e a carga do cais. Casas e forte são ocos, com vãos de porta e janelas
 * abertas; lanternas acesas nas portas, nos portões, na trilha e dentro das casas. Tudo tem colisão e se apoia no
 * chão desenhado. Coordenadas locais da ilha; tudo numa malha só (e os vidros das lanternas noutra).
 */
export function buildPirateOutpost(): PirateOutpost {
  const { rnd, R, jit } = seeded(11);
  const out = new PropBuilder();
  const glow = new PropBuilder();
  const occ: Occupied = [];
  /** Frentes das portas (x, z): caixotes e vegetação não ficam ali. */
  const doors: [number, number][] = [];

  /** Lanterna: armação escura em `b` e o vidro aceso em `g` (mesmo sistema de coordenadas). */
  const lantern = (b: PropBuilder, g: PropBuilder, x: number, y: number, z: number) => {
    b.box(0.34, 0.06, 0.34, x, y + 0.25, z, 0x2a2118).box(0.34, 0.06, 0.34, x, y - 0.25, z, 0x2a2118);
    b.box(0.05, 0.22, 0.05, x, y + 0.38, z, 0x2a2118);
    g.box(0.26, 0.44, 0.26, x, y, z, 0xffc45a);
  };
  /** Poste com lanterna (trilhas e portões). */
  const lampPost = (x: number, z: number) => {
    const y = groundY(x, z);
    const b = new PropBuilder().solidCyl(0.08, 0.1, 2.6, 5, 0, 1.3, 0, 0x3b2b1c).box(0.7, 0.08, 0.08, 0.3, 2.55, 0, 0x3b2b1c);
    const g = new PropBuilder();
    lantern(b, g, 0.6, 2.1, 0, );
    out.group(b, x, y - 0.1, z, 0);
    glow.group(g, x, y - 0.1, z, 0);
  };

  /** Coloca um conjunto montado em coordenadas locais (como `put` do modelo). */
  const put = (b: PropBuilder, x: number, z: number, o: { y?: number; ry?: number; r?: number } = {}) => {
    out.group(b, x, o.y ?? groundY(x, z) - 0.15, z, o.ry ?? 0);
    if (o.r) occ.push([x, z, o.r]);
  };
  const flag = (b: PropBuilder, x: number, y: number, z: number) =>
    b.cyl(0.07, 0.07, 3.4, 5, x, y + 1.7, z, 0x3b2b1c).box(1.5, 0.95, 0.06, x + 0.8, y + 2.8, z, 0x161616).box(0.34, 0.34, 0.07, x + 0.8, y + 2.85, z, 0xf0f0f0);

  /** Casa da vila com a porta (+z local) virada para a fogueira, lanterna acesa na porta e outra lá dentro. */
  function house(x: number, z: number, w: number, d: number, h: number, rc: number, wc: number, o: { chim?: boolean } = {}) {
    const ry = Math.atan2(FIRE.x - x, FIRE.z - z);
    const g = localGround(x, z, ry);
    const b = buildHouse({ w, d, h: h + 0.4, wall: wc, roof: rc, ground: g, chimney: o.chim, rnd });
    // Altura do assoalho (a mesma regra de `buildHouse` para casa sem palafitas)
    let hi = -Infinity;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) hi = Math.max(hi, g(-w / 2 - 0.3 + ((w + 0.6) * i) / 6, -d / 2 - 0.3 + ((d + 0.6) * j) / 6));
    const floor = hi + 0.18;
    const gl = new PropBuilder();
    // Na parede da frente, ao lado da porta, presa num braço
    const lx = DOOR_W / 2 + 0.45;
    b.box(0.08, 0.08, 0.45, lx, floor + DOOR_H + 0.25, d / 2 + 0.2, 0x2a2118);
    lantern(b, gl, lx, floor + DOOR_H - 0.05, d / 2 + 0.4);
    // Pendurada no forro, no meio da casa
    b.box(0.04, 0.5, 0.04, 0, floor + h + 0.1, 0, 0x2a2118);
    lantern(b, gl, 0, floor + h - 0.45, 0);
    out.group(b, x, 0, z, ry);
    glow.group(gl, x, 0, z, ry);
    occ.push([x, z, Math.max(w, d) / 2 + 1.6]);
    // Frente da porta: 2,5 m livres
    doors.push([x + Math.sin(ry) * (d / 2 + 1.6), z + Math.cos(ry) * (d / 2 + 1.6)]);
  }
  function tower(x: number, z: number) {
    const b = new PropBuilder();
    for (const a of [-1, 1]) for (const c of [-1, 1]) b.solidCyl(0.22, 0.28, 5.9, 5, a * 1.1, 2.3, c * 1.1, 0x5b4128);
    b.box(3.1, 0.3, 3.1, 0, 5.3, 0, 0x6d4d2e);
    for (const a of [-1, 1]) {
      b.box(3.1, 0.7, 0.15, 0, 5.9, a * 1.5, 0x6d4d2e).box(0.15, 0.7, 3.1, a * 1.5, 5.9, 0, 0x6d4d2e);
      for (const c of [-1, 1]) b.cyl(0.1, 0.1, 1.9, 4, a * 1.4, 6.4, c * 1.4, 0x5b4128);
    }
    b.cyl(0, 2.5, 1.9, 4, 0, 8.3, 0, 0x8a5a32, PI / 4);
    flag(b, 1.2, 7.3, -1.2);
    put(b, x, z, { r: 2.6 });
  }
  const crate = (x: number, y: number, z: number, s = 1) => out.solidBox(0.9 * s, 0.9 * s, 0.9 * s, x, y + 0.45 * s, z, jit(0x9a7648, 0.25), rnd() * 3);
  const barrel = (x: number, y: number, z: number) => out.solidCyl(0.4, 0.4, 1, 8, x, y + 0.5, z, jit(0x6b4a2c, 0.2));

  // ---------- vila e paliçada ----------
  const PP: [number, number][] = [[-2.8, 13], [-9, 13], [-14, 7], [-15.5, 0], [-13, -7], [-6, -9.5], [0, -10], [6, -9.5], [13, -7], [15.5, 0], [14, 7], [9, 13], [2.8, 13]];
  for (let i = 0; i < PP.length - 1; i++) {
    const [a, b] = PP[i];
    const [c, d] = PP[i + 1];
    const len = hyp(c - a, d - b);
    const n = Math.ceil(len / 0.8);
    // Um colisor por trecho contínuo de estacas (o portão dos fundos abre um vão no lance)
    let run: [number, number, number, number] | null = null;
    let lo = Infinity;
    const close = () => {
      if (!run) return;
      const [x0, z0, x1, z1] = run;
      out.collideBox(hyp(x1 - x0, z1 - z0) + 0.75, 4.5, 0.8, (x0 + x1) / 2, lo + 2.25, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0));
      run = null;
      lo = Infinity;
    };
    for (let j = 0; j <= n; j++) {
      const x = a + ((c - a) * j) / n;
      const z = b + ((d - b) * j) / n;
      if (hyp(x - BACK_GATE.x, z - BACK_GATE.z) < BACK_GATE.half) {
        close();
        continue;
      }
      const y = groundY(x, z) - 0.3;
      lo = Math.min(lo, y);
      run = run ? [run[0], run[1], x, z] : [x, z, x, z];
      const sy = R(0.85, 1.15);
      const ry = rnd() * 3;
      const k = 1 + (rnd() - 0.5) * 0.3; // mesma variação de tom para o tronco e a ponta
      out.add(new T.BoxGeometry(0.75, 3.7, 0.75), x, y + 1.85 * sy, z, scale(0x7a5733, k), 0, ry, 0, 1, sy, 1);
      out.add(new T.ConeGeometry(0.53, 0.9, 4), x, y + 4.15 * sy, z, scale(0x5f4125, k), 0, ry + PI / 4, 0, 1, sy, 1);
    }
    close();
  }
  for (const [x, z] of [[-2.8, 13], [2.8, 13], [-13, -7], [13, -7], [15.5, 1]]) tower(x, z);
  put(new PropBuilder().box(4.6, 0.45, 0.6, 0, 4.6, 0, 0x5b4128), 0, 13, { y: groundY(0, 13) });
  {
    // Portão dos fundos: dois mourões, verga e lanternas
    const ga = Math.atan2(-(-7 + 9.5), 13 - 6); // direção do lance (6,−9,5)→(13,−7)
    const b = new PropBuilder();
    const g = new PropBuilder();
    for (const s of [-1, 1]) {
      b.solidCyl(0.3, 0.34, 5, 6, s * BACK_GATE.half, 2.2, 0, 0x5b4128);
      lantern(b, g, s * (BACK_GATE.half - 0.05), 3.1, 0.5);
    }
    b.box(BACK_GATE.half * 2 + 0.8, 0.45, 0.6, 0, 4.5, 0, 0x5b4128);
    out.group(b, BACK_GATE.x, groundY(BACK_GATE.x, BACK_GATE.z) - 0.3, BACK_GATE.z, ga);
    glow.group(g, BACK_GATE.x, groundY(BACK_GATE.x, BACK_GATE.z) - 0.3, BACK_GATE.z, ga);
  }
  // Lanternas do portão do píer
  for (const x of [-1.6, 1.6]) lampPost(x, 14.6);

  // Casas da vila em volta da praça, com as portas para a fogueira e espaço para passar entre elas
  house(0, -5, 9, 6, 3.8, 0x8d6b3c, 0x5c4229, { chim: true });
  house(-10.5, -2, 5, 4, 2.8, 0x7b5a34, 0x5a4028);
  house(10.5, -2, 5.5, 4, 3, 0x6a4c2c, 0x4c3722, { chim: true });
  house(-10.5, 7, 4.5, 4, 2.6, 0x8a6a3a, 0x5e452a);
  house(10.5, 7, 4.5, 4, 2.6, 0x7a5a36, 0x57402a);

  // fogueira: pedras e lenha (a chama é uma malha à parte, animada); não dá para pisar no fogo
  {
    const b = new PropBuilder();
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785;
      b.box(0.5, 0.35, 0.5, Math.cos(a), 0.18, Math.sin(a), 0x8d8e86, i);
    }
    b.box(1.4, 0.2, 0.25, 0, 0.3, 0, 0x4a2f1a, 0.5).box(1.4, 0.2, 0.25, 0, 0.3, 0, 0x3a2414, -0.5);
    b.collideCyl(1.25, -0.2, 1.2, 0, 0);
    put(b, 0, 3);
  }
  // Pilhas de carga encostadas na paliçada, fora das casas, das portas e dos portões
  for (const [x, z] of [[-6.5, 11.5], [6.5, 11.5], [-13.8, 2.5], [13.6, 3.5], [-6.5, -8.6], [5, -8.6]] as [number, number][]) {
    if (occ.some(([ox, oz, or]) => hyp(x - ox, z - oz) < or - 0.6) || doors.some(([dx, dz]) => hyp(x - dx, z - dz) < 2.5)) continue;
    const y = groundY(x, z) - 0.05;
    crate(x, y, z);
    crate(x + 1, y, z + 0.3, 0.8);
    crate(x + 0.4, y + 0.9, z, 0.7);
    barrel(x - 1, y, z + 0.4);
  }

  // ---------- trilha do forte: lanternas pelo caminho ----------
  for (const [x, z] of [[11.4, -11.6], [17.8, -15.2], [21.6, -19.6]] as [number, number][]) lampPost(x, z);

  // ---------- forte no platô ----------
  const fg = localGround(FORT.x, FORT.z, FORT.ry);
  const [, inHi] = footprintRange(fg, 0, 0, 4.4, 4.4, 0);
  const fy = Math.max(9.3, inHi + 0.06);
  {
    const st = 0x9b9484;
    const b = new PropBuilder();
    const wallBox = (w: number, d: number, x: number, z: number) => {
      const [lo] = footprintRange(fg, x, z, w / 2, d / 2, 0);
      const bot = Math.min(fy, lo) - 0.45;
      const top = fy + 3.4;
      b.solidBox(w, top - bot, d, x, (top + bot) / 2, z, st);
    };
    wallBox(10, 1.2, 0, -5);
    wallBox(1.2, 10, 5, 0);
    wallBox(1.2, 10, -5, 0);
    wallBox(3.8, 1.2, -3.1, 5);
    wallBox(3.8, 1.2, 3.1, 5);
    for (const t of [-4.2, -2.5, -0.8, 0.8, 2.5, 4.2]) {
      b.box(0.9, 0.8, 0.9, t, fy + 3.8, -5, st).box(0.9, 0.8, 0.9, 5, fy + 3.8, t, st).box(0.9, 0.8, 0.9, -5, fy + 3.8, t, st);
      if (Math.abs(t) > 1.9) b.box(0.9, 0.8, 0.9, t, fy + 3.8, 5, st);
    }
    for (const a of [-1, 1]) {
      for (const c of [-1, 1]) {
        const [lo] = footprintRange(fg, a * 5, c * 5, 1.7, 1.7, 0);
        const bot = Math.min(fy, lo) - 0.45;
        const top = fy + 5;
        b.solidCyl(1.5, 1.7, top - bot, 7, a * 5, (top + bot) / 2, c * 5, 0xa8a090).cyl(1.8, 1.8, 0.5, 7, a * 5, fy + 5.2, c * 5, 0x8b8576);
      }
    }
    // Pátio calçado (cobre o chão irregular do platô) e soleira do portão
    const [pLo] = footprintRange(fg, 0, 0.6, 4.4, 5, 0);
    b.solidBox(8.8, fy - pLo + 0.45, 10, 0, (fy + pLo - 0.45) / 2, 0.6, scale(st, 0.92));
    // Torre de menagem oca, com porta para o portão
    b.group(buildHouse({ w: 4, d: 4, h: 3.4, wall: 0xa8a090, roof: 0x8a4a2b, stone: st, ground: () => fy, floor: fy + 0.05, rnd }), 0, 0, -1.5, 0);
    flag(b, 2, fy + 4.4, -3.2);
    // Lanternas no portão
    {
      const g = new PropBuilder();
      for (const sx of [-1, 1]) lantern(b, g, sx * 1.5, fy + 2.3, 5.75);
      glow.group(g, FORT.x, 0, FORT.z, FORT.ry);
    }
    // Escadaria do portão até a trilha
    stairs(b, 0, 5.6, 2.4, fy, fg, st);
    out.group(b, FORT.x, 0, FORT.z, FORT.ry);
    occ.push([FORT.x, FORT.z, 8]);
  }

  // ---------- carga no cais (a passarela fica livre) ----------
  const y = PIER.deckY + 0.15;
  // Na passarela, a carga fica enfileirada na beirada de terra, deixando 2,3 m livres para passar
  const back = PIER.walk.z - PIER.walk.depth / 2 + 0.55;
  for (const x of [-8.5, -5.5, 5, 7.8]) {
    crate(x, y, back);
    if (rnd() > 0.4) crate(x + 0.95, y, back, 0.8);
    barrel(x + 1.9, y, back);
  }
  // Nos dedos das pontas, a carga fica na beirada de fora (os dedos do meio ficam entre dois navios)
  const ends: [number, number, number][] = [[PIER.fingers[0], -1, 31], [PIER.fingers[PIER.fingers.length - 1], 1, 33]];
  for (const [fx, side, z] of ends) {
    const ex = fx + side * 0.55;
    crate(ex, y, z);
    if (rnd() > 0.4) crate(ex, y, z + 0.95, 0.8);
    barrel(ex, y, z - 0.95);
  }

  const mesh = new T.Mesh(out.build(), propMaterial());
  mesh.name = 'pirate_outpost';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Chama da fogueira (anima em `animateFire`)
  const fire = new T.Mesh(new T.ConeGeometry(0.5, 1.4, 5), new T.MeshBasicMaterial({ color: 0xff8a2a }));
  fire.name = 'pirate_campfire';
  fire.userData.perfKind = 'effects';
  fire.position.set(FIRE.x, groundY(FIRE.x, FIRE.z) + 0.75, FIRE.z);
  const fireLight = new T.PointLight(0xff8a3a, 0, 18, 1.3);
  fireLight.name = 'pirate_campfire_light';
  fireLight.position.set(FIRE.x, fire.position.y + 0.5, FIRE.z);

  // Vidros das lanternas: luz própria (não dependem da luz do sol); `lightLanterns` aumenta o brilho à noite
  const lights = new T.Mesh(glow.build(), new T.MeshBasicMaterial({ vertexColors: true }));
  lights.name = 'pirate_lanterns';

  // A vila com uma faixa em volta da paliçada e a clareira do forte também ficam livres de vegetação
  occ.push([0, 2, 19.5]);
  occ.push([FORT.x, FORT.z, 10]);
  return { mesh, fire, fireLight, lights, occupied: occ, colliders: out.colliders, interiors: out.interiors, fortY: fy };
}

/** A vegetação não nasce sobre construções, na praça nem nas trilhas. */
export function isFree(occ: Occupied, x: number, z: number, r: number): boolean {
  if (pathDistance(x, z) < r + 1.4) return false;
  for (const [ox, oz, or] of occ) if (hyp(x - ox, z - oz) < or + r) return false;
  return true;
}

/** Brilho das lanternas: aceso de dia, bem mais forte à noite (`night` de 0 a 1). */
export function lightLanterns(lights: THREE.Mesh, night: number): void {
  const k = 0.55 + 0.45 * Math.min(1, Math.max(0, night));
  (lights.material as THREE.MeshBasicMaterial).color.setScalar(k);
}

/** Força da luz da fogueira de dia e à noite (a chama tremula em volta dela). */
export const FIRE_LIGHT = { day: 2.5, night: 9 };

/** Chama e luz tremulando (t em segundos; `night` de 0 a 1). */
export function animateFire(fire: THREE.Mesh, light: THREE.PointLight, t: number, night: number): void {
  const flick = Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3 + 1.7) * 0.4;
  fire.scale.y = 1 + 0.25 * flick;
  const n = Math.min(1, Math.max(0, night));
  light.intensity = (FIRE_LIGHT.day + (FIRE_LIGHT.night - FIRE_LIGHT.day) * n) * (1 + 0.12 * flick);
}

import * as THREE from 'three';
import { clamp, D2 } from '../core/math';
import { helmState, anchorState } from '../core/state';

const T = THREE;

export interface InteractionPoint {
  t: 'rot' | 'hoist' | 'anchor' | 'helm' | 'ladder' | 'lantern';
  rg?: any;
  k?: number;
  sail?: any;
  pos: THREE.Vector3;
  label: string;
  index?: number;
  s?: number;
}

export interface LanternItem {
  light: THREE.PointLight;
  mat: THREE.MeshStandardMaterial;
  on: boolean;
  index: number;
  pos: THREE.Vector3;
}

export interface SailObject {
  name: string;
  d: number;
  t: number;
  rg: any;
  rop: any[];
  hr: any;
  sq: number;
  ar: number;
  ps: number;
  pt: number;
  fl: number;
  tan?: number;
  tanTarget?: number;
  gl: { o: any; t: string; k: number }[];
  upd: (tt: number, wd: number, fs: number, tan?: number) => void;
}

export interface RigObject {
  name: string;
  z: number;
  piv: THREE.Group | null;
  a: number;
  t: number;
  lim: number;
  ri?: number;
}

export interface LadderObject {
  side: number;
  xRail: number;
  topY: number;
  botY: number;
  nR: number;
  zOffsets: number[];
  ropeSegs: { zz: number; segs: any[] }[];
  rungs: any[];
  LZ: number;
  swingX: number;
  swingZ: number;
  velX: number;
  velZ: number;
  waveX: number;
  waveZ: number;
  unroll: number;
  getPt: (t: number, zz: number) => THREE.Vector3;
  upd: (dt: number, tt: number, roll: number, pitch: number, svx: number, svz: number, wx: number, wz: number) => void;
}

// Navio pirata procedural estilizado low-poly
export const shipModel = (() => {
  const mats: THREE.Material[] = [];
  const ship = new T.Group();
  const inter: InteractionPoint[] = [];

  const M = (c: string, o: any = {}) => {
    const m = new T.MeshStandardMaterial(
      Object.assign({ color: c, flatShading: true, roughness: 0.9, metalness: 0, side: T.DoubleSide }, o)
    );
    mats.push(m);
    return m;
  };

  const wood = M('#6d4325');
  const dark = M('#3a2413');
  const gold = M('#dcab3b', { roughness: 0.6 });
  const iron = M('#2b2e35', { roughness: 0.6 });
  const rp = M('#cdb68a');
  const sailM = M('#f0e4c6');
  const blk = M('#17171b');
  const wht = M('#f1ece0');
  const vc = M('#ffffff', { vertexColors: true });
  const winMat = M('#251b14', { roughness: 0.5 });
  const glow = M('#ffd36a', { emissive: '#ffb43a', emissiveIntensity: 0.9 });
  const redVelvet = M('#8b1e1e', { roughness: 0.7 });
  const parchment = M('#dfc99c', { roughness: 0.85 });
  const brass = M('#d4af37', { roughness: 0.35, metalness: 0.6 });
  const warmWin = M('#f4b042', { roughness: 0.25, emissive: '#e69516', emissiveIntensity: 0.8 });
  const darkPlank = M('#2c1a0e', { roughness: 0.85 });
  const bookGreen = M('#224433', { roughness: 0.7 });
  const bookBrown = M('#4a2c11', { roughness: 0.7 });

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = ship, cast = true) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = cast;
    o.receiveShadow = true;
    p.add(o);
    return o;
  };

  const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = ship, cast = true) =>
    add(new T.BoxGeometry(w, h, d), m, x, y, z, p, cast);

  const cyl = (a: number, b: number, h: number, s: number, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = ship, cast = true) =>
    add(new T.CylinderGeometry(a, b, h, s), m, x, y, z, p, cast);

  const rope = (a: number[], b: number[], r = 0.03, m = rp, s = 5, sag = 0) => {
    const A = new T.Vector3(...a as [number, number, number]);
    const B2 = new T.Vector3(...b as [number, number, number]);
    const c = A.clone().lerp(B2, 0.5);
    c.y -= sag;
    return add(
      new T.TubeGeometry(
        sag ? new T.QuadraticBezierCurve3(A, c, B2) : new T.LineCurve3(A, B2),
        sag ? 10 : 1,
        r,
        s,
        false
      ),
      m, 0, 0, 0, ship, false
    );
  };

  const lp = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

  const own = (o: any) => {
    o.material = o.material.clone();
    mats.push(o.material);
    return o;
  };
  const G = (o: any, t: string) => ({ o, t, k: 0 });

  /* Casco: estações ao longo do comprimento (popa -> proa) */
  const N = 10, K = 6;
  const W = [1.95, 2.47, 2.73, 2.86, 2.86, 2.73, 2.40, 1.82, 1.17, 0.52, 0];
  const B = [-1.04, -1.43, -1.69, -1.755, -1.755, -1.69, -1.56, -1.3, -0.91, -0.39, 0.13];
  // Altura das laterais (borda/amurada):
  // Tombadilho elevado (i<=3) com convés a y=2.55 e amurada a ~3.30-3.45m;
  // Convés principal (i>3) a y=0.35m.
  const S = [3.45, 3.40, 3.35, 3.30, 1.106, 0.9695, 0.9695, 1.197, 1.47, 1.743, 2.016];

  const Z = (i: number) => -6 + 1.2 * i;
  const hx = (i: number, u: number) => W[i] * (0.2 + 0.8 * Math.pow(u, 0.6));
  const hy = (i: number, u: number) => B[i] + (S[i] - B[i]) * u;
  const L = (a: number[], z: number) => {
    const f = (z + 6) / 1.2, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    return a[i] * (1 - t) + a[i + 1] * t;
  };
  const edge = (z: number, y: number) => {
    const u = Math.max(0, Math.min(1, (y - L(B, z)) / (L(S, z) - L(B, z))));
    return L(W, z) * (0.2 + 0.8 * Math.pow(u, 0.6));
  };

  const Bd = () => {
    const p: number[] = [], c: number[] = [];
    return {
      q(a: number[], b: number[], d: number[], e: number[], col: string, l = 0) {
        const k = new T.Color(col).offsetHSL(0, 0, l);
        [a, b, d, a, d, e].forEach((v) => {
          p.push(...v);
          c.push(k.r, k.g, k.b);
        });
      },
      mesh() {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
        g.computeVertexNormals();
        return add(g, vc);
      }
    };
  };

  const HullBuilder = Bd();
  const bc = ['#7a4a28', '#8d5a33', '#7a4a28', '#8d5a33', '#a63530', '#3f2616'];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < K; k++) {
      for (const s of [1, -1]) {
        const a = k / K, b = (k + 1) / K;
        HullBuilder.q(
          [s * hx(i, a), hy(i, a), Z(i)],
          [s * hx(i + 1, a), hy(i + 1, a), Z(i + 1)],
          [s * hx(i + 1, b), hy(i + 1, b), Z(i + 1)],
          [s * hx(i, b), hy(i, b), Z(i)],
          bc[k],
          ((i + k) % 3) * 0.012
        );
      }
    }
  }

  for (let i = 0; i < N; i++) {
    HullBuilder.q(
      [-hx(i, 0), B[i], Z(i)],
      [hx(i, 0), B[i], Z(i)],
      [hx(i + 1, 0), B[i + 1], Z(i + 1)],
      [-hx(i + 1, 0), B[i + 1], Z(i + 1)],
      '#33200f'
    );
  }

  for (let k = 0; k < K; k++) {
    const a = k / K, b = (k + 1) / K;
    HullBuilder.q(
      [-hx(0, a), hy(0, a), -6],
      [hx(0, a), hy(0, a), -6],
      [hx(0, b), hy(0, b), -6],
      [-hx(0, b), hy(0, b), -6],
      k === 4 ? '#a63530' : '#654023',
      (k % 2) * 0.02
    );
  }
  HullBuilder.mesh();

  for (const s of [1, -1]) {
    for (let i = 0; i < N; i++) {
      rope([s * hx(i, 1), S[i] + 0.03, Z(i)], [s * hx(i + 1, 1), S[i + 1] + 0.03, Z(i + 1)], 0.07, dark);
    }
  }
  rope([-hx(0, 1), S[0] + 0.03, -6], [hx(0, 1), S[0] + 0.03, -6], 0.07, dark);

  /* Conveses de tábuas: convés principal e tombadilho elevado */
  const deck = (y: number, i0: number, i1: number) => {
    const D = Bd(), n = 8;
    const h = (j: number) => hx(j, Math.max(0, Math.min(1, (y - B[j]) / (S[j] - B[j])))) * 0.985;
    for (let i = i0; i < i1; i++) {
      for (let m = 0; m < n; m++) {
        const f = -1 + (2 * m) / n, g = -1 + (2 * (m + 1)) / n, a = h(i), b = h(i + 1);
        D.q(
          [a * f, y, Z(i)],
          [b * f, y, Z(i + 1)],
          [b * g, y, Z(i + 1)],
          [a * g, y, Z(i)],
          m % 2 ? '#c99b60' : '#b98a52',
          ((i + m) % 3) * 0.015
        );
      }
    }
    D.mesh();
  };

  const QD_Y = 2.55; // Altura do convés superior (tombadilho) 15% mais alta, ampliando a cabine

  // Convés principal (todo o comprimento) e tombadilho elevado na popa
  deck(0.35, 0, N);
  deck(QD_Y, 0, 3);

  /* === CABINE DO CAPITÃO (Sob o tombadilho, de z = -2.4 a z = -6.0) === */
  // 1. ANTEPARA FRONTAL (Fachada da cabine em z = -2.40, unida à malha lateral do barco)
  // Sem porta e sem janelas frontais: apenas o vão de acesso livre e amplo
  const wallCourses = 11;
  const hp = (QD_Y - 0.35) / wallCourses; // ~0.20m por fiada de tábuas
  for (let k = 0; k < wallCourses; k++) {
    const py = 0.35 + (k + 0.5) * hp;
    const hullAtY = edge(Z(3), py);
    // Tábuas sólidas das laterais se unindo perfeitamente à malha do casco
    for (const s of [1, -1]) {
      const inX = 0.46;
      const outX = hullAtY + 0.05; // Penetra 5cm na malha lateral eliminando qualquer vão
      const plankW = outX - inX;
      const plankMidX = s * (inX + outX) * 0.5;
      box(plankW, hp * 1.01, 0.14, darkPlank, plankMidX, py, Z(3));
    }
    // Sobre o vão de passagem (acima de y = 2.18 até o teto em QD_Y):
    if (py > 2.18) {
      box(0.94, hp * 1.01, 0.14, darkPlank, 0, py, Z(3));
    }
  }

  // Portal de acesso aberto e desimpedido (sem porta e sem janelas)
  // Ombreiras reforçadas de carvalho escuro ladeando o acesso
  box(0.12, 1.84, 0.18, dark, -0.46, 1.27, Z(3) + 0.02);
  box(0.12, 1.84, 0.18, dark, 0.46, 1.27, Z(3) + 0.02);
  // Verga superior estrutural sobre o vão livre
  box(1.04, 0.14, 0.20, dark, 0, 2.20, Z(3) + 0.02);
  // Friso dourado ornamental da entrada
  box(1.04, 0.04, 0.22, gold, 0, 2.28, Z(3) + 0.03);
  // Placa ornamental esculpida sobre o portal
  box(0.60, 0.08, 0.06, dark, 0, 2.37, Z(3) + 0.06);
  box(0.54, 0.06, 0.07, gold, 0, 2.37, Z(3) + 0.07);

  // 2. INTERIOR DA CABINE DO CAPITÃO (de z = -2.5 a z = -5.85, piso y = 0.35, teto y = 2.55)
  // Vigas mestras expostas no teto da cabine (teto contínuo e intacto, sem mastros furando)
  for (const bz of [-2.85, -3.7, -4.55, -5.4]) {
    box(2.4, 0.12, 0.12, dark, 0, 2.49, bz);
  }

  // A. Mesa de Navegação e Cartografia do Capitão (Desk)
  box(1.05, 0.05, 0.65, dark, -0.15, 0.72, -4.25, ship, false); // Tampo
  for (const dx of [-0.60, 0.30]) {
    for (const dz of [-4.52, -3.98]) {
      cyl(0.035, 0.025, 0.35, 6, wood, dx, 0.53, dz, ship, false); // Pernas torneadas
    }
  }
  // Carta náutica (mapa de pergaminho estendido na mesa)
  box(0.58, 0.008, 0.40, parchment, -0.18, 0.75, -4.25, ship, false);
  // Compasso / sextante de latão sobre a carta náutica
  cyl(0.015, 0.03, 0.04, 6, brass, -0.32, 0.77, -4.28, ship, false);
  box(0.08, 0.01, 0.01, brass, -0.30, 0.77, -4.28, ship, false).rotation.y = 0.4;
  // Tinteiro de estanho e pena de escrever
  cyl(0.03, 0.035, 0.05, 6, iron, -0.42, 0.77, -4.12, ship, false);
  cyl(0.006, 0.004, 0.14, 4, wht, -0.40, 0.83, -4.10, ship, false).rotation.z = -0.35;
  // Rolos de mapas e pergaminhos enrolados
  cyl(0.025, 0.025, 0.35, 8, parchment, 0.22, 0.76, -4.15, ship, false).rotation.z = Math.PI / 2;
  cyl(0.02, 0.02, 0.30, 8, parchment, 0.22, 0.78, -4.12, ship, false).rotation.z = Math.PI / 2 + 0.1;
  // Garrafa de rum envelhecido e cálice de ouro/estanho
  cyl(0.035, 0.035, 0.14, 8, dark, 0.26, 0.82, -4.42, ship, false);
  cyl(0.015, 0.015, 0.05, 6, dark, 0.26, 0.90, -4.42, ship, false);
  cyl(0.025, 0.015, 0.06, 6, gold, 0.16, 0.77, -4.40, ship, false);

  // B. Cadeira de Espaldar Alto do Capitão (atrás da mesa)
  box(0.44, 0.05, 0.42, dark, -0.15, 0.53, -4.72, ship, false); // Assento
  box(0.40, 0.04, 0.38, redVelvet, -0.15, 0.56, -4.72, ship, false); // Almofada de veludo vermelho
  box(0.42, 0.60, 0.05, dark, -0.15, 0.82, -4.92, ship, false); // Encosto alto
  box(0.34, 0.48, 0.03, redVelvet, -0.15, 0.82, -4.90, ship, false); // Estofado do encosto
  for (const dx of [-0.34, 0.04]) {
    cyl(0.025, 0.02, 0.34, 6, dark, dx, 0.36, -4.54, ship, false);
    cyl(0.025, 0.02, 0.34, 6, dark, dx, 0.36, -4.90, ship, false);
  }

  // C. Cama / Beliche do Capitão (a estibordo na parede da cabine)
  box(0.68, 0.35, 1.40, dark, 1.05, 0.52, -4.55, ship, false); // Estrutura de madeira
  box(0.62, 0.12, 1.34, wht, 1.05, 0.64, -4.55, ship, false); // Colchão
  box(0.48, 0.10, 0.30, wht, 1.05, 0.72, -3.95, ship, false); // Travesseiro
  box(0.64, 0.12, 0.82, redVelvet, 1.05, 0.68, -4.75, ship, false); // Cobertor de lã dobrado

  // E. Estante de Livros Náuticos & Luneta de Latão
  box(0.32, 0.90, 0.85, darkPlank, -1.18, 0.95, -3.45, ship, false); // Corpo da estante
  box(0.28, 0.04, 0.81, wood, -1.16, 0.65, -3.45, ship, false); // Prateleira 1
  box(0.28, 0.04, 0.81, wood, -1.16, 1.00, -3.45, ship, false); // Prateleira 2
  box(0.28, 0.04, 0.81, wood, -1.16, 1.35, -3.45, ship, false); // Prateleira 3
  // Livros e diários de bordo organizados nas prateleiras
  for (let bi = 0; bi < 5; bi++) {
    box(0.20, 0.24, 0.06, bi % 2 ? redVelvet : dark, -1.15, 0.80, -3.72 + bi * 0.08, ship, false);
  }
  for (let bi = 0; bi < 4; bi++) {
    box(0.20, 0.22, 0.06, bi % 2 ? bookGreen : bookBrown, -1.15, 1.14, -3.65 + bi * 0.08, ship, false);
  }
  // Luneta de latão (spyglass) na prateleira do topo
  cyl(0.02, 0.03, 0.32, 8, brass, -1.14, 1.40, -3.45, ship, false).rotation.x = Math.PI / 2;

  // F. Cabideiro de parede com chapéu tricornio (o mastro de mezena fica no convés superior, NÃO vara a cabine)
  box(0.06, 0.25, 0.04, dark, 0.48, 1.55, -2.46);
  box(0.08, 0.03, 0.08, brass, 0.48, 1.62, -2.48);
  const hat = add(new T.CylinderGeometry(0.12, 0.18, 0.08, 6), blk, 0.48, 1.64, -2.52);
  hat.rotation.z = 0.25;

  // G. Janelas interiores da galeria de popa (vista para o mar e esteira)
  for (const wx of [-0.85, 0, 0.85]) {
    box(0.48, 0.64, 0.04, winMat, wx, 1.65, -5.86);
    box(0.52, 0.05, 0.08, wood, wx, 1.31, -5.85); // Peitoril de observação
    box(0.52, 0.04, 0.06, dark, wx, 1.65, -5.85); // Cruzeta
    box(0.04, 0.68, 0.06, dark, wx, 1.65, -5.85);
  }

  /* === ESCADAS DE ACESSO AO TOMBADILHO (Unidas à malha lateral do barco) === */
  // As escadas sobem de z = -1.35 (y = 0.35) até z = -2.40 (y = 2.55) unidas à borda do casco
  const stairSteps = 8;
  const sZ0 = -1.35, sZ1 = -2.40;
  const sY0 = 0.35, sY1 = QD_Y;
  const dZ = (sZ1 - sZ0) / stairSteps;
  const dY = (sY1 - sY0) / stairSteps;
  const wStep = 1.20; // Largura ampliada para 120 cm (1.20m), proporcionando excelente espaço para o player

  for (const s of [1, -1]) {
    // Degraus e espelhos unidos diretamente à malha lateral da amurada
    for (let k = 0; k < stairSteps; k++) {
      const stepZ = sZ0 + (k + 0.5) * dZ;
      const stepY = sY0 + (k + 1) * dY;
      const hullAtStep = edge(stepZ, stepY);
      const outerX = hullAtStep + 0.05; // Penetra 5cm na malha lateral eliminando qualquer vão
      const innerX = hullAtStep - wStep;
      const stepW = outerX - innerX;
      const stepMidX = s * (innerX + outerX) * 0.5;

      // Piso do degrau (tread)
      box(stepW, 0.048, Math.abs(dZ) + 0.025, wood, stepMidX, stepY, stepZ);
      // Espelho frontal do degrau (riser)
      box(stepW, dY + 0.02, 0.04, dark, stepMidX, stepY - dY * 0.5, stepZ - dZ * 0.5);
      // Viga de união rente ao casco
      box(0.08, 0.16, Math.abs(dZ) + 0.03, dark, s * (hullAtStep - 0.01), stepY + 0.04, stepZ);
    }

    // Viga inclinada (stringer) e corrimão no lado interno da escada
    const midHullAtStairs = edge((sZ0 + sZ1) * 0.5, (sY0 + sY1) * 0.5);
    const inRailX = s * (midHullAtStairs - wStep);
    const lenStr = Math.hypot(sZ1 - sZ0, sY1 - sY0);
    const str = box(0.06, 0.14, lenStr, dark, inRailX, (sY0 + sY1) * 0.5, (sZ0 + sZ1) * 0.5);
    str.rotation.x = Math.atan2(sY1 - sY0, -(sZ1 - sZ0));

    const postHeight = 0.72;
    for (const postT of [0.08, 0.5, 0.92]) {
      const pZ = sZ0 + postT * (sZ1 - sZ0);
      const pY = sY0 + postT * (sY1 - sY0) + postHeight * 0.5;
      cyl(0.025, 0.03, postHeight, 6, dark, inRailX, pY, pZ);
      add(new T.SphereGeometry(0.04, 4, 4), gold, inRailX, pY + postHeight * 0.5 + 0.02, pZ);
    }
    const handrail = box(0.06, 0.06, lenStr + 0.08, wood, inRailX, (sY0 + sY1) * 0.5 + postHeight, (sZ0 + sZ1) * 0.5);
    handrail.rotation.x = Math.atan2(sY1 - sY0, -(sZ1 - sZ0));
  }

  /* === BALAUSTRADA DO TOMBADILHO (Borda frontal superior em z = -2.40) === */
  // Balaustrada central entre as duas escadas laterais
  const stairLandingX = edge(Z(3), QD_Y) - wStep;
  const balW = (stairLandingX - 0.08) * 2;
  box(balW, 0.06, 0.10, dark, 0, QD_Y + 0.72, Z(3)); // Corrimão superior
  box(balW, 0.04, 0.08, dark, 0, QD_Y + 0.06, Z(3)); // Rodapé da balaustrada
  for (let bx = -balW * 0.46; bx <= balW * 0.46; bx += 0.20) {
    cyl(0.025, 0.025, 0.62, 6, wood, bx, QD_Y + 0.38, Z(3)); // Balaústres
  }
  // Postes de canto junto à passagem de cada escada
  for (const s of [1, -1]) {
    const postX = s * (stairLandingX - 0.06);
    box(0.12, 0.72, 0.12, dark, postX, QD_Y + 0.38, Z(3));
    add(new T.SphereGeometry(0.06, 4, 4), gold, postX, QD_Y + 0.78, Z(3));
  }

  /* === CONVÉS PRINCIPAL (Decorações removidas para convés limpo) === */
  // Escotilha de carga principal com enxadrezado de madeira (z = -0.9)
  box(1.24, 0.14, 1.24, dark, 0, 0.42, -0.9); // Moldura alta da carlinga
  box(1.10, 0.04, 1.10, wood, 0, 0.48, -0.9);
  // Grelha vazada de ventilação do porão
  for (let gi = -0.42; gi <= 0.45; gi += 0.14) {
    box(0.035, 0.03, 0.98, dark, gi, 0.51, -0.9);
    box(0.98, 0.03, 0.035, dark, 0, 0.51, -0.9 + gi);
  }

  /* === POPA EXTERNA: Janelas da galeria, frisos dourados e amurada superior === */
  for (const x of [-0.95, 0, 0.95]) {
    box(0.50, 0.58, 0.10, winMat, x, 1.65, -6.02);
    box(0.54, 0.05, 0.12, dark, x, 1.65, -6.03); // Cruzeta
    box(0.05, 0.62, 0.12, dark, x, 1.65, -6.03);
    box(0.56, 0.04, 0.14, gold, x, 1.34, -6.04); // Peitoril dourado
  }
  box(2.8, 0.12, 0.14, gold, 0, 2.55, -6.04); // Friso da linha do convés superior
  box(2.6, 0.14, 0.16, dark, 0, 3.45, -6.04); // Corrimão de popa superior (taffrail)
  box(2.2, 0.12, 0.14, gold, 0, 1.15, -6.04);
  box(0.14, 2.5, 0.55, dark, 0, 0.05, -6.3); // Leme subaquático

  const lanterns: LanternItem[] = [];
  const addLantern = (lx: number, ly: number, lz: number, s: number, nameSuffix: string, initialOn = false) => {
    const idx = lanterns.length;
    box(0.16, 0.02, 0.16, iron, lx, ly - 0.17, lz, ship);
    cyl(0.14, 0.08, 0.06, 6, gold, lx, ly - 0.14, lz, ship);
    cyl(0.12, 0.12, 0.02, 6, iron, lx, ly - 0.10, lz, ship);

    const lanternGlow = glow.clone() as THREE.MeshStandardMaterial;
    lanternGlow.emissiveIntensity = initialOn ? 0.9 : 0.05;
    mats.push(lanternGlow);
    box(0.16, 0.24, 0.16, lanternGlow, lx, ly, lz, ship);

    cyl(0.12, 0.12, 0.02, 6, iron, lx, ly + 0.12, lz, ship);
    cyl(0, 0.14, 0.12, 6, gold, lx, ly + 0.18, lz, ship);
    add(new T.SphereGeometry(0.04, 4, 4), gold, lx, ly + 0.25, lz, ship);

    const l = new T.PointLight(0xffaa44, initialOn ? 3.0 : 0, 24);
    l.position.set(lx, ly, lz);
    ship.add(l);

    lanterns.push({
      light: l,
      mat: lanternGlow,
      on: initialOn,
      index: idx,
      pos: new T.Vector3(lx, ly, lz)
    });

    inter.push({
      t: 'lantern',
      index: idx,
      pos: new T.Vector3(lx, ly, lz),
      label: 'Lanterna ' + nameSuffix
    });
  };

  // Lanternas de popa elevadas no novo tombadilho e laterais (com suportes estruturais sólidos na malha do casco)
  for (const s of [1, -1]) {
    const sideName = s > 0 ? 'Estibordo' : 'Bombordo';
    
    // Suporte de ferro robusto na popa conectando a lanterna (z = -5.92) ao painel traseiro (z = -6.04)
    box(0.10, 0.28, 0.12, iron, s * 1.42, 3.68, -6.00, ship); // Flange de fixação na parede
    box(0.06, 0.06, 0.18, iron, s * 1.42, 3.65, -5.92, ship); // Braço de suporte horizontal
    addLantern(s * 1.42, 3.75, -5.92, s, 'Popa (' + sideName + ')');

    // Lanternas laterais posicionadas na amurada entre os canhões (z = 0.3) e a escada de cordas (z = 2.1) -> lz = 1.2
    const lz = 1.2;
    const lDeckY = L(S, lz);
    const lRailY = lDeckY + 0.38;
    const lWidth = edge(lz, lRailY);
    const lx = s * lWidth;
    const ly = lRailY + 0.05;

    // Suporte de ferro robusto fixado na amurada lateral (penetrando e ancorado na malha)
    box(0.20, 0.06, 0.10, iron, lx - s * 0.07, ly - 0.12, lz, ship);
    box(0.06, 0.14, 0.06, iron, lx - s * 0.14, ly - 0.05, lz, ship);

    addLantern(lx, ly, lz, s, 'Lateral (' + sideName + ')');
  }
  // Lanternas da cabine do capitão (entrada e interior aconchegante)
  const lzCabin = -2.32;
  const lyCabin = 1.70;
  const hullWidthCabin = edge(lzCabin, lyCabin);
  addLantern(hullWidthCabin * 0.95, lyCabin, lzCabin, 1, 'Entrada da Cabine', false);
  addLantern(0, 2.30, -3.90, 0, 'Interior da Cabine', false);

  /* === POSTO DO LEME (TIMÃO & BITÁCULA) ELEVADO NO TOMBADILHO === */
  const wh = new T.Group();
  const whm: any[] = [];
  wh.position.set(0, 3.40, -4.12); // Centro do timão elevado a y = 3.40m
  ship.add(wh);

  // Pedestal do timão (apoiado no convés a y = QD_Y = 2.55)
  box(0.36, 0.95, 0.26, dark, 0, 3.00, -3.85);
  box(0.42, 0.08, 0.32, wood, 0, 2.59, -3.85); // Base do pedestal
  box(0.40, 0.06, 0.30, gold, 0, 3.47, -3.85); // Guarnição superior
  cyl(0.07, 0.07, 0.32, 8, iron, 0, 3.40, -3.98).rotation.x = Math.PI / 2; // Eixo
  whm.push(own(add(new T.TorusGeometry(0.5, 0.06, 4, 12), wood, 0, 0, 0, wh)));
  const hub = own(cyl(0.12, 0.12, 0.2, 8, gold, 0, 0, 0, wh));
  hub.rotation.x = Math.PI / 2;
  whm.push(hub);
  for (let k = 0; k < 4; k++) {
    const sp = own(box(0.07, 1.4, 0.07, wood, 0, 0, 0, wh));
    sp.rotation.z = (k * Math.PI) / 4;
    whm.push(sp);
  }

  // Bitácula náutica com bússola em frente ao timão
  cyl(0.15, 0.17, 0.58, 8, dark, 0, 2.84, -3.55); // Pedestal cilíndrico
  cyl(0.14, 0.14, 0.12, 8, brass, 0, 3.18, -3.55); // Cúpula de latão
  add(new T.SphereGeometry(0.12, 8, 8, 0, Math.PI * 2, 0, Math.PI / 2), brass, 0, 3.24, -3.55);
  // Esferas compensadoras de Kelvin em latão
  add(new T.SphereGeometry(0.05, 6, 6), brass, -0.19, 3.18, -3.55);
  add(new T.SphereGeometry(0.05, 6, 6), brass, 0.19, 3.18, -3.55);

  // Carlinga reforçada de apoio do mastro de mezena montada SOBRE o tombadilho (não fura o teto da cabine)
  box(0.60, 0.16, 0.60, dark, 0, QD_Y + 0.08, -3.3);
  box(0.52, 0.06, 0.52, wood, 0, QD_Y + 0.16, -3.3);
  add(new T.TorusGeometry(0.22, 0.04, 4, 10), iron, 0, QD_Y + 0.18, -3.3).rotation.x = Math.PI / 2;

  /* Mastros: dois segmentos afilados, anéis de ferro, calcês e ponteira */
  const masts = [
    [0.2, 10, 0.24, 0.35],
    [-3.3, 6.4, 0.17, QD_Y + 0.18]
  ];
  masts.forEach(([z, h, r, y0]) => {
    cyl(r * 0.78, r, h * 0.62, 10, wood, 0, y0 + h * 0.31, z);
    cyl(r * 0.45, r * 0.78, h * 0.42, 8, wood, 0, y0 + h * 0.79, z);
    for (const t of [0.1, 0.3, 0.5]) {
      add(new T.TorusGeometry(r * (1 - 0.35 * t) + 0.02, 0.025, 4, 10), iron, 0, y0 + h * t, z).rotation.x = Math.PI / 2;
    }
    add(new T.TorusGeometry(r * 0.74, 0.035, 4, 10), gold, 0, y0 + h * 0.62, z).rotation.x = Math.PI / 2;
    box(r * 3.4, 0.1, r * 3.4, dark, 0, y0 + h * 0.62, z);
    add(new T.IcosahedronGeometry(r * 0.5, 0), gold, 0, y0 + h + 0.05, z);
  });

  /* Sistema de velas: içar (d), rotacionar, cordas dinâmicas */
  const sails: SailObject[] = [];
  const rigs: RigObject[] = [];
  const NX = 18, NY = 12;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const gR = M('#d9b24a', { roughness: 0.7 });
  const rR = M('#52321b', { roughness: 0.7 });

  const grid = (nx: number, ny: number) => {
    const g = new T.PlaneGeometry(1, 1, nx, ny);
    const uv = g.attributes.uv;
    const n = uv.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = uv.getX(i);
      const t = 1 - uv.getY(i);
      let k = 0.94 + 0.06 * (Math.floor(u * 6) % 2) - 0.12 * t;
      if (Math.abs(t - 0.33) < 0.03 || Math.abs(t - 0.66) < 0.03) k -= 0.07;
      c.set([0.97 * k, 0.92 * k, 0.8 * k], i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(c, 3));
    return g;
  };

  const dr = (r: number, m?: THREE.Material) => {
    const o = add(new T.CylinderGeometry(r, r, 1, 4), m || rp);
    o.frustumCulled = false;
    return o;
  };

  const setR = (o: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    const d = b.clone().sub(a);
    const l = d.length() || 0.001;
    o.position.copy(a).addScaledVector(d, 0.5);
    o.scale.y = l;
    o.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(l));
  };

  const rc: Record<string, THREE.Vector3> = {};
  const rail = (k: number, q: number) => {
    const key = k + ':' + q.toFixed(2);
    if (!rc[key]) {
      const y = L(S, q) + 0.05;
      const x = k * edge(q, y - 0.05);
      box(0.2, 0.1, 0.14, iron, x, y, q);
      rc[key] = V(x, y + 0.06, q);
    }
    return rc[key];
  };

  const rig = (name: string, z: number, lim: number, grp: number) => {
    const piv = grp ? new T.Group() : null;
    if (piv) {
      piv.position.set(0, 0, z);
      ship.add(piv);
    }
    const r: RigObject = { name, z, piv, a: 0, t: 0, lim: lim * D2 };
    rigs.push(r);
    return r;
  };

  const sq = (name: string, rg: RigObject, y: number, w: number, h: number, top: number, yb: number, ix: number) => {
    if (!rg.ri) {
      rg.ri = 1;
      [1, -1].forEach((k) =>
        inter.push({ t: 'rot', rg, k, pos: rail(k, rg.z - 2.2), label: 'Braço · mastro ' + rg.name })
      );
    }
    const z = rg.z, P2 = rg.piv || ship;
    const g = grid(NX, NY);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    const n = p.count;
    const m = add(g, M('#ffffff', { vertexColors: true, flatShading: false }), 0, 0, 0.3, P2);
    const hl = w / 2 + 0.4;
    m.frustumCulled = false;

    [1, -1].forEach((k) => {
      cyl(0.1, 0.05, hl, 8, wood, (k * hl) / 2, y, 0.3, P2).rotation.z = (k * Math.PI) / 2;
      box(0.16, 0.16, 0.16, gold, k * hl, y, 0.3, P2);
    });
    box(0.22, 0.22, 0.4, dark, 0, y, 0.14, P2);

    const bun = add(new T.CylinderGeometry(1, 1, 1, 10), sailM, 0, y, 0.46, P2);
    bun.rotation.z = Math.PI / 2;

    const mt = Math.min(top, y + 1.5);
    const bk = V(0, Math.min(top - 0.05, y + 1.1), z);
    const cx = [-0.45, 0, 0.45][ix];
    box(0.14, 0.14, 0.14, iron, 0, bk.y, z + 0.26);

    if (ix === 0) {
      box(1.15, 0.06, 0.22, dark, 0, 1.25, z - 0.28);
    }
    box(0.05, 0.18, 0.05, iron, cx, 1.34, z - 0.30);
    box(1.15, 0.06, 0.22, dark, 0, bk.y - 0.4, z - 0.28);
    box(0.04, 0.04, 0.06, iron, cx, bk.y - 0.4, z - 0.26);
    add(new T.TorusGeometry(0.04, 0.012, 4, 8), gold, cx, bk.y - 0.4, z - 0.30).rotation.x = Math.PI / 2;

    const hs = own(dr(0.02, gR));
    setR(hs, V(0, bk.y, z + 0.05), V(cx, bk.y - 0.4, z - 0.30));

    const hsBot = own(dr(0.02, gR));
    setR(hsBot, V(cx, bk.y - 0.4, z - 0.30), V(cx, 1.34, z - 0.30));

    const LF = [dr(0.022), dr(0.022)];
    const BR = ix === 0 ? [own(dr(0.026, rR)), own(dr(0.026, rR))] : [];
    const CL = [own(dr(0.022, gR)), own(dr(0.022, gR))];
    const SS = [dr(0.03), dr(0.03)];
    const BU = own(dr(0.022, gR));
    const HY = own(dr(0.02, gR));

    const so: SailObject = {
      name,
      d: 0,
      t: 0,
      rg,
      rop: BR,
      hr: hs,
      sq: 1,
      ar: w * h * 0.9,
      ps: 0,
      pt: 0,
      fl: 0.1,
      gl: [
        G(m, 's'),
        G(hs, 'h'),
        G(hsBot, 'h'),
        G(BU, 'h'),
        G(HY, 'h'),
        ...CL.map((o) => G(o, 'h')),
        ...BR.map((o) => G(o, 'r'))
      ],
      upd(tt: number, wd: number, fs: number, tan = 0) {
        const d = this.d;
        const a = rg.a;
        const c = Math.cos(a);
        const s2 = Math.sin(a);
        const W2 = (x: number, yl: number, zl: number) => V(x * c + zl * s2, yl, -x * s2 + zl * c + z);
        const hh = Math.max(0.001, h * d);

        const isInflated = Math.abs(wd) > 0.35;
        const billowBoost = isInflated ? 1.0 + (Math.abs(wd) - 0.35) * 0.9 : 0.4 + 0.6 * Math.abs(wd);
        const bl = Math.sign(wd || 1) * (0.12 * w) * Math.pow(d, 0.72) * billowBoost;
        const fa = (0.012 + 0.06 * fs) * Math.min(1, d * 1.5);
        const ph = z * 1.7 + y;
        const on = d > 0.015;

        m.visible = on;
        [BU, ...CL, ...SS].forEach((o) => (o.visible = on));

        for (let i = 0; i < n; i++) {
          const u = uv.getX(i);
          const t = 1 - uv.getY(i);
          const uShifted = clamp(u - tan * 0.07 * (1 - t * 0.4), 0, 1);
          const belly = Math.sin(Math.PI * uShifted) * Math.sin(Math.PI * (0.04 + 0.88 * t)) * (0.35 + 0.85 * Math.pow(t, 0.65));
          const widthPull = 1 - 0.04 * Math.pow(belly, 1.4);
          const vx = (u - 0.5) * w * (0.8 + 0.2 * t) * widthPull;
          const flutter = fa * t * Math.sin(u * 9 + t * 6 - tt * 3.4 + ph);
          let vz = bl * belly + flutter;

          const rCol = 0.22 * (1 - 0.3 * t);
          const zRel = vz + 0.3;
          if (Math.abs(vx) < rCol) {
            const zLimit = Math.sqrt(Math.max(0, rCol * rCol - vx * vx));
            if (zRel < zLimit) {
              vz = zLimit - 0.3;
            }
          }
          p.setXYZ(i, vx, y - t * hh, vz);
        }
        p.needsUpdate = true;
        g.computeVertexNormals();

        const rr = 0.09 + ((0.11 * (1 - d) * h) / 1.5);
        bun.visible = d < 0.985;
        bun.scale.set(rr, w * 0.88, rr);
        bun.position.y = y - rr * 0.7;

        const yc = W2(0, y, 0.3);
        const ib = n - 1 - NX / 2;

        [1, -1].forEach((k, j) => {
          const i = k > 0 ? n - 1 : n - 1 - NX;
          const cr = W2(p.getX(i), p.getY(i), p.getZ(i) + 0.3);
          setR(LF[j], W2(k * (hl - 0.1), y, 0.3), V(0, mt, z));
          if (BR[j]) setR(BR[j], W2(k * hl, y, 0.3), rail(k, z - 2.2));
          setR(CL[j], cr, W2(k * (hl - 0.7), y, 0.3));
          setR(SS[j], cr, rail(k, z - 0.6));
        });

        setR(BU, W2(p.getX(ib), p.getY(ib), p.getZ(ib) + 0.3), yc);
        setR(HY, yc, bk);
      }
    };

    sails.push(so);
    inter.push({ t: 'hoist', sail: so, pos: V(cx, 1.34, z - 0.30), label: 'Talha · ' + name });
  };

  const tr = (name: string, rg: RigObject, tk: number[], hd: number[], cw: number[], ph: number, o: any) => {
    if (!rg.ri) {
      rg.ri = 1;
      [1, -1].forEach((k) =>
        inter.push({ t: 'rot', rg, k, pos: rail(k, o.az), label: 'Escota · ' + rg.name })
      );
    }
    const g = grid(14, 14);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    const n = p.count;
    const m = add(g, M('#ffffff', { vertexColors: true, flatShading: false }));
    m.frustumCulled = false;

    const a = V(tk[0], tk[1], tk[2]);
    const mastTop = o.mastTop ? V(o.mastTop[0], o.mastTop[1], o.mastTop[2]) : V(o.bk[0], o.bk[1], o.bk[2]);
    const bk = V(o.bk[0], o.bk[1], o.bk[2]);

    if (o.mastTop) {
      const tStay = (a.z - bk.z) / (a.z - mastTop.z);
      bk.copy(a).lerp(mastTop, tStay);
    }

    const hF = o.mastTop ? bk.clone() : V(hd[0], hd[1], hd[2]);
    const cF = V(cw[0], cw[1], cw[2]);
    const h2 = V(), c2 = V(), cb = V(), Lp = V(), Rp = V();

    const SS = [1, -1].map(() => own(dr(0.026, rR)));
    const HY = own(dr(0.028, rp));
    const BM = o.boom ? dr(0.065, wood) : null;
    const GR = [0.2, 0.45, 0.7, 0.9].map(() => own(add(new T.TorusGeometry(0.045, 0.012, 4, 8), iron)));
    const bun = own(dr(0.06, sailM));

    box(0.14, 0.14, 0.14, iron, bk.x, bk.y, bk.z);
    box(0.18, 0.1, 0.12, iron, ...o.ck as [number, number, number]);
    const hs = own(dr(0.02, gR));
    setR(hs, bk, V(o.ck[0], o.ck[1], o.ck[2]));

    const so: SailObject = {
      name,
      d: 0,
      t: 0,
      rg,
      rop: SS,
      hr: hs,
      sq: 0,
      ar: 0.5 * V().crossVectors(hF.clone().sub(a), cF.clone().sub(a)).length(),
      ps: 0,
      pt: 0,
      fl: 0.1,
      gl: [
        G(m, 's'),
        G(bun, 's'),
        G(hs, 'h'),
        G(HY, 'h'),
        ...GR.map((obj) => G(obj, 'h')),
        ...SS.map((obj) => G(obj, 'r'))
      ],
      upd(tt: number, wd: number, fs: number) {
        const d = this.d;
        const isInflated = Math.abs(wd) > 0.4;
        const billowBoost = isInflated ? 1.0 + (Math.abs(wd) - 0.4) * 0.8 : 0.5 + 0.6 * Math.abs(wd);
        const bl = Math.sign(wd || 1) * 0.675 * Math.pow(d, 0.7) * billowBoost;
        const fa = (0.015 + 0.05 * fs) * Math.min(1, d * 1.5);
        const cs = Math.cos(rg.a);
        const sn = Math.sin(rg.a);
        const on = d > 0.015;

        const dx = cF.x - a.x, dz = cF.z - a.z;
        cb.set(a.x + dx * cs - dz * sn, cF.y, a.z + dx * sn + dz * cs);

        if (!o.boom) {
          const yBowsprit = a.y - (a.z - cb.z) * 0.39 + 0.14;
          cb.y = cF.y * d + yBowsprit * (1 - d);
        }

        h2.copy(a).lerp(hF, d);
        c2.copy(cb);
        m.visible = on;
        SS.forEach((r) => (r.visible = true));
        HY.visible = true;
        setR(HY, a, mastTop);

        const rr = 0.025 + 0.055 * (1 - d);
        bun.visible = d < 0.985;
        setR(bun, a, cb);
        bun.scale.x = rr / 0.06;
        bun.scale.z = rr / 0.06;

        GR.forEach((ring, idx) => {
          const tf = [0.2, 0.45, 0.7, 0.9][idx];
          ring.visible = true;
          ring.position.copy(a).lerp(h2, tf);
          ring.rotation.x = Math.PI / 2;
        });

        for (let i = 0; i < n; i++) {
          const u = uv.getX(i);
          const t = uv.getY(i);
          Lp.copy(a).lerp(h2, t);
          Rp.copy(c2).lerp(h2, t);
          Lp.lerp(Rp, u);
          const belly = Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.08 + 0.84 * t));
          const flutter = fa * u * Math.sin(u * 8 + t * 5 - tt * 3.6 + ph);
          p.setXYZ(i, Lp.x + bl * belly + flutter, Lp.y, Lp.z);
        }
        p.needsUpdate = true;
        g.computeVertexNormals();

        [1, -1].forEach((k, j) => setR(SS[j], c2, rail(k, o.az)));
        if (BM) setR(BM, a, cb);
      }
    };

    sails.push(so);
    inter.push({ t: 'hoist', sail: so, pos: V(o.ck[0], o.ck[1], o.ck[2]), label: 'Talha · ' + name });
  };

  const rM = rig('Principal', 0.2, 60, 1);
  const rZ = rig('Mezena', -3.3, 32, 0);
  const rJ = rig('Bujarrona', 0, 25, 0);

  tr('Bujarrona', rJ, [0, 3.1, 9], [0, 7.1, 3.9], [0, 3.2, 5.9], 0, {
    bk: [0, 7.1, 3.9],
    ck: [0, 1.48, 4.7],
    az: 4.7,
    mastTop: [0, 9.8, 0.2]
  });

  box(1.68, 0.07, 0.18, dark, 0, 1.48, 4.7);
  box(0.08, 0.75, 0.08, wood, -0.72, 1.10, 4.7);
  box(0.08, 0.75, 0.08, wood, 0.72, 1.10, 4.7);
  box(0.05, 0.16, 0.05, iron, 0, 1.57, 4.7);
  box(0.04, 0.04, 0.06, iron, 0, 1.48, 4.7);
  add(new T.TorusGeometry(0.04, 0.012, 4, 8), gold, 0, 1.48, 4.7).rotation.x = Math.PI / 2;

  sq('Grande', rM, 5.1, 6.2, 2.9, 10.3, 0.35, 0);
  sq('Gávea', rM, 7.9, 4.8, 2.3, 10.3, 0.35, 1);
  sq('Joanete', rM, 9.6, 3.2, 1.2, 10.3, 0.35, 2);

  box(0.95, 0.06, 0.20, dark, 0, 3.37, -3.52);
  box(0.08, 0.82, 0.08, wood, -0.38, 2.96, -3.52);
  box(0.08, 0.82, 0.08, wood, 0.38, 2.96, -3.52);
  for (const px of [-0.28, 0, 0.28]) box(0.04, 0.16, 0.04, iron, px, 3.46, -3.52);
  box(0.04, 0.04, 0.06, iron, 0.42, 3.37, -3.50);
  add(new T.TorusGeometry(0.04, 0.012, 4, 8), gold, 0.42, 3.37, -3.52).rotation.x = Math.PI / 2;

  tr('Mezena', rZ, [0, 4.75, -3.45], [0, 8.55, -3.45], [0, 4.75, -5.2], 1.3, {
    bk: [0, 8.95, -3.3],
    ck: [0.42, 3.37, -3.52],
    az: -5,
    boom: 1
  });

  rope([0, 1.6, 5.2], [0, 3.1, 9.3], 0.13, wood, 6);
  box(0.36, 0.32, 0.45, dark, 0, 1.48, 5.25);
  add(new T.TorusGeometry(0.2, 0.04, 4, 10), iron, 0, 1.62, 5.25).rotation.x = Math.PI / 2;
  add(new T.TorusGeometry(0.16, 0.035, 4, 10), iron, 0, 3.1, 9.2).rotation.x = Math.PI / 2;
  add(new T.TorusGeometry(0.05, 0.015, 4, 8), gold, 0, 3.14, 9.2).rotation.x = Math.PI / 2;
  rope([0, 3.1, 9.2], [0, 1.0, 5.8], 0.038, iron, 6, 0);

  add(new T.IcosahedronGeometry(0.22, 0), gold, 0, 2.1, 6.02);
  cyl(0.5, 0.38, 0.5, 8, wood, 0, 10.1, 0.2);
  cyl(0.58, 0.58, 0.07, 8, dark, 0, 10.38, 0.2);

  /* Cordame */
  masts.forEach(([z, h, r, y0]) => {
    if (z === 0.2) return;
    for (const s of [1, -1]) {
      const top = [0, y0 + h * 0.66, z];
      const P = [-0.9, -0.4, 0.1].map((d) => {
        const q = z + d, y = L(S, q);
        return [s * edge(q, y), y, q];
      });
      P.forEach((p) => {
        rope(top, p);
        add(new T.TorusGeometry(0.1, 0.035, 4, 8), iron, p[0], p[1] + 0.05, p[2]).rotation.x = Math.PI / 2;
      });
      for (const t of [0.2, 0.32, 0.44, 0.56, 0.68, 0.8]) {
        rope(lp(top, P[0], t), lp(top, P[2], t), 0.022);
      }
    }
  });

  /* Bandeira Jolly Roger */
  const jolly = () => {
    const g = new T.Group();
    const pl = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
      const o = add(new T.PlaneGeometry(w, h), m, x, y, z, g);
      o.rotation.z = rz;
    };
    pl(0.95, 0.1, wht, 0, 0, 0.004, Math.PI / 4);
    pl(0.95, 0.1, wht, 0, 0, 0.004, -Math.PI / 4);
    pl(0.22, 0.14, wht, 0, -0.17, 0.008);
    add(new T.CircleGeometry(0.26, 7), wht, 0, 0.05, 0.008, g);
    for (const x of [-0.1, 0.1]) add(new T.CircleGeometry(0.07, 5), blk, x, 0.08, 0.012, g);
    return g;
  };

  cyl(0.03, 0.03, 1.4, 4, wood, 0, 11.05, 0.2);
  const fl = new T.Group(), cl = new T.Group(), j1 = jolly(), j2 = jolly();
  fl.position.set(0, 10.85, 0.2);
  cl.rotation.y = Math.PI / 2;
  cl.position.z = -0.95;
  j2.rotation.y = Math.PI;
  cl.add(new T.Mesh(new T.PlaneGeometry(1.9, 1.2), blk), j1, j2);
  fl.add(cl);
  ship.add(fl);

  /* Escadas de cordas nas laterais (z=2.1) */
  const cz = (z: number) => Math.max(-5.99, Math.min(5.99, z));
  const LZ = 2.1, ladderDims = { top: L(S, LZ) + 0.05, bot: -1.05, d: 0 };
  const ladders: LadderObject[] = [];

  for (const s of [1, -1]) {
    const nR = 10, xRail = s * L(W, LZ);
    box(0.16, 0.1, 0.7, iron, xRail, ladderDims.top - 0.02, LZ);
    const zOffsets = [LZ - 0.24, LZ + 0.24];
    const ropeSegs = zOffsets.map((zz) => {
      const segs: any[] = [];
      for (let k = 0; k < nR; k++) segs.push(own(dr(0.032, rp)));
      return { zz, segs };
    });
    const rungs: any[] = [];
    for (let k = 0; k <= nR; k++) rungs.push(box(0.07, 0.07, 0.6, wood, 0, 0, 0));

    const ladderObj: LadderObject = {
      side: s,
      xRail,
      topY: ladderDims.top,
      botY: ladderDims.bot,
      nR,
      zOffsets,
      ropeSegs,
      rungs,
      LZ,
      swingX: 0,
      swingZ: 0,
      velX: 0,
      velZ: 0,
      waveX: 0,
      waveZ: 0,
      unroll: ladderDims.d || 0,
      getPt(t: number, zz: number) {
        const y = this.topY - t * (this.topY - this.botY);
        const inf = t * t;
        const x = this.xRail + this.side * 0.08 + inf * (this.swingX + this.waveX);
        const z = zz + inf * (this.swingZ + this.waveZ);
        return V(x, y, z);
      },
      upd(dt: number, tt: number, roll: number, pitch: number, svx: number, svz: number, wx: number, wz: number) {
        const targetUnroll = Math.max(0, Math.min(1, ladderDims.d));
        this.unroll += (targetUnroll - this.unroll) * Math.min(1, dt * 5);

        const targetX = this.side * (0.2 + Math.abs(roll) * 0.7) + wx * 0.12 - svx * 0.06;
        const targetZ = wz * 0.12 - svz * 0.06;
        this.velX += ((targetX - this.swingX) * 10 - this.velX * 2.5) * dt;
        this.velZ += ((targetZ - this.swingZ) * 10 - this.velZ * 2.5) * dt;
        this.swingX += this.velX * dt;
        this.swingZ += this.velZ * dt;

        this.waveX = Math.sin(tt * 3.5 + this.side * 2) * (0.05 + Math.abs(roll) * 0.1);
        this.waveZ = Math.cos(tt * 2.8) * (0.05 + Math.abs(pitch) * 0.1);

        const uVal = this.unroll;

        this.ropeSegs.forEach(({ zz, segs }) => {
          for (let k = 0; k < this.nR; k++) {
            const t1 = k / this.nR;
            const t2 = (k + 1) / this.nR;
            if (t2 <= uVal) {
              const p1 = this.getPt(t1, zz);
              const p2 = this.getPt(t2, zz);
              setR(segs[k], p1, p2);
              segs[k].visible = true;
            } else if (t1 < uVal) {
              const p1 = this.getPt(t1, zz);
              const p2 = this.getPt(uVal, zz);
              setR(segs[k], p1, p2);
              segs[k].visible = true;
            } else {
              segs[k].visible = false;
            }
          }
        });

        for (let k = 0; k <= this.nR; k++) {
          const t = k / this.nR;
          const rung = this.rungs[k];
          if (t <= uVal) {
            const p1 = this.getPt(t, this.zOffsets[0]);
            const p2 = this.getPt(t, this.zOffsets[1]);
            rung.position.copy(p1).add(p2).multiplyScalar(0.5);
            rung.rotation.y = this.side * (this.swingX * 0.2);
            rung.rotation.z = 0;
            rung.rotation.x = 0;
            rung.scale.set(1, 1, 1);
          } else {
            const rollIndex = k - uVal * this.nR;
            const rollAngle = rollIndex * 0.85;
            const rollRad = 0.06 + rollIndex * 0.01;
            const rx = this.xRail + this.side * (0.04 + Math.cos(rollAngle) * rollRad * 0.5);
            const ry = this.topY + 0.08 + Math.sin(rollAngle) * rollRad * 0.5;
            const rz = LZ + (k % 2 === 0 ? 0.03 : -0.03);
            rung.position.set(rx, ry, rz);
            rung.rotation.y = 0;
            rung.rotation.z = rollAngle;
            rung.rotation.x = 0.1;
            rung.scale.set(0.8, 0.8, 0.8);
          }
        }
      }
    };
    ladders.push(ladderObj);
  }

  /* Caminhada: altura do chão, degraus, amurada e obstáculos */
  const gy = (x: number, z: number, curY = 0.35) => {
    const ax = Math.abs(x);
    // Escotilha de carga no convés principal
    if (ax < 0.65 && Math.abs(z + 0.9) < 0.65) return 0.49;

    // Escadas de acesso laterais ao tombadilho (unidas à malha lateral do casco, entre z = -1.35 e z = -2.42)
    if (z <= -1.35 && z >= -2.42) {
      const hullAtZ = edge(z, curY);
      if (ax >= hullAtZ - 1.32 && ax <= hullAtZ + 0.08) {
        const t = (-1.35 - z) / (2.40 - 1.35);
        return 0.35 + t * (QD_Y - 0.35);
      }
    }

    // Região do tombadilho e da cabine do capitão (z < -2.40)
    if (z < -2.40) {
      // Se o jogador está no tombadilho superior (curY > 1.25):
      if (curY > 1.25) {
        return QD_Y;
      }
      // Caso contrário, está no piso da cabine do capitão:
      return 0.35;
    }

    return 0.35;
  };

  const ob = [
    // Obstáculos no convés principal (y = 0.35)
    [0, 2.2, 0.34, 0.35],       // Cabrestante da âncora
    [0, 0.2, 0.36, 0.35],       // Mastro principal
    [1.25, 2.1, 0.3, 0.35],     // Lado estibordo escada cordas
    [-1.25, 2.1, 0.3, 0.35],    // Lado bombordo escada cordas
    // Obstáculos no tombadilho superior (y = 2.55)
    [0, -4.12, 0.42, QD_Y],     // Timão e pedestal do leme
    [0, -3.55, 0.26, QD_Y],     // Bitácula
    [0, -3.3, 0.28, QD_Y],      // Mastro de mezena montado no tombadilho
    // Obstáculos no interior da cabine do capitão (y = 0.35)
    [-0.15, -4.3, 0.46, 0.35],  // Mesa de navegação do capitão
    [1.05, -4.55, 0.42, 0.35],  // Cama do capitão
    [-1.15, -3.45, 0.32, 0.35]  // Estante de livros
    // O mastro de mezena não vara o teto da cabine, deixando o salão desimpedido
  ];

  const walk = {
    g: gy,
    ok: (x: number, z: number, px: number, pz: number, curY = 0.35) => {
      if (z < -5.7 || z > 4.3) return 0;
      const y = gy(x, z, curY);
      const prevY = gy(px, pz, curY);

      const stairInnerEdge = edge(-2.38, curY) - 1.30;

      // Bloquear passagem através da balaustrada frontal do tombadilho para o vazio:
      // No tombadilho (curY > 1.25), só pode passar pelas laterais onde ficam as escadas (|x| >= stairInnerEdge):
      if (curY > 1.25 && ((pz < -2.38 && z >= -2.38) || (pz >= -2.38 && z < -2.38))) {
        if (Math.abs(x) < stairInnerEdge) return 0;
      }

      // No piso inferior (curY <= 1.25), a parede da cabine fica em z = -2.38.
      // Apenas o vão central livre (|x| < 0.48) permite entrar e sair da cabine:
      if (curY <= 1.25 && ((pz > -2.38 && z <= -2.38) || (pz <= -2.38 && z > -2.38))) {
        if (Math.abs(x) >= 0.48 && Math.abs(x) < stairInnerEdge) return 0;
      }

      if (y - prevY > 0.45 || Math.abs(x) > edge(z, y) - 0.22) return 0;
      for (const o of ob) {
        if (o.length > 3 && Math.abs(y - o[3]) > 0.6) continue;
        if (Math.hypot(x - o[0], z - o[1]) < o[2]) return 0;
      }
      return 1;
    },
    ob,
    edge: (z: number, y: number) => edge(cz(z), y),
    rY: (z: number) => L(S, cz(z)),
    wr: (z: number) => L(W, cz(z))
  };

  const cap = new T.Group();
  cap.position.set(0, 0.35, 2.2);
  ship.add(cap);
  cyl(0.3, 0.34, 0.7, 8, wood, 0, 0.35, 0, cap);
  cyl(0.37, 0.37, 0.07, 8, gold, 0, 0.73, 0, cap);
  box(1.3, 0.07, 0.07, dark, 0, 0.58, 0, cap);
  box(0.07, 0.07, 1.3, dark, 0, 0.58, 0, cap);

  const anc = new T.Group();
  anc.position.set(0.88, 0.85, 3.9);
  ship.add(anc);
  add(new T.TorusGeometry(0.14, 0.04, 4, 8), iron, 0, 0.82, 0, anc);
  box(0.14, 1.5, 0.14, iron, 0, 0, 0, anc);
  box(0.1, 0.1, 0.9, iron, 0, 0.5, 0, anc);
  for (const k of [1, -1]) {
    const a = box(0.75, 0.12, 0.12, iron, k * 0.3, -0.62, 0, anc);
    a.rotation.z = -k * 0.6;
    box(0.2, 0.2, 0.14, iron, k * 0.62, -0.38, 0, anc);
  }
  const arope = cyl(0.04, 0.04, 1, 5, rp, 0.88, 1, 3.9);
  arope.frustumCulled = false;

  inter.push({ t: 'anchor', pos: V(0, 0.35, 2.2), label: 'Âncora (cabrestante)' });
  inter.push({ t: 'helm', pos: V(0, 3.40, -4.12), label: 'Leme (Timão)' });

  ship.rotation.order = 'YXZ';

  return {
    ship,
    fl,
    mats,
    sails,
    rigs,
    walk,
    inter,
    wh,
    helm: helmState,
    anc,
    arope,
    cap,
    lad: ladderDims,
    ladders,
    whg: whm.map((o) => G(o, 'h')),
    lanterns
  };
})();

export const ship = shipModel.ship;
export const fl = shipModel.fl;

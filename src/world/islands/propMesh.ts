import * as THREE from 'three';
import { boxCollider, cylCollider, moveCollider, type Collider } from './colliders';

const T = THREE;

/**
 * Monta peças simples (caixas, cilindros, cones...) com cor por vértice e funde tudo numa malha só: uma chamada de
 * desenho por grupo de construções, como nos modelos low poly. Faces planas, sem índice.
 */
export class PropBuilder {
  private pos: number[] = [];
  private col: number[] = [];
  /** Colisores do que foi montado, nas mesmas coordenadas locais (ver `colliders.ts`). */
  readonly colliders: Collider[] = [];
  /** Volumes de interior (dentro de casas, do farol...): lá dentro os olhos se adaptam ao escuro (ver `exposureSystem`). */
  readonly interiors: Collider[] = [];
  private readonly m = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly e = new T.Euler();
  private readonly v = new T.Vector3();
  private readonly s = new T.Vector3(1, 1, 1);
  private readonly c = new T.Color();

  /** Adiciona `g` (descartada depois) na posição/rotação/escala dadas, com a cor `color`. */
  add(g: THREE.BufferGeometry, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): this {
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.set(sx, sy, sz));
    return this.addMatrix(g, this.m, color);
  }

  addMatrix(g: THREE.BufferGeometry, m: THREE.Matrix4, color: number): this {
    const q = g.index ? g.toNonIndexed() : g;
    q.applyMatrix4(m);
    const a = q.attributes.position.array as ArrayLike<number>;
    this.c.setHex(color);
    for (let i = 0; i < a.length; i += 3) {
      this.pos.push(a[i], a[i + 1], a[i + 2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    if (q !== g) q.dispose();
    g.dispose();
    return this;
  }

  /** Adiciona uma geometria que já traz cor por vértice (atributo `color`), deslocada para (x, y, z). */
  addColored(g: THREE.BufferGeometry, x = 0, y = 0, z = 0): this {
    const q = g.index ? g.toNonIndexed() : g;
    const a = q.attributes.position.array as ArrayLike<number>;
    const c = q.attributes.color.array as ArrayLike<number>;
    for (let i = 0; i < a.length; i += 3) {
      this.pos.push(a[i] + x, a[i + 1] + y, a[i + 2] + z);
      this.col.push(c[i], c[i + 1], c[i + 2]);
    }
    if (q !== g) q.dispose();
    g.dispose();
    return this;
  }

  /** Cilindro (ou cone) ligando dois pontos: raio `r1` em a e `r2` em b; `open` sem as tampas (peças emendadas). */
  seg(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r1: number, r2: number, n: number, color: number, open = false): this {
    const d = this.v.set(bx - ax, by - ay, bz - az);
    const L = d.length();
    this.q.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    this.m.compose(new T.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), this.q, this.s.set(1, 1, 1));
    return this.addMatrix(new T.CylinderGeometry(r2, r1, L, n, 1, open), this.m, color);
  }

  /** Posições (x, y, z por vértice, três por triângulo) do que já foi montado. */
  get positions(): readonly number[] {
    return this.pos;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0, rx = 0, rz = 0): this {
    return this.add(new T.BoxGeometry(w, h, d), x, y, z, color, rx, ry, rz);
  }

  cyl(rTop: number, rBot: number, h: number, seg: number, x: number, y: number, z: number, color: number, ry = 0): this {
    return this.add(new T.CylinderGeometry(rTop, rBot, h, seg), x, y, z, color, 0, ry, 0);
  }

  /** Caixa que também bloqueia o jogador e serve de chão no topo. */
  solidBox(w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0): this {
    this.colliders.push(boxCollider(x, z, w, d, ry, y - h / 2, y + h / 2));
    return this.box(w, h, d, x, y, z, color, ry);
  }

  /** Cilindro vertical que também bloqueia o jogador. */
  solidCyl(rTop: number, rBot: number, h: number, seg: number, x: number, y: number, z: number, color: number, ry = 0): this {
    this.colliders.push(cylCollider(x, z, Math.max(rTop, rBot), y - h / 2, y + h / 2));
    return this.cyl(rTop, rBot, h, seg, x, y, z, color, ry);
  }

  /** Só o colisor (caixa), sem malha: para peças cuja forma visível é outra. */
  collideBox(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, slope = 0): this {
    this.colliders.push(boxCollider(x, z, w, d, ry, y - h / 2, y + h / 2, slope));
    return this;
  }

  /** Marca um interior (caixa do piso ao forro), sem malha nem colisão. */
  interior(w: number, d: number, y0: number, y1: number, x: number, z: number, ry = 0): this {
    this.interiors.push(boxCollider(x, z, w, d, ry, y0, y1));
    return this;
  }

  /** Só o colisor (cilindro), sem malha. */
  collideCyl(r: number, y0: number, y1: number, x: number, z: number): this {
    this.colliders.push(cylCollider(x, z, r, y0, y1));
    return this;
  }

  /** Telhado de duas águas: triângulo (largura w, altura rh) extrudado na profundidade d, base em y. */
  roof(w: number, d: number, rh: number, x: number, y: number, z: number, color: number, ry = 0): this {
    const s = new T.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, rh);
    s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return this.add(g, x, y, z, color, 0, ry, 0);
  }

  /** Funde outro construtor já montado em coordenadas locais, posicionado em (x, y, z) e girado ry. */
  group(other: PropBuilder, x: number, y: number, z: number, ry = 0): this {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(other.pos, 3));
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e.set(0, ry, 0)), this.s.set(1, 1, 1));
    g.applyMatrix4(this.m);
    const a = g.attributes.position.array as ArrayLike<number>;
    for (let i = 0; i < a.length; i++) this.pos.push(a[i]);
    for (let i = 0; i < other.col.length; i++) this.col.push(other.col[i]);
    for (const k of other.colliders) this.colliders.push(moveCollider(k, x, y, z, ry));
    for (const k of other.interiors) this.interiors.push(moveCollider(k, x, y, z, ry));
    g.dispose();
    return this;
  }

  /** Funde outro construtor aplicando uma transformação completa (com inclinação); os colisores dele não vêm junto. */
  groupMatrix(other: PropBuilder, m: THREE.Matrix4): this {
    const v = new T.Vector3();
    for (let i = 0; i < other.pos.length; i += 3) {
      v.set(other.pos[i], other.pos[i + 1], other.pos[i + 2]).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
    }
    for (let i = 0; i < other.col.length; i++) this.col.push(other.col[i]);
    return this;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** Geometria fundida (normais planas). */
  build(): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

let sharedMaterial: THREE.MeshStandardMaterial | null = null;

/** Material das construções das ilhas: cor por vértice e faces planas, como o navio. */
export function propMaterial(): THREE.MeshStandardMaterial {
  sharedMaterial ??= new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  return sharedMaterial;
}

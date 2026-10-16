import * as THREE from 'three';
import { boxCollider, cylCollider, type Collider } from './colliders';
import { PropBuilder } from './propMesh';

const T = THREE;

/**
 * Peças montadas para depois serem inclinadas como um todo (ex.: metade de um casco tombada na areia). Os colisores
 * só giram em y, então cada caixa sólida é guardada com a própria transformação e, depois de inclinada, vira uma caixa
 * no chão que cobre a sua projeção, com a faixa de altura que ela ocupa. Tábuas curtas de um convés inclinado viram
 * degraus baixos (dá para andar), tábuas do costado viram paredes.
 */
export class TiltBuilder {
  readonly b = new PropBuilder();
  private readonly boxes: THREE.Matrix4[] = [];
  private readonly posts: { a: THREE.Vector3; c: THREE.Vector3; r: number }[] = [];
  private readonly m = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly e = new T.Euler();

  /** Caixa sólida (malha e colisor). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0): this {
    this.b.box(w, h, d, x, y, z, color, ry, rx, rz);
    this.boxes.push(new T.Matrix4().compose(new T.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), new T.Vector3(w, h, d)));
    return this;
  }

  /** Caixa só de enfeite (sem colisor). */
  deco(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0): this {
    this.b.box(w, h, d, x, y, z, color, ry, rx, rz);
    return this;
  }

  /** Mastro/estaca entre dois pontos; vira colisor se ficar mais em pé que deitado depois de inclinado. */
  post(ax: number, ay: number, az: number, cx: number, cy: number, cz: number, r1: number, r2: number, n: number, color: number): this {
    this.b.seg(ax, ay, az, cx, cy, cz, r1, r2, n, color);
    this.posts.push({ a: new T.Vector3(ax, ay, az), c: new T.Vector3(cx, cy, cz), r: Math.max(r1, r2) });
    return this;
  }

  /** Coloca tudo em `out` com a transformação `m` e devolve os colisores já transformados. */
  place(out: PropBuilder, m: THREE.Matrix4): Collider[] {
    out.groupMatrix(this.b, m);
    const cols: Collider[] = [];
    const c = new T.Vector3();
    const ax = new T.Vector3();
    const az = new T.Vector3();
    const col = new T.Vector3();
    for (const bm of this.boxes) {
      this.m.multiplyMatrices(m, bm);
      // Caixa inclinada vira pedaços de até ~0,6 m, para o topo de cada um seguir a inclinação de perto
      const lx = col.setFromMatrixColumn(this.m, 0).length();
      const lz = col.setFromMatrixColumn(this.m, 2).length();
      const up = col.setFromMatrixColumn(this.m, 1).normalize();
      const tilted = Math.abs(up.y) < 0.995;
      const nx = tilted ? Math.max(1, Math.ceil(lx / 0.6)) : 1;
      const nz = tilted ? Math.max(1, Math.ceil(lz / 0.6)) : 1;
      // Eixo de referência no chão: o eixo local (x ou z) que fica mais deitado
      ax.set(1, 0, 0).transformDirection(this.m);
      az.set(0, 0, 1).transformDirection(this.m);
      const u = Math.hypot(ax.x, ax.z) * lx >= Math.hypot(az.x, az.z) * lz ? ax : az;
      const ul = Math.hypot(u.x, u.z) || 1;
      const ux = u.x / ul;
      const uz = u.z / ul;
      for (let i = 0; i < nx; i++) {
        for (let k = 0; k < nz; k++) {
          const ox = (i + 0.5) / nx - 0.5;
          const oz = (k + 0.5) / nz - 0.5;
          let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (let n = 0; n < 8; n++) {
            c.set(ox + (n & 1 ? 0.5 : -0.5) / nx, n & 2 ? 0.5 : -0.5, oz + (n & 4 ? 0.5 : -0.5) / nz).applyMatrix4(this.m);
            const pu = c.x * ux + c.z * uz;
            const pv = -c.x * uz + c.z * ux;
            u0 = Math.min(u0, pu);
            u1 = Math.max(u1, pu);
            v0 = Math.min(v0, pv);
            v1 = Math.max(v1, pv);
            y0 = Math.min(y0, c.y);
            y1 = Math.max(y1, c.y);
          }
          const cu = (u0 + u1) / 2;
          const cv = (v0 + v1) / 2;
          // Volta ao mundo: centro = cu·u + cv·v, com v = (−uz, ux); `boxCollider` mede w no x local, (cos ry, −sin ry) = u
          cols.push(boxCollider(cu * ux - cv * uz, cu * uz + cv * ux, u1 - u0, v1 - v0, Math.atan2(-uz, ux), y0, y1));
        }
      }
    }
    for (const p of this.posts) {
      const a = p.a.clone().applyMatrix4(m);
      const b = p.c.clone().applyMatrix4(m);
      if (Math.abs(b.y - a.y) < Math.hypot(b.x - a.x, b.z - a.z)) continue;
      cols.push(cylCollider((a.x + b.x) / 2, (a.z + b.z) / 2, p.r, Math.min(a.y, b.y), Math.max(a.y, b.y)));
    }
    return cols;
  }
}

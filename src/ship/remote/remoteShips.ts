import * as THREE from 'three';
import { HULL_HP, NOT_ABOARD, RIG_MAX, type NetState } from '../../net/protocol';
import { INTERP_DELAY, type RemotePlayer } from '../../net/client';
import { waveHeightAt } from '../../world/ocean';
import { SEAS } from '../../core/state';
import { MAST_BREAK, remoteShipTemplate, SAIL_VERTS, writeSails } from './template';
import { makeLabel, relabel } from './label';
import { CHARACTER_LOD, RemoteCharacter } from './remoteCharacter';
import { sinkPose } from '../../combat/sinking';
import { FACTION_STYLE, FLAG_VERTS, writeFlag, writeSailColors } from '../factionStyle';
import type { Faction } from '../../net/faction';

/** Distâncias (m) e limites dos navios dos outros. */
export const REMOTE_LOD = {
  /** Até aqui o navio é desenhado com detalhe (com folga para não piscar na fronteira). */
  detail: 250,
  hysteresis: 15,
  /** No máximo tantos navios detalhados (os mais próximos). */
  maxDetailed: 8,
  /** Nome visível até aqui; some aos poucos nos últimos metros. */
  label: 150,
  labelFade: 40,
};

export type RemoteLod = 'detail' | 'far' | 'hidden';

const LAG = INTERP_DELAY / 1000;
const _cam = new THREE.Vector3();

/** Inclinação das ondas sob o casco (as mesmas contas do navio local, sem a mola). */
function waveTilt(x: number, z: number, hd: number, t: number): { y: number; pitch: number; roll: number } {
  const ch = Math.cos(hd), sh = Math.sin(hd);
  const hw = (lx: number, lz: number) => waveHeightAt(x + lx * ch + lz * sh, z - lx * sh + lz * ch, t);
  const hb = hw(0, 5.2), hs = hw(0, -5.2), hp = hw(-2.2, 0), ht = hw(2.2, 0);
  return { y: hw(0, 0), pitch: -Math.atan2(hb - hs, 10.4), roll: Math.atan2(hp - ht, 4.4) };
}

/** Fração do pano que continua içável com o velame que sobrou: nunca some de vez antes de zerar. */
export const rigSailScale = (rig: number): number => (rig <= 0 ? 0 : 0.35 + 0.65 * Math.min(1, rig / RIG_MAX));

/** Cor da barra de casco: verde cheio, amarelo no meio, vermelho no fim. */
export function hullBarColor(frac: number): number {
  return frac > 0.6 ? 0x4cd964 : frac > 0.3 ? 0xf5c542 : 0xe5484d;
}

/** Com o velame zerado o topo do mastro grande se parte na emenda e tomba sobre a amurada, preso pelo cordame. */
export const mastBroken = (rig: number): boolean => rig <= 0;

/** Pose do topo do mastro: inteiro (identidade) ou tombado de lado em torno da emenda. */
const _qa = new THREE.Quaternion(), _m = new THREE.Matrix4();
export function mastTopMatrix(broken: boolean, out = new THREE.Matrix4()): THREE.Matrix4 {
  if (!broken) return out.identity();
  const pivot = new THREE.Vector3(0, MAST_BREAK.y, MAST_BREAK.z);
  _qa.setFromEuler(new THREE.Euler(0.12, 0.35, -1.25));
  out.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(_m.makeRotationFromQuaternion(_qa)).multiply(_m.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  return out;
}

const barBgMat = new THREE.SpriteMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false, fog: false });

const cableGeo = new THREE.CylinderGeometry(0.04, 0.04, 1, 4, 1, true);
const cableMat = new THREE.MeshLambertMaterial({ color: 0x3a2a1a });

/** Navio de outro jogador: detalhado (peças compartilhadas), simples (2 malhas) ou escondido. */
export class RemoteShip {
  readonly group = new THREE.Group();
  readonly detail = new THREE.Group();
  readonly far: THREE.Mesh;
  readonly sails: THREE.Mesh;
  readonly cable: THREE.Mesh;
  /** Topo do mastro grande: inteiro no lugar, ou tombado quando o velame zera. */
  private readonly mastTop: THREE.Mesh;
  readonly label: THREE.Sprite;
  /** Barra de casco sobre o nome: só aparece com o navio avariado. */
  readonly bar = new THREE.Group();
  private readonly barFill: THREE.Sprite;
  hp = HULL_HP;
  rig = RIG_MAX;
  /** O pirata do jogador, a bordo (filho do navio) ou fora dele (filho da cena). */
  readonly character: RemoteCharacter;
  lod: RemoteLod = 'hidden';
  name: string;
  faction: Faction | null = null;
  private hullMesh: THREE.Mesh | null = null;
  /** Pose suavizada, para a colisão. */
  x = 0;
  z = 0;
  hd = 0;
  v = 0;
  /** Afundando há tanto tempo (s), ou null navegando. */
  sinkT: number | null = null;
  private sailK = -1;
  private mastDown = false;
  private roll = 0;
  private started = false;

  constructor(readonly slot: number, name: string, faction: Faction = 'pirata') {
    this.name = name;
    const t = remoteShipTemplate();
    t.parts.forEach((p, i) => {
      const m = new THREE.Mesh(i === t.hullPart ? t.hullByFaction[faction] : p.geometry, p.material);
      m.matrixAutoUpdate = false;
      m.matrix.copy(p.matrix);
      if (i === t.hullPart) this.hullMesh = m;
      this.detail.add(m);
    });
    this.far = new THREE.Mesh(t.far.geometry, t.far.material);
    // Velas e bandeira numa malha só, com cor por vértice (o lado muda só as cores e o emblema)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAIL_VERTS + FLAG_VERTS) * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((SAIL_VERTS + FLAG_VERTS) * 3), 3));
    this.sails = new THREE.Mesh(g, t.sailMaterial);
    this.cable = new THREE.Mesh(cableGeo, cableMat);
    this.cable.visible = false;
    this.mastTop = new THREE.Mesh(t.mastTop, t.parts[t.hullPart].material);
    this.mastTop.matrixAutoUpdate = false;
    this.detail.add(this.mastTop);
    this.label = makeLabel(name, FACTION_STYLE[faction].label);
    this.character = new RemoteCharacter(name, faction);
    const bg = new THREE.Sprite(barBgMat);
    this.barFill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x4cd964, depthWrite: false, fog: false }));
    this.barFill.center.set(0, 0.5);
    this.barFill.position.x = -0.5;
    bg.renderOrder = 10;
    this.barFill.renderOrder = 11;
    this.bar.add(bg, this.barFill);
    this.bar.visible = false;
    this.setFaction(faction);
    this.group.rotation.order = 'YXZ';
    this.group.add(this.detail, this.far, this.sails, this.cable);
    this.group.visible = false;
    this.label.visible = false;
  }

  setName(name: string): void {
    if (name === this.name) return;
    this.name = name;
    relabel(this.label, name, FACTION_STYLE[this.faction ?? 'pirata'].label);
    this.character.setName(name);
  }

  /** Cores do lado: faixa do casco (geometria da variante), velas e bandeira (vértices), roupa e cor do nome. */
  setFaction(f: Faction): void {
    if (f === this.faction) return;
    const first = this.faction === null;
    this.faction = f;
    const t = remoteShipTemplate();
    if (this.hullMesh) this.hullMesh.geometry = t.hullByFaction[f];
    const g = this.sails.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    writeFlag(pos.array as Float32Array, SAIL_VERTS * 3, f);
    pos.needsUpdate = true;
    const col = g.attributes.color as THREE.BufferAttribute;
    writeSailColors(col.array as Float32Array, SAIL_VERTS, f);
    col.needsUpdate = true;
    this.sailK = -1;
    if (!first) {
      relabel(this.label, this.name, FACTION_STYLE[f].label);
      this.character.setFaction(f);
    }
  }

  /** Casco e velame vindos do servidor: o pano encolhe (e some sem velame) e a barra mostra o casco. */
  setHealth(hp: number, rig: number): void {
    if (hp === this.hp && rig === this.rig) return;
    this.hp = hp;
    this.rig = rig;
    this.sailK = -1;
    const frac = Math.max(0, Math.min(1, hp / HULL_HP));
    this.barFill.scale.set(frac, 1, 1);
    (this.barFill.material as THREE.SpriteMaterial).color.setHex(hullBarColor(frac));
  }

  setLod(lod: RemoteLod): void {
    this.lod = lod;
    this.group.visible = lod !== 'hidden';
    this.detail.visible = lod === 'detail';
    this.far.visible = lod === 'far';
  }

  /** Pose a partir do estado suavizado e das ondas locais (o relógio do mar é o mesmo). */
  apply(s: NetState, dt: number): void {
    const t = SEAS.wt;
    this.x = s.sx;
    this.z = s.sz;
    this.hd = s.hd;
    this.v = s.v;
    let y = s.sy, pitch = s.pitch, roll = s.heel;
    if (this.lod === 'detail') {
      // O estado é de ~120 ms atrás: troca a onda daquele instante pela de agora, no mesmo ponto
      const now = waveTilt(s.sx, s.sz, s.hd, t);
      const then = waveTilt(s.sx, s.sz, s.hd, t - LAG);
      y += now.y - then.y;
      pitch += now.pitch - then.pitch;
      const k = this.started ? Math.min(1, dt * 4) : 1;
      this.roll += (Math.max(-0.15, Math.min(0.15, now.roll)) - this.roll) * k;
      roll += this.roll;
      this.started = true;
    }
    roll = Math.max(-0.45, Math.min(0.45, roll));
    if (this.sinkT !== null) {
      this.sinkT += dt;
      const sk = sinkPose(this.sinkT);
      y += sk.dy;
      roll += sk.roll;
      pitch += sk.pitch;
    }
    this.group.position.set(s.sx, y, s.sz);
    this.group.rotation.set(Math.max(-0.2, Math.min(0.2, pitch)), s.hd, -roll);

    const k = Math.round(s.sail * rigSailScale(this.rig) * 50) / 50;
    this.sails.visible = this.rig > 0;
    const broken = mastBroken(this.rig);
    if (broken !== this.mastDown) {
      this.mastDown = broken;
      mastTopMatrix(broken, this.mastTop.matrix);
    }
    if (k !== this.sailK) {
      this.sailK = k;
      const pos = this.sails.geometry.attributes.position as THREE.BufferAttribute;
      writeSails(pos.array as Float32Array, k);
      pos.needsUpdate = true;
      this.sails.geometry.computeVertexNormals();
      this.sails.geometry.computeBoundingSphere();
    }
    // A bandeira vai na mesma malha: com o pano recolhido, as velas viram uma tira fina na verga

    // Âncora lançada: um cabo da proa até a água
    this.cable.visible = this.lod === 'detail' && s.anchor > 0.5;
    if (this.cable.visible) {
      this.cable.position.set(0, 0.2, 5.2);
      this.cable.scale.set(1, 2.6, 1);
    }

    this.label.position.set(s.sx, y + 12, s.sz);
    this.bar.position.set(s.sx, y + 11.4, s.sz);
  }

  /** Nome pelo tamanho e opacidade da distância; some além de `REMOTE_LOD.label`. */
  updateLabel(dist: number): void {
    const { label, labelFade } = REMOTE_LOD;
    const a = dist >= label ? 0 : Math.min(1, (label - dist) / labelFade);
    this.label.visible = a > 0 && this.group.visible;
    this.bar.visible = this.label.visible && this.hp > 0 && (this.hp < HULL_HP || this.rig < RIG_MAX);
    if (!this.label.visible) return;
    (this.label.material as THREE.SpriteMaterial).opacity = a;
    const h = THREE.MathUtils.clamp(dist * 0.035, 0.8, 4);
    this.label.scale.set(h * 4, h, 1);
    this.bar.scale.set(h * 3, h * 0.3, 1);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.label.removeFromParent();
    this.bar.removeFromParent();
    (this.barFill.material as THREE.SpriteMaterial).dispose();
    this.character.dispose();
    this.sails.geometry.dispose();
    const lm = this.label.material as THREE.SpriteMaterial;
    lm.map?.dispose();
    lm.dispose();
  }
}

/** Os navios de todos os outros jogadores da sala. */
export class RemoteShips {
  readonly ships = new Map<number, RemoteShip>();
  private order: { ship: RemoteShip; d: number }[] = [];
  /** A própria vaga e o próprio navio: quem está como tripulante nele aparece no convés dele. */
  localSlot = -1;
  localShip: THREE.Object3D | null = null;

  constructor(private readonly scene: THREE.Object3D) {}

  /** Rebase do quadro local (as posições vêm da rede a cada quadro; só o que guarda o quadro anterior muda). */
  rebase(dx: number, dz: number): void {
    for (const s of this.ships.values()) s.character.rebase(dx, dz);
  }

  update(
    players: RemotePlayer[],
    camera: THREE.Vector3,
    dt: number,
    renderDistance: number,
    health?: (slot: number) => { hp: number; rig: number; body: number },
  ): void {
    const seen = new Set<number>();
    this.order.length = 0;
    for (const p of players) {
      seen.add(p.slot);
      let ship = this.ships.get(p.slot);
      if (!ship) {
        ship = new RemoteShip(p.slot, p.name, p.faction);
        this.ships.set(p.slot, ship);
        this.scene.add(ship.group, ship.label, ship.bar, ship.character.label, ship.character.bar);
      }
      ship.setName(p.name);
      ship.setFaction(p.faction);
      if (!p.s) {
        ship.setLod('hidden');
        ship.updateLabel(Infinity);
        ship.character.hide();
        continue;
      }
      const d = Math.hypot(p.s.sx - camera.x, p.s.sz - camera.z);
      this.order.push({ ship, d });
    }
    for (const [slot, ship] of this.ships) {
      if (!seen.has(slot)) {
        ship.dispose();
        this.ships.delete(slot);
      }
    }

    this.order.sort((a, b) => a.d - b.d);
    let detailed = 0;
    for (const { ship, d } of this.order) {
      const limit = REMOTE_LOD.detail + (ship.lod === 'detail' ? REMOTE_LOD.hysteresis : -REMOTE_LOD.hysteresis);
      let lod: RemoteLod = 'hidden';
      if (d < limit && detailed < REMOTE_LOD.maxDetailed) {
        lod = 'detail';
        detailed++;
      } else if (d < renderDistance) lod = 'far';
      ship.setLod(lod);
    }
    for (const p of players) {
      const ship = this.ships.get(p.slot);
      if (!ship || !p.s) continue;
      if (health) {
        const h = health(p.slot);
        ship.setHealth(h.hp, h.rig);
        ship.character.setHealth(h.body);
      }
      ship.apply(p.s, dt);
      // A bordo o pirata aparece com o navio detalhado; fora dele, pela própria distância
      const aboard = p.s.aboard !== NOT_ABOARD;
      // Tripulante: no convés do navio de outro (ou no deste jogador)
      const own = p.s.aboard === p.slot;
      const host = !aboard || own ? ship : this.ships.get(p.s.aboard);
      const hostGroup = !aboard || own ? ship.group : p.s.aboard === this.localSlot ? this.localShip : (host?.group ?? null);
      if (!hostGroup) {
        ship.character.hide();
        continue;
      }
      const at = hostGroup.position;
      const dist = aboard ? Math.hypot(at.x - camera.x, at.z - camera.z) : Math.hypot(p.s.px - camera.x, p.s.pz - camera.z);
      const visible = aboard
        ? hostGroup === this.localShip || host?.lod === 'detail'
        : dist < Math.min(CHARACTER_LOD.visible, renderDistance);
      ship.character.update(p.s, dt, hostGroup, this.scene, visible, dist);
    }
    for (const { ship, d } of this.order) ship.updateLabel(d);
  }

  /** Navios visíveis (para a colisão). */
  active(): RemoteShip[] {
    return [...this.ships.values()].filter((s) => s.lod !== 'hidden');
  }

  dispose(): void {
    for (const s of this.ships.values()) s.dispose();
    this.ships.clear();
  }
}

/** Posição da câmera no mundo (a câmera pode estar presa ao navio). */
export function cameraXZ(camera: THREE.Camera): THREE.Vector3 {
  return camera.getWorldPosition(_cam);
}

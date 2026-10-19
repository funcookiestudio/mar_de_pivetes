import * as THREE from 'three';
import { BODY_HP, NOT_ABOARD, type NetState } from '../../net/protocol';
import { createPirate, dressPirate, HIP_Y, PIRATE_HEIGHT, type PirateRig } from './pirateModel';
import { FACTION_STYLE } from '../factionStyle';
import type { Faction } from '../../net/faction';
import { actionOf, advancePhase, poseFor, type Action } from './piratePose';
import { disposeLabel, makeLabel, relabel } from './label';

/** Distâncias (m) do personagem dos outros: até onde aparece e até onde o nome aparece. */
export const CHARACTER_LOD = { visible: 160, label: 60, labelFade: 20 };

/** Suavização (1/s) do giro do corpo para onde o jogador olha e das velocidades estimadas. */
const TURN_RATE = 10;
const SPEED_RATE = 12;

/** Cor da barra de vida do corpo: verde, amarelo, vermelho. */
export const bodyBarColor = (frac: number): number => (frac > 0.6 ? 0x4cd964 : frac > 0.3 ? 0xf5c542 : 0xe5484d);

const barBgMat = new THREE.SpriteMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false, fog: false });

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Personagem de outro jogador: o pirata, animado pelo estado que chega. O navio de quem está a bordo (ou na escada)
 * é o pai dele, e a posição vem nas coordenadas do navio; fora do navio o pai é a cena, e a posição é a do mundo.
 */
export class RemoteCharacter {
  readonly rig: PirateRig;
  readonly label: THREE.Sprite;
  /** Barra de vida do corpo, sobre o nome: só com o corpo ferido. */
  readonly bar = new THREE.Group();
  private readonly barFill: THREE.Sprite;
  hp = BODY_HP;
  action: Action = 'idle';
  /** Velocidades estimadas (m/s): horizontal e vertical, no sistema de coordenadas em que o jogador está. */
  speed = 0;
  climb = 0;
  private phase = 0;
  private yaw = 0;
  private prevX = 0;
  private prevY = 0;
  private prevZ = 0;
  private prevAboard = NOT_ABOARD;
  private prevMode = -1;
  private started = false;

  /** Rebase do quadro local: a posição anterior (no mundo, fora de navio) acompanha, senão a velocidade estimada dispara. */
  rebase(dx: number, dz: number): void {
    if (this.prevAboard === NOT_ABOARD) {
      this.prevX -= dx;
      this.prevZ -= dz;
    }
  }
  private name: string;

  private faction: Faction;

  constructor(name: string, faction: Faction = 'pirata') {
    this.name = name;
    this.faction = faction;
    this.rig = createPirate(faction);
    this.label = makeLabel(name, FACTION_STYLE[faction].label);
    this.label.visible = false;
    this.rig.root.visible = false;
    const bg = new THREE.Sprite(barBgMat);
    this.barFill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x4cd964, depthWrite: false, fog: false }));
    this.barFill.center.set(0, 0.5);
    this.barFill.position.x = -0.5;
    bg.renderOrder = 10;
    this.barFill.renderOrder = 11;
    this.bar.add(bg, this.barFill);
    this.bar.visible = false;
  }

  /** Vida do corpo vinda da sala (0..BODY_HP). */
  setHealth(hp: number): void {
    if (hp === this.hp) return;
    this.hp = hp;
    const frac = Math.max(0, Math.min(1, hp / BODY_HP));
    this.barFill.scale.set(frac, 1, 1);
    (this.barFill.material as THREE.SpriteMaterial).color.setHex(bodyBarColor(frac));
  }

  setName(name: string): void {
    if (name === this.name) return;
    this.name = name;
    relabel(this.label, name, FACTION_STYLE[this.faction].label);
  }

  /** Roupa e cor do nome do lado `f`. */
  setFaction(f: Faction): void {
    if (f === this.faction) return;
    this.faction = f;
    dressPirate(this.rig, f);
    relabel(this.label, this.name, FACTION_STYLE[f].label);
  }

  /**
   * Põe o personagem na pose do estado `s`. `ship` é o navio do jogador (pai de quem está a bordo) e `visible` diz se
   * ele deve aparecer (navio detalhado, se a bordo; perto o bastante, se fora). `dist` é a distância até a câmera.
   */
  update(s: NetState, dt: number, ship: THREE.Object3D, scene: THREE.Object3D, visible: boolean, dist: number): void {
    const { root } = this.rig;
    const aboard = s.aboard !== NOT_ABOARD;
    const parent = aboard ? ship : scene;
    if (root.parent !== parent) parent.add(root);
    root.visible = visible;
    if (aboard) this.label.visible = false;
    if (!visible) {
      this.started = false;
      this.label.visible = false;
      this.bar.visible = false;
      return;
    }

    // Velocidade a partir do deslocamento entre quadros; trocar de navio ou de modo muda a base das coordenadas
    const reset = !this.started || s.aboard !== this.prevAboard || (s.mode & 0x0f) !== (this.prevMode & 0x0f);
    if (reset) {
      this.speed = 0;
      this.climb = 0;
    } else if (dt > 0) {
      const k = Math.min(1, dt * SPEED_RATE);
      this.speed += (Math.hypot(s.px - this.prevX, s.pz - this.prevZ) / dt - this.speed) * k;
      this.climb += ((s.py - this.prevY) / dt - this.climb) * k;
    }
    this.prevX = s.px;
    this.prevY = s.py;
    this.prevZ = s.pz;
    this.prevAboard = s.aboard;
    this.prevMode = s.mode;
    this.started = true;

    this.action = actionOf(s.mode, this.speed);
    this.phase = advancePhase(this.action, this.phase, dt, this.speed, this.climb);
    const pose = poseFor(this.action, this.phase);

    // O pirata olha para +Z; a câmera, para −Z com guinada 0
    const target = s.yaw + Math.PI;
    this.yaw = reset ? target : this.yaw + wrap(target - this.yaw) * Math.min(1, dt * TURN_RATE);
    root.position.set(s.px, s.py, s.pz);
    root.rotation.y = this.yaw;

    const { body, armL, armR, legL, legR } = this.rig;
    body.position.y = HIP_Y + pose.bob;
    body.rotation.x = pose.lean;
    armL.rotation.set(pose.armL, 0, -pose.armOut);
    armR.rotation.set(pose.armR, 0, pose.armOut);
    legL.rotation.set(pose.legL, 0, -pose.legOut);
    legR.rotation.set(pose.legR, 0, pose.legOut);

    // Nome sobre a cabeça de quem está fora do navio (a bordo vale o do navio)
    const { label, labelFade } = CHARACTER_LOD;
    const a = aboard || dist >= label ? 0 : Math.min(1, (label - dist) / labelFade);
    this.label.visible = a > 0;
    if (this.label.visible) {
      (this.label.material as THREE.SpriteMaterial).opacity = a;
      const h = THREE.MathUtils.clamp(dist * 0.035, 0.35, 1.2);
      this.label.scale.set(h * 4, h, 1);
      // Nadando deitado a cabeça fica perto da água; o nome sobe o bastante para não ficar sob ela
      const ly = s.py + (this.action === 'swim' ? 1.5 : PIRATE_HEIGHT + 0.25);
      this.label.position.set(s.px, ly, s.pz);
      this.bar.position.set(s.px, ly - 0.08, s.pz);
      this.bar.scale.set(h * 2.2, h * 0.22, 1);
    }
    this.bar.visible = this.label.visible && this.hp > 0 && this.hp < BODY_HP;
  }

  /** Esconde o pirata e o nome (jogador sem estado ainda). */
  hide(): void {
    this.rig.root.visible = false;
    this.label.visible = false;
    this.bar.visible = false;
    this.started = false;
  }

  dispose(): void {
    this.rig.root.removeFromParent();
    disposeLabel(this.label);
    this.bar.removeFromParent();
    (this.barFill.material as THREE.SpriteMaterial).dispose();
  }
}

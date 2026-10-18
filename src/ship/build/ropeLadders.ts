import * as THREE from 'three';
import type { LadderObject } from '../shipTypes';
import { SegmentBatch } from './segmentBatch';
import { ladderState } from '../../core/state';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';
import type { buildStern } from './stern';
import type { buildHelmStation } from './helmStation';
import type { buildSails } from './sails';
import type { buildRigging } from './rigging';

/** Escadas de cordas nas laterais. */
export function buildRopeLadders(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs> & ReturnType<typeof buildStern> & ReturnType<typeof buildHelmStation> & ReturnType<typeof buildSails> & ReturnType<typeof buildRigging>) {
  const { L, S, V, W, box, iron, rp, setR, ship, wood } = c;

  /* Escadas de cordas nas laterais (z=2.1) */
  const cz = (z: number) => Math.max(-5.99, Math.min(5.99, z));
  const LZ = 2.1, ladderDims = { top: L(S, LZ) + 0.05, bot: -1.05, d: 0 };
  const ladders: LadderObject[] = [];

  /** A amurada estreita rumo à proa: cada corda desce rente à amurada na sua própria altura do casco (z). */
  const railX = (z: number) => L(W, z);
  // Ângulo da amurada no plano (para o suporte e os degraus acompanharem o costado, sem ficar tortos)
  const railAng = Math.atan2(railX(LZ + 0.35) - railX(LZ - 0.35), 0.7);

  // Cordas e degraus das duas escadas, que balançam todo quadro: uma chamada de desenho para todas as cordas e outra
  // para todos os degraus (eram ~60 malhas, cada uma com sombra)
  const nR = 10;
  const ropeBatch = new SegmentBatch(new THREE.CylinderGeometry(1, 1, 1, 4), rp, 2 * 2 * nR, ship);
  const rungBatch = new SegmentBatch(new THREE.BoxGeometry(0.07, 0.07, 0.6), wood, 2 * (nR + 1), ship);

  for (const s of [1, -1]) {
    const xRail = s * railX(LZ);
    // Suporte de ferro sobre a amurada, alinhado com ela
    box(0.16, 0.1, 0.72, iron, xRail, ladderDims.top - 0.02, LZ).rotation.y = s * railAng;
    const zOffsets = [LZ - 0.24, LZ + 0.24];
    const ropeSegs = zOffsets.map((zz) => {
      const segs: any[] = [];
      for (let k = 0; k < nR; k++) segs.push(ropeBatch.alloc(0.032, 1, 0.032));
      return { zz, segs };
    });
    const rungs: any[] = [];
    for (let k = 0; k <= nR; k++) rungs.push(rungBatch.alloc());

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
        const x = this.side * (railX(zz) + 0.08) + inf * (this.swingX + this.waveX);
        const z = zz + inf * (this.swingZ + this.waveZ);
        return V(x, y, z);
      },
      upd(dt: number, tt: number, roll: number, pitch: number, svx: number, svz: number, wx: number, wz: number) {
        // Segue a ordem da escada (baixa e sobe junto com a âncora, ou pelo menu de ordens)
        const targetUnroll = Math.max(0, Math.min(1, ladderState.d));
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
            // Degrau de uma corda à outra
            rung.rotation.set(0, Math.atan2(p2.x - p1.x, p2.z - p1.z), 0);
            rung.scale.set(1, 1, 1);
          } else {
            const rollIndex = k - uVal * this.nR;
            const rollAngle = rollIndex * 0.85;
            const rollRad = 0.06 + rollIndex * 0.01;
            // Enrolada sobre a amurada: um rolo alinhado com ela
            const rx = this.xRail + this.side * (0.04 + Math.cos(rollAngle) * rollRad * 0.5);
            const ry = this.topY + 0.08 + Math.sin(rollAngle) * rollRad * 0.5;
            const rz = LZ + (k % 2 === 0 ? 0.03 : -0.03);
            rung.position.set(rx, ry, rz);
            rung.rotation.set(0, this.side * railAng, rollAngle);
            rung.scale.set(0.8, 0.8, 0.8);
          }
        }
        ropeBatch.flush();
        rungBatch.flush();
      }
    };
    ladders.push(ladderObj);
  }

  return { cz, ladderDims, ladders };
}

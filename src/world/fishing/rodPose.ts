import * as THREE from 'three';
import { clamp } from '../../core/math';
import { cam } from '../../core/renderer';
import { waveHeightAt, getWaveDisplacement } from '../ocean';
import { swim } from '../fish';
import type { FishingSystem } from './FishingSystem';
import { PI } from './materials';
import { type FrameCtx } from './states';

/** Pose da câmera, boia, curvatura da vara e linha, a cada quadro. */
export function updateRodPose(sys: FishingSystem, c: FrameCtx): void {
  const { dt, t, S, ld } = c;
  cam.updateMatrixWorld(true);

  if (sys.state === 'cast') {
    const u = Math.min(1, sys.castTimer / sys.castDuration);
    sys.bp.lerpVectors(sys.from, sys.to, u);
    const targetWaterY = waveHeightAt(sys.to.x, sys.to.z) - 0.025;
    sys.bp.y = THREE.MathUtils.lerp(sys.from.y, targetWaterY, u) + 4 * u * (1 - u) * (1.8 + sys.castDist * 0.18);
  } else if (sys.state === 'wait' || sys.state === 'approach' || sys.state === 'bite' || sys.state === 'bite_pause' || sys.state === 'suspicious' || sys.state === 'escape') {
    const disp = getWaveDisplacement(sys.to.x, sys.to.z);
    const floatX = sys.to.x + disp.x * 0.45;
    const floatZ = sys.to.z + disp.z * 0.45;
    let floatY = waveHeightAt(floatX, floatZ) - 0.025; // 50% submergida na linha d'água

    if (sys.state === 'bite') {
      floatY -= 0.16;
    } else if (sys.state === 'bite_pause') {
      floatY -= 0.06 + Math.sin(t * 14) * 0.015;
    } else if (sys.state === 'approach') {
      floatY += Math.sin(t * 6) * 0.01;
    }

    sys.bp.set(floatX, floatY, floatZ);
  } else if (sys.state === 'reel') {
    const fishY = (sys.fish && sys.fish.jumpY) ? sys.fish.jumpY : 0;
    const disp = getWaveDisplacement(sys.fishPos.x, sys.fishPos.z);
    const floatX = sys.fishPos.x + disp.x * 0.35;
    const floatZ = sys.fishPos.z + disp.z * 0.35;
    const floatY = waveHeightAt(floatX, floatZ) - 0.025 + fishY;
    sys.bp.set(floatX, floatY, floatZ);
  } else if (sys.state === 'catch') {
    cam.getWorldPosition(sys.camWorldPos);
    cam.getWorldDirection(sys.castDir);

    const weightDrop = 0.12 * Math.min(2.0, Math.sqrt(ld));
    sys.V.set(
      sys.camWorldPos.x + sys.castDir.x * 1.35 - sys.castDir.z * 0.05,
      sys.camWorldPos.y + sys.castDir.y * 1.35 + 0.10 - weightDrop,
      sys.camWorldPos.z + sys.castDir.z * 1.35 + sys.castDir.x * 0.05
    );

    const liftDur = 1.0;
    const u = Math.min(1, sys.showTime / liftDur);
    const ease = u * (2 - u);

    sys.bp.lerpVectors(sys.catchFrom || sys.bp, sys.V, ease);
    const arcHeight = 1.8 * Math.sin(u * Math.PI);
    sys.bp.y += arcHeight;
  } else {
    if (sys.tip) sys.tip.getWorldPosition(sys.V);
    sys.bp.set(sys.V.x, sys.V.y - 0.55, sys.V.z);
  }

  sys.bob.position.copy(sys.bp);

  const inWater = (
    sys.state === 'wait' ||
    sys.state === 'approach' ||
    sys.state === 'bite' ||
    sys.state === 'bite_pause' ||
    sys.state === 'suspicious' ||
    sys.state === 'escape' ||
    sys.state === 'reel'
  );

  if (inWater) {
    const sampleDist = 0.35;
    const bx = sys.bp.x;
    const bz = sys.bp.z;
    const h0 = waveHeightAt(bx, bz);
    const hFwd = waveHeightAt(bx, bz + sampleDist);
    const hRight = waveHeightAt(bx + sampleDist, bz);

    const targetPitch = Math.atan2(hFwd - h0, sampleDist);
    const targetRoll = -Math.atan2(hRight - h0, sampleDist);

    const kTilt = Math.min(1, dt * 10);
    sys.bobPitch += (targetPitch - sys.bobPitch) * kTilt;
    sys.bobRoll += (targetRoll - sys.bobRoll) * kTilt;

    sys.bob.rotation.set(sys.bobPitch, 0, sys.bobRoll, 'ZXY');
  } else {
    sys.bobPitch += (0 - sys.bobPitch) * Math.min(1, dt * 6);
    sys.bobRoll += (0 - sys.bobRoll) * Math.min(1, dt * 6);
    sys.bob.rotation.set(sys.bobPitch, 0, sys.bobRoll);
  }

  sys.localFishPos.copy(sys.bp);
  cam.worldToLocal(sys.localFishPos);

  if (sys.state === 'reel') {
    const fishRelAngle = Math.atan2(sys.localFishPos.x, -sys.localFishPos.z);
    const pullRatio = Math.max(0.35, Math.min(1, sys.tension * 1.2));
    const targetLateral = clamp(fishRelAngle * pullRatio, -0.65, 0.65);
    sys.lateral += (targetLateral - sys.lateral) * Math.min(1, dt * 7);
  } else {
    sys.lateral += (0 - sys.lateral) * Math.min(1, dt * 4);
  }
  sys.shake = 0;

  const kb = 1.15 - 0.08 * sys.currentRodIdx;
  let tb = 0, ta = S.r ? 0.62 : 0.52;

  if (sys.state === 'charge') {
    tb = -sys.power * 0.55;
    ta = (S.r ? 0.62 : 0.52) + sys.power * 0.55;
  } else if (sys.state === 'reel') {
    tb = 0.15 + sys.tension * 0.85 * kb * (0.6 + 0.7 * Math.min(1.5, Math.sqrt(ld)));
    ta = S.r ? 0.78 : 0.70;
  } else if (sys.state === 'bite') {
    tb = 0.10;
  } else if (sys.state === 'approach' || sys.state === 'bite_pause' || sys.state === 'suspicious') {
    tb = 0.02;
  } else if (sys.state === 'escape') {
    tb = 0.06;
  } else if (sys.state === 'cast' && sys.castTimer < 0.3) {
    ta = S.r ? 0.28 : 0.24;
  } else if (sys.state === 'catch') {
    const ldCatch = Math.min(2.0, Math.sqrt(ld));
    tb = 0.12 + 0.50 * kb * ldCatch;
    ta = (S.r ? 1.18 : 1.08) - 0.08 * ldCatch;
  }

  sys.flick = Math.max(0, sys.flick - dt * 2.2);
  tb += sys.flick * 0.9;

  const stiffness = 14 + sys.currentRodIdx * 10;
  const damping = 1.8 + sys.currentRodIdx * 0.6;

  const acceleration = stiffness * (tb - sys.bend) - damping * sys.bendVelocity;
  sys.bendVelocity += acceleration * dt;
  sys.bend += sys.bendVelocity * dt;

  sys.rodAngle += (ta - sys.rodAngle) * Math.min(1, dt * (sys.state === 'cast' ? 16 : 7));

  sys.segs.forEach(j => {
    j.rotation.x = -(sys.bend * 1.17 + 0.15) * j.userData.w;
    if (j.userData.z0 === undefined) j.userData.z0 = j.rotation.z;
    j.rotation.z = j.userData.z0 - sys.lateral * (0.35 + sys.tension) * 0.8 * j.userData.w;
  });

  if (sys.rod) {
    sys.rod.rotation.set(
      sys.rodAngle - PI / 2,
      Math.max(-0.6, Math.min(0.6, 0.1 + (sys.lag - sys.yaw) * 0.9 - sys.lateral * (0.1 + 0.25 * sys.tension))),
      0
    );
    sys.rod.position.y = S.r ? -0.14 : -0.22;
  }

  if (sys.stickActive) {
    // Analógico da briga: a vara segue o polegar (empurrar para baixo puxa a vara para o corpo).
    sys.mx += (sys.stickX - sys.mx) * Math.min(1, dt * 10.0);
    sys.my += (sys.stickY - sys.my) * Math.min(1, dt * 10.0);
  } else {
    sys.mx += (0 - sys.mx) * Math.min(1, dt * 1.8);
    sys.my += (0 - sys.my) * Math.min(1, dt * 1.8);
  }

  sys.E.set(sys.bp.x, sys.bp.y + 0.07, sys.bp.z);
  sys.setLine(
    sys.state === 'reel' ? (1 - sys.tension) * 0.8 :
    sys.state === 'catch' ? Math.max(0.01, 0.04 / (1 + 2.5 * ld)) :
    (sys.state === 'wait' || sys.state === 'approach' || sys.state === 'bite' || sys.state === 'bite_pause' || sys.state === 'suspicious' || sys.state === 'escape') ? 0.5 : 0.1
  );

  if (sys.showObj) {
    sys.animProg += dt;
    const o = sys.showObj.userData.o;
    const k = Math.min(1, sys.animProg * 4);
    const scScale = sys.showObj.userData.s * k * (2 - k);

    const isCatch = sys.state === 'catch';
    const inWater = sys.state === 'approach' || sys.state === 'bite' || sys.state === 'bite_pause' || sys.state === 'suspicious' || sys.state === 'reel' || sys.state === 'escape';
    const weightHangOffset = 0.12 * Math.min(2.0, Math.sqrt(ld));

    if (sys.hang && sys.state !== 'approach' && sys.state !== 'suspicious' && sys.state !== 'bite_pause' && sys.state !== 'escape') {
      sys.hang.position.set(0, inWater ? -0.65 : (-0.32 - weightHangOffset), 0);
    }

    sys.hangVert += ((isCatch ? 1 : 0) - sys.hangVert) * Math.min(1, dt * 5);
    sys.showObj.scale.setScalar(scScale);

    sys.showObj.position.x = -o.S.L * scScale * 0.48;
    sys.showObj.visible = true;
    if (sys.hk) sys.hk.rotation.z = sys.hangVert * PI / 2;

    const isRunning = sys.fish && sys.fish.ph === 2;
    const thrashRoll = (inWater && isRunning) ? Math.sin(sys.animProg * 14) * 0.15 * (sys.fish ? sys.fish.sta : 1) : 0;

    if (sys.hang) {
      sys.hang.rotation.set(
        0,
        sys.fishYaw * (1 - sys.hangVert) + sys.hangVert * 0.4,
        thrashRoll * (1 - sys.hangVert)
      );
    }

    if (inWater) {
      if (sys.state === 'escape') {
        swim(o, sys.animProg * 7.5, 3.6, 1.8, 0);
      } else if (sys.state === 'approach') {
        swim(o, sys.animProg * 2.4, 0.95, 0.55, 0.12);
      } else if (sys.state === 'suspicious') {
        swim(o, sys.animProg * 1.5, 0.65, 0.40, 0.08);
      } else if (sys.state === 'bite' || sys.state === 'bite_pause') {
        swim(o, sys.animProg * 5.0, 2.0, 1.0, 0);
      } else if (isRunning) {
        const fightSpeed = (1.4 + 0.6 * (sys.fish ? sys.fish.str : 1)) * (0.6 + 0.4 * (sys.fish ? sys.fish.sta : 1));
        const fightAmp = 1.3 * (0.5 + 0.5 * (sys.fish ? sys.fish.sta : 1));
        const fightTurn = sys.fish && sys.fish.fd ? sys.fish.fd * 0.8 : 0;
        swim(o, sys.animProg * 3.6, fightSpeed, fightAmp, fightTurn);
      } else {
        const tiredSpeed = 0.9 * (0.4 + 0.6 * (sys.fish ? sys.fish.sta : 0.5));
        const tiredAmp = 0.6 * (0.4 + 0.6 * (sys.fish ? sys.fish.sta : 0.5));
        swim(o, sys.animProg * 2.2, tiredSpeed, tiredAmp, Math.sin(sys.animProg * 0.5) * 0.2);
      }
    } else if (isCatch) {
      const burst = Math.pow(Math.max(0, Math.sin(sys.showTime * 2.0)), 3.0);
      const twitchFreq = 7.0 + burst * 15.0;
      const twitchAmp = 0.08 + burst * 0.45;
      const decay = Math.max(0, 1.0 - sys.showTime * 0.08);

      const twitch = Math.sin(sys.showTime * twitchFreq) * twitchAmp * decay;

      if (o.pv) {
        o.pv.forEach((p: THREE.Object3D, i: number) => {
          const segRatio = i / (o.pv.length || 1);
          p.rotation.y = twitch * segRatio;
        });
      }
      if (o.tl) o.tl.rotation.y = twitch * 1.8;
      if (o.rip) {
        o.rip.forEach(([m]: [THREE.Mesh, number]) => { m.rotation.x = Math.abs(twitch) * 0.3; });
      }
      if (o.pf) {
        o.pf.forEach(([h, s]: [THREE.Object3D, number]) => {
          h.rotation.x = s * (PI / 2 + 0.25 + Math.abs(twitch) * 0.5);
        });
      }
      if (o.jv) o.jv.rotation.z = -0.08 + twitch * 0.3;
    } else {
      if (o.pv) o.pv.forEach((p: THREE.Object3D) => { p.rotation.y = 0; });
      if (o.tl) o.tl.rotation.y = 0;
      if (o.rip) o.rip.forEach(([m]: [THREE.Mesh, number]) => { m.rotation.x = 0; });
      if (o.pf) o.pf.forEach(([h, s]: [THREE.Object3D, number]) => { h.rotation.x = s * (PI / 2 + 0.25); });
      if (o.jv) o.jv.rotation.z = -0.1;
    }
  }

}

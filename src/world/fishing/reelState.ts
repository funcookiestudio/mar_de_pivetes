import { clamp, wrapA } from '../../core/math';
import { cam } from '../../core/renderer';
import { spawnSplash, spawnRipple, spawnLineWake } from '../weather';
import { Audio } from '../../core/audio';
import type { FishingSystem } from './FishingSystem';
import { rnd } from './materials';
import { CAP, POLE, resistDirection } from './rods';
import { VIBE } from './haptics';
import { type FrameCtx } from './states';

/** Luta e recolhimento do peixe. */
export function updateReel(sys: FishingSystem, c: FrameCtx): void {
  const { dt, t, S } = c;
  cam.getWorldPosition(sys.camWorldPos);
  cam.getWorldDirection(sys.castDir);
  sys.castDir.y = 0;
  sys.castDir.normalize();

  const targetBoatX = sys.camWorldPos.x + sys.castDir.x * 2.2;
  const targetBoatZ = sys.camWorldPos.z + sys.castDir.z * 2.2;
  const dx = sys.fishPos.x - targetBoatX;
  const dz = sys.fishPos.z - targetBoatZ;
  const dist = Math.hypot(dx, dz) || 0.001;
  const dirToFishX = dx / dist;
  const dirToFishZ = dz / dist;
  const perpX = -dirToFishZ;
  const perpZ = dirToFishX;

  const f = sys.fish;
  const isRunning = f && f.ph === 2;
  let ldLocal = 0;
  if (f) {
    const oldX = sys.fishPos.x, oldZ = sys.fishPos.z;

    // Resistir é puxar a vara (analógico da briga ou mouse) para o lado contrário da arrancada; quando o peixe
    // foge em linha reta (para longe, "para cima" na tela) puxa-se para baixo, para o corpo.
    const [rx, ry] = resistDirection(f.fd);
    const rodCounter = Math.max(0, (sys.mx * rx + sys.my * ry) * 2.2);

    sys.counterControl = isRunning ? (sys.hold ? 0 : Math.min(1.0, rodCounter)) : 0;

    if (f.ph === undefined) {
      f.ph = 0;
      f.tm = 0.9 + Math.random() * 1.1;
      f.sta = 1;
      f.fd = 0;
    }

    if (f.ph === 0) {
      f.tm -= dt;
      f.sta = Math.min(1, f.sta + dt * 0.025);
      if (f.tm <= 0) {
        if (f.sta > 0.12) {
          const r = Math.random();
          f.fd = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
          f.ph = 1;
          f.tm = 0.7;
        } else f.tm = 1;
      }
    } else if (f.ph === 1) {
      f.tm -= dt;
      if (f.tm <= 0) {
        f.ph = 2;
        sys.haptics.event(VIBE.run, t);
        f.tm = (1.6 + Math.random() * 1.6) * (0.5 + 0.5 * f.sta) * (1 + 0.12 * f.t);
      }
    } else {
      f.tm -= dt;
      if (sys.counterControl > 0.25) {
        f.sta = Math.max(0, f.sta - dt * (0.60 + 0.40 * sys.counterControl) / (1 + 0.15 * f.t));
      } else {
        f.sta = Math.max(0, f.sta - dt * 0.12 / (1 + 0.15 * f.t));
      }
      if (f.tm <= 0 || f.sta <= 0.05) {
        f.ph = 0;
        f.tm = (0.9 + Math.random() * 1.6) * (0.5 + f.sta);
      }
    }

    ldLocal = f.w / CAP[sys.currentRodIdx];
    const sq = Math.sqrt(ldLocal);

    if (isRunning) {
      let escX = dirToFishX;
      let escZ = dirToFishZ;
      if (f.fd === -1) {
        escX = -perpX * 0.88 + dirToFishX * 0.42;
        escZ = -perpZ * 0.88 + dirToFishZ * 0.42;
      } else if (f.fd === 1) {
        escX = perpX * 0.88 + dirToFishX * 0.42;
        escZ = perpZ * 0.88 + dirToFishZ * 0.42;
      }
      const el = Math.hypot(escX, escZ) || 1;
      escX /= el; escZ /= el;

      const fishSpeed = (3.2 + 2.0 * f.str) * (0.45 + 0.55 * f.sta);

      const counterEff = clamp(sys.counterControl, 0, 1);
      const outwardFactor = Math.max(0.06, 1.0 - 0.92 * counterEff);
      const lateralFactor = Math.max(0.18, 1.0 - 0.60 * counterEff);

      const radialSpeed = (escX * dirToFishX + escZ * dirToFishZ) * fishSpeed * outwardFactor;
      const tangSpeed = (escX * perpX + escZ * perpZ) * fishSpeed * lateralFactor;

      const effVx = (dirToFishX * radialSpeed + perpX * tangSpeed);
      const effVz = (dirToFishZ * radialSpeed + perpZ * tangSpeed);

      sys.fishPos.x += effVx * dt;
      sys.fishPos.z += effVz * dt;

      const isPelagic = (f.k === 0 || f.k === 1 || f.k === 14);
      if (isPelagic && f.sta > 0.3) {
        if (f.jumpVy === undefined) { f.jumpVy = 0; f.jumpY = 0; f.jumpT = rnd(2, 6); }
        f.jumpT -= dt;
        if (f.jumpT <= 0 && f.jumpY <= 0) {
          f.jumpVy = rnd(3.5, 5.0);
          f.jumpT = rnd(4, 10);
          spawnSplash(sys.fishPos.x, sys.fishPos.z, 12, 1.0);
          spawnRipple(sys.fishPos.x, sys.fishPos.z, 1.4);
          sys.playSfx('splash', { k: 1.5 });
        }
      }

      if (f.jumpVy !== undefined && (f.jumpY > 0 || f.jumpVy > 0)) {
        f.jumpVy -= 9.8 * dt;
        f.jumpY += f.jumpVy * dt;
        if (f.jumpY <= 0) {
          f.jumpY = 0; f.jumpVy = 0;
          sys.haptics.event(VIBE.jump, t);
          spawnSplash(sys.fishPos.x, sys.fishPos.z, 12, 0.8);
          spawnRipple(sys.fishPos.x, sys.fishPos.z, 1.2);
          sys.playSfx('splash');
        }
      }

      const escYaw = Math.atan2(-effVz, effVx);
      sys.fishYaw += wrapA(escYaw - sys.fishYaw) * Math.min(1, dt * 8);

      const fishPullForce = (0.50 + 0.35 * f.str) * (0.40 + 0.60 * f.sta) * Math.min(1.6, 0.7 + 0.5 * sq);
      if (sys.hold) {
        const targetTension = clamp(0.60 + 0.35 * fishPullForce + 0.15 * Math.max(0, ldLocal - 1), 0.78, 1.0);
        sys.tension += (targetTension - sys.tension) * Math.min(1, dt * 2.8);

        if (ldLocal > 1.25 && f.sta > 0.45 && sys.tension > 0.94) {
          sys.snap += dt * 3.5;
        }
      } else {
        const targetTension = sys.counterControl > 0.3
          ? clamp(0.35 + 0.12 * sq, 0.25, 0.52)
          : clamp(0.48 + 0.14 * sq, 0.35, 0.65);
        sys.tension += (targetTension - sys.tension) * Math.min(1, dt * 3.5);
      }
    } else {
      if (sys.hold && sys.tension < 0.85) {
        // Peixe descansado ainda vem (antes 0,3 da velocidade, ~1 m/s: parecia que nada acontecia).
        const pullSpeed = (3.8 / (1 + 0.35 * Math.min(1.5, sq))) * (0.5 + 0.5 * (1 - f.sta));
        sys.fishPos.x -= dirToFishX * pullSpeed * dt;
        sys.fishPos.z -= dirToFishZ * pullSpeed * dt;

        const pullYaw = Math.atan2(dirToFishZ, -dirToFishX);
        sys.fishYaw += wrapA(pullYaw - sys.fishYaw) * Math.min(1, dt * 6);

        const targetTension = clamp(0.30 + 0.18 * Math.min(1.5, sq), 0.25, 0.55);
        sys.tension += (targetTension - sys.tension) * Math.min(1, dt * 4.0);
      } else {
        sys.tension += (0.02 - sys.tension) * Math.min(1, dt * 3.5);

        const idleSpeed = 0.5 + 0.5 * (f ? f.sta : 0.5);
        const driftAngle = Math.sin(sys.animProg * 0.4 + (f ? f.s : 0)) * 0.6;
        const vx = Math.cos(sys.fishYaw + driftAngle) * idleSpeed;
        const vz = -Math.sin(sys.fishYaw + driftAngle) * idleSpeed;

        sys.fishPos.x += vx * dt;
        sys.fishPos.z += vz * dt;

        const idleYaw = Math.atan2(-vz, vx);
        sys.fishYaw += wrapA(idleYaw - sys.fishYaw) * Math.min(1, dt * 2.5);
      }
    }

    const vx = (sys.fishPos.x - oldX) / dt;
    const vz = (sys.fishPos.z - oldZ) / dt;
    const speed = Math.hypot(vx, vz);
    if (speed > 1.2 && (!f.jumpY || f.jumpY <= 0)) {
      spawnLineWake(sys.bp.x, sys.bp.z, vx, vz);
    }
  } else {
    sys.counterControl = 0;
    if (sys.hold) {
      // Linha fixa é curta: recolhe devagar, para um toque rápido só aproximar a isca em vez de tirá-la da água.
      const emptySpeed = S.r ? 6.5 : POLE.emptySpeed;
      sys.fishPos.x -= dirToFishX * emptySpeed * dt;
      sys.fishPos.z -= dirToFishZ * emptySpeed * dt;
      sys.tension += (0.18 - sys.tension) * Math.min(1, dt * 5);
    } else {
      // Soltou no meio do caminho: a isca fica ali e os peixes voltam a vir.
      sys.resumeWaiting();
      return;
    }
  }

  // Vara sem molinete: a linha não estica além do lançamento + folga. O peixe fica preso nesse raio e a linha
  // estica (arrebenta se o jogador segurar com força); antes ele "fugia" levando linha que essa vara não tem.
  let currentDist = Math.hypot(sys.fishPos.x - targetBoatX, sys.fishPos.z - targetBoatZ);
  const poleMax = Math.max(POLE.reachMin, sys.castDist - POLE.tip) + POLE.slack;
  if (!S.r && f && currentDist > poleMax) {
    const k = poleMax / currentDist;
    sys.fishPos.x = targetBoatX + (sys.fishPos.x - targetBoatX) * k;
    sys.fishPos.z = targetBoatZ + (sys.fishPos.z - targetBoatZ) * k;
    currentDist = poleMax;
    sys.tension += (0.95 - sys.tension) * Math.min(1, dt * 6);
  }

  sys.progress = clamp(1 - (currentDist - 2.2) / Math.max(1, sys.castDist - 2.2), 0, 1);

  const overload = Math.max(0, ldLocal - 1);
  const snapThreshold = Math.max(0.70, 0.85 - 0.08 * overload);
  if (sys.tension > snapThreshold && sys.hold) {
    sys.snap += dt * (0.45 + overload * 0.8);
  } else {
    sys.snap = Math.max(0, sys.snap - dt * 2.5);
  }

  if (sys.hold && sys.crank && S.r && sys.currentRodIdx > 3) {
    const d = dt * 14;
    sys.crank.rotation.x += d;
    if (sys.spool !== sys.crank && sys.spool) sys.spool.rotation.x += d;

    const cps = Math.min(90, 8 + (1 + ldLocal) * 8);
    Audio.reelSpeed(cps);
  } else {
    Audio.reelSpeed(0);
  }

  // Vibração contínua: arrancada, linha quase arrebentando e cliques do recolher.
  sys.haptics.reel(t, {
    running: !!isRunning,
    holding: !!sys.hold,
    hooked: !!f,
    force: f ? clamp(0.35 + 0.65 * f.sta, 0, 1) : 0,
    tension: sys.tension,
  });

  const landDist = S.r ? 2.3 : f ? POLE.land : POLE.emptyLand;
  if (sys.snap > 1.1) {
    sys.lose();
  } else if (currentDist <= landDist) {
    if (!f || f.sta <= 0.22) {
      sys.finish();
    } else {
      f.ph = 2;
      f.tm = 1.4 + Math.random() * 1.2;
      f.fd = Math.random() < 0.5 ? -1 : 1;
    }
  } else if (S.r && currentDist > 48) {
    // Só com molinete o peixe pode levar a linha toda embora.
    sys.escape();
  }
}

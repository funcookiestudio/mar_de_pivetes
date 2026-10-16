import { spawnSplash, spawnRipple, spawnLineWake } from '../weather';
import { Audio } from '../../core/audio';
import type { FishingSystem } from './FishingSystem';
import { GAME, BACKPACK_SIZE } from '../../core/state';
import { rnd } from './materials';
import { VIBE } from './haptics';
import { type RodDef } from './rods';

export interface FrameCtx {
  dt: number;
  /** Relógio em segundos. */
  t: number;
  S: RodDef;
  ld: number;
  k5: number;
}

/** Pronta: aguarda o jogador iniciar a carga do arremesso. */
export function updateIdle(sys: FishingSystem, c: FrameCtx): void {
  if (sys.pressed && sys.equipped) {
    sys.pressed = 0;
    if (GAME.backpack.length >= BACKPACK_SIZE) sys.say('⚠️ Mochila cheia: o peixe pescado não terá onde ficar.', 2.5);
    sys.state = 'charge';
    sys.power = 0;
    sys.pdir = 1;
  }
}

/** Carregando a força do arremesso. */
export function updateCharge(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.power += sys.pdir * dt * 0.9;
  if (sys.power > 1) { sys.power = 1; sys.pdir = -1; }
  if (sys.power < 0) { sys.power = 0; sys.pdir = 1; }
  if (!sys.hold) sys.cast();
}

/** Linha no ar até cair na água. */
export function updateCast(sys: FishingSystem, c: FrameCtx): void {
  const { dt, t, S } = c;
  sys.castTimer += dt;

  if (sys.currentRodIdx > 3) {
    if (!sys.lastCastSfx || t - sys.lastCastSfx > 1.0) {
      sys.playSfx('cast_whistle');
      sys.lastCastSfx = t;
    }

    const u = Math.min(1, sys.castTimer / sys.castDuration);
    const cps = Math.min(90, 10 + (1 - u) * 80);
    Audio.reelSpeed(cps);
  }

  if (sys.crank && S.r) {
    const rotSpeed = 15 + sys.castDist * 0.4;
    sys.crank.rotation.x -= dt * rotSpeed;
    if (sys.spool !== sys.crank && sys.spool) sys.spool.rotation.x -= dt * rotSpeed;
  }

  if (sys.castTimer >= sys.castDuration) {
    Audio.reelStop(false);
    sys.playSfx('splash', { k: Math.min(1.7, 0.5 + sys.power * 1.2) });
    sys.haptics.event(VIBE.land, c.t);
    spawnSplash(sys.bp.x, sys.bp.z, 12, 1.0);
    spawnRipple(sys.bp.x, sys.bp.z, 1.0);
    sys.detach();
    sys.fish = null;
    sys.state = 'wait';
    sys.timer = rnd(3.5, 6.5);
  }
}

/** Isca na água esperando um peixe aparecer. */
export function updateWait(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.timer -= dt;
  sys.preHeld = false;

  if (sys.hang) sys.hang.position.set(0, -0.65, 0);

  if (sys.pressed) {
    sys.pressed = 0;
    sys.startReel(null);
  } else if (sys.timer <= 0) {
    sys.fish = sys.pickFish();
    sys.totalAttempts = Math.floor(rnd(2, 4.99));
    sys.attemptCount = 0;
    sys.burstBites = Math.floor(rnd(1, 3.99));
    sys.currentBurstBite = 0;
    sys.attach(sys.fish);
    sys.state = 'approach';
    sys.approachDuration = rnd(3.2, 4.8);
    sys.timer = sys.approachDuration;
    sys.approachAngle = Math.random() * Math.PI * 2;
    sys.say('Um peixe está rondando a isca...', 2.5);
  }
}

/** Peixe circulando e se aproximando da isca. */
export function updateApproach(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.timer -= dt;

  const u = 1 - Math.max(0, sys.timer / (sys.approachDuration || 3));
  const startDist = sys.attemptCount === 0 ? 2.8 : 2.2;
  const dist = (1 - u) * startDist;
  const ang = sys.approachAngle + u * 2.6;
  const offX = Math.cos(ang) * dist;
  const offZ = Math.sin(ang) * dist;
  if (sys.hang) sys.hang.position.set(offX, -0.65, offZ);

  const vx = -startDist * Math.cos(ang) - dist * Math.sin(ang) * 2.6;
  const vz = -startDist * Math.sin(ang) + dist * Math.cos(ang) * 2.6;
  sys.fishYaw = Math.atan2(-vz, vx);

  if (Math.random() < dt * 1.5) {
    spawnRipple(sys.to.x + offX, sys.to.z + offZ, 0.4, 0.8);
  }

  if (sys.pressed) {
    sys.pressed = 0;
    sys.triggerEscape('Você puxou antes da hora!');
  } else if (sys.hold) {
    sys.preHeld = true;
  }

  if (sys.state === 'approach' && sys.timer <= 0) {
    sys.state = 'bite';
    sys.currentBurstBite++;
    sys.playSfx('bite');
    sys.haptics.event(VIBE.nibble, c.t);
    spawnRipple(sys.to.x, sys.to.z, 0.9, 1.4);
    spawnSplash(sys.to.x, sys.to.z, 6, 0.6);
    sys.flick = 0.5;
    if (sys.hang) sys.hang.position.set(0, -0.65, 0);

    sys.timer = rnd(0.55, 0.78);
    sys.say('O peixe está mordendo!', 1.0);
  }
}

/** Peixe mordeu: janela curta para fisgar. */
export function updateBite(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.timer -= dt;
  if (sys.hang) sys.hang.position.set(0, -0.65, 0);

  if (sys.pressed) {
    sys.pressed = 0;
    if (!sys.preHeld) {
      sys.startReel(sys.fish);
    } else {
      sys.triggerEscape('Você já estava segurando!');
    }
  } else if (sys.timer <= 0) {
    if (sys.currentBurstBite < sys.burstBites) {
      sys.state = 'bite_pause';
      sys.timer = rnd(0.40, 0.65);
    } else {
      if (sys.attemptCount + 1 < sys.totalAttempts) {
        sys.state = 'suspicious';
        sys.suspiciousDuration = rnd(3.8, 5.8);
        sys.timer = sys.suspiciousDuration;
        sys.suspiciousAngle = Math.random() * Math.PI * 2;
        sys.say('O peixe recuou e nada desconfiado...', 2.5);
      } else {
        sys.triggerEscape('O peixe desconfiou e foi embora...', true);
      }
    }
  }

  if (sys.timer > 0 && sys.hold && !sys.pressed) {
    sys.preHeld = true;
  }
}

/** Pausa entre beliscadas. */
export function updateBitePause(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.timer -= dt;

  const u = 1 - Math.max(0, sys.timer / 0.5);
  const microDist = Math.sin(u * Math.PI) * 0.35;
  if (sys.hang) sys.hang.position.set(microDist, -0.65, 0);

  if (sys.pressed) {
    sys.pressed = 0;
    sys.triggerEscape('Você puxou entre as mordidas!');
  } else if (sys.hold) {
    sys.preHeld = true;
  }

  if (sys.timer <= 0) {
    sys.state = 'bite';
    sys.currentBurstBite++;
    sys.playSfx('bite');
    sys.haptics.event(VIBE.nibble, c.t);
    spawnRipple(sys.to.x, sys.to.z, 0.9, 1.4);
    spawnSplash(sys.to.x, sys.to.z, 6, 0.6);
    sys.flick = 0.5;
    if (sys.hang) sys.hang.position.set(0, -0.65, 0);

    sys.timer = rnd(0.55, 0.75);
    sys.say('O peixe mordeu de novo!', 1.0);
  }
}

/** Peixe desconfiado, afastando-se. */
export function updateSuspicious(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.timer -= dt;

  const u = 1 - Math.max(0, sys.timer / (sys.suspiciousDuration || 4));
  const retreatDist = 1.2 + Math.min(1.0, u * 2.2) * 1.5;
  const ang = sys.suspiciousAngle + u * 2.4;
  const offX = Math.cos(ang) * retreatDist;
  const offZ = Math.sin(ang) * retreatDist;
  if (sys.hang) sys.hang.position.set(offX, -0.65, offZ);

  sys.fishYaw = ang + Math.PI / 2;

  if (Math.random() < dt * 1.0) {
    spawnRipple(sys.to.x + offX, sys.to.z + offZ, 0.35, 0.7);
  }

  if (sys.pressed) {
    sys.pressed = 0;
    sys.triggerEscape('Você puxou enquanto ele observava!');
  } else if (sys.hold) {
    sys.preHeld = true;
  }

  if (sys.timer <= 0) {
    sys.attemptCount++;
    sys.burstBites = Math.floor(rnd(1, 3.99));
    sys.currentBurstBite = 0;
    sys.state = 'approach';
    sys.approachDuration = rnd(3.0, 4.5);
    sys.timer = sys.approachDuration;
    sys.approachAngle = ang;
    sys.say('O peixe voltou a se aproximar da isca...', 2.0);
  }
}

/** Peixe fugindo. */
export function updateEscape(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.escapeTimer += dt;
  sys.escapeSpeed += sys.escapeAccel * dt;
  sys.escapeDist += sys.escapeSpeed * dt;

  const offX = sys.escapeDirX * sys.escapeDist;
  const offZ = sys.escapeDirZ * sys.escapeDist;
  if (sys.hang) sys.hang.position.set(offX, -0.65, offZ);
  sys.fishYaw = Math.atan2(-sys.escapeDirZ, sys.escapeDirX);

  if (!sys.escapeCalm && sys.escapeDist > 0.4 && sys.escapeDist < 16.0) {
    spawnLineWake(
      sys.to.x + offX,
      sys.to.z + offZ,
      sys.escapeDirX * sys.escapeSpeed,
      sys.escapeDirZ * sys.escapeSpeed
    );
  }

  if (sys.escapeTimer >= sys.escapeDuration) {
    sys.detach();
    sys.fish = null;
    sys.state = 'wait';
    sys.timer = rnd(4.0, 8.0);
    sys.say('Aguardando próximo peixe...', 2.0);
  }
}

/** Peixe capturado sendo erguido. */
export function updateCatch(sys: FishingSystem, c: FrameCtx): void {
  const { dt } = c;
  sys.showTime += dt;
  if (sys.pressed && sys.showTime > 0.4) {
    sys.collectFish();
  } else if (sys.showTime > 12) {
    // Ninguém coletou (em geral, mochila cheia): avisa em vez de sumir calado.
    sys.say(`${sys.fish ? sys.fish.n : 'O peixe'} voltou para o mar.`, 2.5);
    sys.detach();
    sys.fish = null;
    sys.state = 'idle';
  }
}

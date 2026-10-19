/**
 * Dono único da altura e da agitação do mar. Quem quer mexer nelas fala aqui (a interface offline, a sala online) e só o
 * `seaClockSystem` escreve o resultado no shader e na física (`SEAS`); antes eram quatro escritores disputando o mesmo valor.
 *
 * O valor do jogador (Ajustes → Mar & Céu) é a base; a sala (online) o substitui enquanto está conectado e, ao sair, o
 * valor do jogador volta (antes o da sala ficava gravado).
 */
export const seaControl = {
  /** Escolha do jogador: altura das ondas (m) e agitação (0 = lisa, 1,2 = picada). */
  userAmp: 1.0,
  userChop: 0.85,
  /** O que a sala decidiu (null offline). */
  room: null as { amp: number; chop: number } | null,
};

export function setUserSea(p: { amp?: number; chop?: number }): void {
  if (p.amp !== undefined) seaControl.userAmp = p.amp;
  if (p.chop !== undefined) seaControl.userChop = p.chop;
}

/** A sala manda o mar (conectado) ou devolve ao jogador (`null`). */
export function setRoomSea(room: { amp: number; chop: number } | null): void {
  seaControl.room = room;
}

/** Altura base vigente (antes do fator do vento): a da sala, se conectado, senão a do jogador. */
export const baseAmp = (): number => seaControl.room?.amp ?? seaControl.userAmp;
/** Agitação vigente. */
export const baseChop = (): number => seaControl.room?.chop ?? seaControl.userChop;
